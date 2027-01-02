// Werkzeuge des Detailfelds: Fotos, Sonnenstunden, Starkregen.
// Sie liegen im Detailfeld hinter „Mehr“ (src/components/FeaturePanel.jsx) und
// bringen dort nur ihren Inhalt mit; die Überschrift trägt die Zeile, die sie
// aufklappt. Farben kommen aus den CI-Tokens, Zeichen aus lucide.
import { useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import SpeicherBild from '../SpeicherBild.jsx'
import { X, Trash2, Camera, Loader, Sun, CloudRain, RefreshCw } from 'lucide-react'
import { A, BORDER, FG, MUTED, OK, WARN, DANGER, SURFACE_2 } from '../../lib/theme.js'
import { sb } from '../../lib/supabase.js'
import { genId } from '../../lib/storage.js'
import { compressImage } from '../../lib/images.js'
import { queueUpload } from '../../lib/uploadQueue.js'
import { isNetworkError } from '../../lib/outbox.js'
import { geometryBbox } from '../../lib/geo.js'
import { sampleScopePoints } from '../../lib/klimaProfil.js'
import { fetchBuildingsAround } from '../../lib/overpass.js'
import { fetchAlkisBuildings, fetchBerlinTrees, isInBerlin, radiusBbox } from '../../lib/berlinGeo.js'
import { findLod2Patch } from '../../lib/lod2.js'
import { analyzeSunAsync, SEASONS, LICHT_KLASSEN } from '../../lib/solar.js'
import { checkStarkregen, SZENARIEN, AMPEL } from '../../lib/starkregen.js'

const MONO = "'Geist Mono', monospace"
const SANS = "'Geist', sans-serif"

// Ampel der Starkregenkarte auf die Statusfarben der CI gelegt.
export const AMPEL_FARBE = { rot: DANGER, gelb: WARN, gruen: OK, keine_daten: MUTED, unbekannt: MUTED }

export function Badge({ color = FG, children }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: MONO, fontSize: 11, fontWeight: 600, color, background: `color-mix(in srgb, ${color} 10%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 28%, transparent)`, padding: '2px 8px', borderRadius: 10, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  )
}

// Knopf, der ein Werkzeug startet: ruhig, in Tanne, am Telefon 44 px hoch.
const startKnopf = (aktiv, hoch) => ({
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%', minHeight: hoch,
  padding: '8px 10px', borderRadius: 8, background: 'transparent', border: `1px solid ${BORDER}`,
  color: aktiv ? A : MUTED, cursor: aktiv ? 'pointer' : 'default', fontSize: 13, fontWeight: 600, fontFamily: SANS,
})
const neuKnopf = (laeuft, hoch) => ({
  display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: hoch, padding: '4px 10px', borderRadius: 6,
  border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: laeuft ? 'default' : 'pointer', fontSize: 12, fontFamily: SANS,
})
const KLEIN = { fontSize: 11, color: MUTED, lineHeight: 1.5 }

/* ── Fotos: gespeichert in feature.properties.photos = [{id, url}] ──
   Ohne Fotos steht dort ein Satz — keine Beispielbilder, die in einem
   Kataster wie echte Aufnahmen wirken. */
export function FeaturePhotos({ feature, isAdmin, canCapture, onUpdateProperties, hoch = 36 }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [lightbox, setLightbox] = useState(null)
  const [pending, setPending] = useState([])   // offline eingereihte Fotos (lokale Blob-URLs)
  const fileRef = useRef()
  const photos = feature.properties?.photos || []
  // Bereits synchronisierte Warteschlangen-Fotos ausblenden
  const stillPending = pending.filter(p => !photos.some(x => x.id === p.id))
  const real = [...photos, ...stillPending.map(p => ({ ...p, _pending: true }))]
  const shown = real

  // Bestehende Baum-Fotos liegen unter tree-<id>/ — dabei bleiben; alles andere unter feature-<id>/
  const storagePrefix = feature.feature_type === 'tree' ? `tree-${feature.id}` : `feature-${feature.id}`

  async function handleFiles(files) {
    if (!files?.length) return
    setUploading(true); setError(null)
    const added = []
    let lastErr = null
    let queued = 0
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue
      const photoId = genId()
      let blob
      try { blob = await compressImage(file) } catch { blob = file }
      const path = `${storagePrefix}/${photoId}.jpg`
      try {
        const { error: upErr } = await sb.storage.from('job-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
        if (upErr) throw upErr
        const { data } = sb.storage.from('job-photos').getPublicUrl(path)
        added.push({ id: photoId, url: data.publicUrl })
      } catch (e) {
        // Ohne Netz: Foto NICHT verwerfen, sondern in die Offline-Warteschlange
        // legen (wie bei Einsatz-/Aufgabenfotos) — sonst ist die Aufnahme weg.
        if (isNetworkError(e) || !navigator.onLine) {
          try {
            await queueUpload({ id: photoId, photoId, featureId: feature.id, bucket: 'job-photos', path, contentType: 'image/jpeg', blob })
            setPending(prev => [...prev, { id: photoId, url: URL.createObjectURL(blob) }])
            queued++
          } catch { lastErr = e }
        } else {
          lastErr = e
        }
      }
    }
    if (queued > 0) setError(null)
    if (lastErr) {
      setError(`Upload fehlgeschlagen: ${lastErr.message || lastErr.error || 'unbekannter Fehler'}`)
    }
    // Gegen den aktuellen Stand mischen: während des Hochladens kann sich die Liste geändert haben
    if (added.length) onUpdateProperties(aktuell => ({ photos: [...(aktuell.photos || []), ...added] }))
    setUploading(false)
  }

  async function handleDelete(photo) {
    if (photo.example) { setLightbox(null); return }
    if (!confirm('Dieses Foto endgültig löschen?')) return
    try { await sb.storage.from('job-photos').remove([`${storagePrefix}/${photo.id}.jpg`]) } catch { /* Storage-Rest ist unkritisch */ }
    onUpdateProperties(aktuell => ({ photos: (aktuell.photos || []).filter(p => p.id !== photo.id) }))
    setLightbox(null)
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={KLEIN}>
          {real.length === 0 ? 'Noch keine Fotos.' : real.length === 1 ? '1 Foto' : `${real.length} Fotos`}{stillPending.length > 0 && ' · ' + stillPending.length + ' wartet'}
        </span>
        {canCapture && (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="lu-btn-ghost"
            style={{ ...neuKnopf(uploading, hoch), color: uploading ? MUTED : A }}>
            {uploading ? <Loader size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Camera size={14} />}
            {uploading ? 'Lädt …' : 'Fotos hinzufügen'}
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => handleFiles(e.target.files)} />
      </div>
      {error && <div style={{ fontSize: 12, color: DANGER, marginBottom: 6, wordBreak: 'break-word' }}>{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 5 }}>
        {shown.map(p => (
          <div key={p.id} onClick={() => setLightbox(p)}
            style={{ position: 'relative', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', border: `1px solid ${BORDER}`, cursor: 'pointer' }}>
            <SpeicherBild src={p.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
            {p.example && (
              <span style={{ position: 'absolute', bottom: 3, left: 3, fontFamily: MONO, fontSize: 7, fontWeight: 700, letterSpacing: '0.06em', color: '#fff', background: 'rgba(0,0,0,0.55)', borderRadius: 4, padding: '1px 5px' }}>BEISPIEL</span>
            )}
            {p._pending && (
              <span style={{ position: 'absolute', bottom: 3, left: 3, fontFamily: MONO, fontSize: 7, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--luma-bg)', background: WARN, borderRadius: 4, padding: '1px 5px' }}>WARTET</span>
            )}
          </div>
        ))}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Großansicht hängt am body: im Detailfeld läge sie in dessen Stapel und damit hinter der Karte. */}
      {lightbox && createPortal(
        <div data-test="foto-gross" style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setLightbox(null)}>
          {isAdmin && !lightbox.example && (
            <button type="button" onClick={e => { e.stopPropagation(); handleDelete(lightbox) }}
              style={{ position: 'absolute', top: 16, left: 16, background: `color-mix(in srgb, ${DANGER} 20%, transparent)`, border: `1px solid color-mix(in srgb, ${DANGER} 40%, transparent)`, borderRadius: 6, color: DANGER, cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <Trash2 size={13} /> Löschen
            </button>
          )}
          <button type="button" onClick={() => setLightbox(null)}
            style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={17} />
          </button>
          <SpeicherBild src={lightbox.url} alt="" onClick={e => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '85vh', objectFit: 'contain', borderRadius: 8 }} />
        </div>,
        document.body
      )}
    </div>
  )
}

/** Min/Median/Max der Sonnenstunden je Jahreszeit über mehrere Stichproben. */
function spannePerSaison(proben) {
  const seasons = {}
  for (const s of SEASONS) {
    const werte = proben.map(p => p?.seasons?.[s.key]?.sun).filter(v => Number.isFinite(v)).sort((a, b) => a - b)
    if (!werte.length) continue
    const mitte = werte.length % 2
      ? werte[(werte.length - 1) / 2]
      : (werte[werte.length / 2 - 1] + werte[werte.length / 2]) / 2
    seasons[s.key] = {
      min: Math.round(werte[0] * 10) / 10,
      med: Math.round(mitte * 10) / 10,
      max: Math.round(werte[werte.length - 1] * 10) / 10,
    }
  }
  return { n: proben.length, seasons }
}

/* ── Sonnenanalyse: direkte Sonnenstunden je Jahreszeit am Feature-Standort.
   Gebäude aus OSM (Overpass), Sonnenstand via SunCalc — Ergebnis wird in
   properties.sonnenanalyse gespeichert und befüllt den Florales™-Lichtfilter. */
export function SunAnalysis({ feature, centroid, canCapture, onUpdateProperties, flaecheM2, hoch = 36 }) {
  const [running, setRunning] = useState(false)
  const [fortschritt, setFortschritt] = useState(null)
  const [error, setError] = useState(null)
  const [localResult, setLocalResult] = useState(null)
  const result = localResult || feature.properties?.sonnenanalyse || null

  // Ab dieser Größe sagt ein einzelner Punkt zu wenig über die Fläche aus —
  // ein 400-m²-Beet kann am Nordrand im Hausschatten und am Südrand voll
  // besonnt sein. Dann rechnen wir zusätzlich Stichproben.
  const mehrpunktig = flaecheM2 >= 150 && ['bed', 'area'].includes(feature.feature_type) && !!feature.geometry

  async function run() {
    if (!centroid) return
    setRunning(true); setError(null); setFortschritt(null)
    try {
      // Beste verfügbare Quelle: LoD2-Dachmodell (Projektgebiete) > ALKIS > OSM;
      // Bäume kommen in Berlin immer aus dem Baumkataster dazu.
      const berlin = isInBerlin(centroid.lat, centroid.lng)
      // Umkreis so wählen, dass er die ganze Fläche plus Verschattungsradius
      // abdeckt — sonst fehlen bei großen Flächen die Randgebäude.
      const fbox = mehrpunktig ? geometryBbox(feature.geometry) : null
      const spanneM = fbox ? Math.max((fbox[2] - fbox[0]) * 111320, (fbox[3] - fbox[1]) * 111320 * Math.cos(centroid.lat * Math.PI / 180)) : 0
      const radius = Math.min(400, 180 + spanneM / 2)
      const bbox = radiusBbox(centroid.lat, centroid.lng, radius)
      let buildings = [], trees = [], source = 'osm'
      const lod2Patch = await findLod2Patch(centroid.lat, centroid.lng).catch(() => null)
      if (berlin) {
        try {
          const jobs = [fetchBerlinTrees(...bbox)]
          if (!lod2Patch) jobs.push(fetchAlkisBuildings(...bbox))
          const [t, b] = await Promise.all(jobs)
          trees = t
          if (b) { buildings = b; source = 'alkis' }
        } catch { /* GDI down → OSM-Fallback */ }
      }
      if (!lod2Patch && !buildings.length) buildings = await fetchBuildingsAround(centroid.lat, centroid.lng, radius)
      const analysis = await analyzeSunAsync(centroid.lat, centroid.lng, buildings, trees, { source, lod2Patch })

      // Stichproben über die Fläche — der Schwerpunkt bleibt der Hauptwert,
      // die Spanne zeigt, wie einheitlich die Fläche wirklich ist.
      if (mehrpunktig && fbox) {
        const punkte = sampleScopePoints(fbox, feature.geometry, 5)
          .filter(p => Math.abs(p.lat - centroid.lat) > 1e-6 || Math.abs(p.lng - centroid.lng) > 1e-6)
        const proben = [analysis]
        for (let i = 0; i < punkte.length; i++) {
          setFortschritt(`Fläche ${i + 1}/${punkte.length}`)
          try {
            proben.push(await analyzeSunAsync(punkte[i].lat, punkte[i].lng, buildings, trees, { source, lod2Patch }))
          } catch { /* einzelner Punkt darf das Gesamtergebnis nicht kippen */ }
        }
        analysis.flaeche = spannePerSaison(proben)
      }

      setLocalResult(analysis)
      if (canCapture) onUpdateProperties({ sonnenanalyse: analysis })
    } catch (e) {
      setError(navigator.onLine ? 'Gebäudedaten gerade nicht erreichbar — später erneut versuchen.' : 'Offline — Analyse braucht Internet.')
    } finally {
      setRunning(false); setFortschritt(null)
    }
  }

  if (!centroid) return null
  const klasse = result ? LICHT_KLASSEN[result.licht] : null

  return (
    <div>
      {!result && (
        <button type="button" onClick={run} disabled={running}
          style={startKnopf(!running, hoch)}>
          {running ? <Loader size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Sun size={15} />}
          {running ? (fortschritt ? `Berechne … ${fortschritt}` : 'Berechne Sonnenstunden …') : 'Sonnenstunden berechnen'}
        </button>
      )}

      {error && <div style={{ fontSize: 12, color: DANGER, marginTop: 6, lineHeight: 1.5 }}>{error}</div>}

      {result && (
        <>
          {klasse && (
            <div style={{ marginBottom: 8 }}>
              <Badge>{klasse.label}</Badge>
              <div style={{ ...KLEIN, marginTop: 4 }}>{klasse.hint}</div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {SEASONS.map(s => {
              const v = result.seasons?.[s.key]
              if (!v) return null
              const pct = v.possible > 0 ? Math.round((v.sun / v.possible) * 100) : 0
              return (
                <div key={s.key} style={{ background: SURFACE_2, borderRadius: 6, padding: '7px 9px', minWidth: 0 }}>
                  <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>{s.label}</div>
                  <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 700, color: FG }}>
                    {v.sun} h<span style={{ fontSize: 10, color: MUTED, fontWeight: 400 }}> von {v.possible} h</span>
                  </div>
                  {v.kwh != null && (
                    <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, marginTop: 1 }}>≈ {v.kwh} kWh/m² <span style={{ opacity: 0.7 }}>(klarer Tag)</span></div>
                  )}
                  {result.flaeche?.seasons?.[s.key] && (
                    <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, marginTop: 1 }}>
                      Fläche {result.flaeche.seasons[s.key].min}–{result.flaeche.seasons[s.key].max} h
                      <span style={{ opacity: 0.7 }}> (Median {result.flaeche.seasons[s.key].med})</span>
                    </div>
                  )}
                  <div style={{ height: 3, borderRadius: 2, background: 'color-mix(in srgb, var(--luma-fg) 8%, transparent)', marginTop: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: A }} />
                  </div>
                </div>
              )
            })}
          </div>
          <div style={{ ...KLEIN, marginTop: 6 }}>
            {result.computed_at && <>Berechnet am {new Date(result.computed_at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })} · </>}
            {['bed', 'area'].includes(feature.feature_type) && (result.flaeche?.n > 1
              ? <>Hauptwert am Flächenschwerpunkt, Spanne aus {result.flaeche.n} Stichproben über die Fläche · </>
              : <>gilt für den Flächenschwerpunkt (nicht die ganze Fläche) · </>)}
            {result.source === 'lod2'
              ? `${result.buildings_n} Gebäude (LoD2-Dachmodell, amtlich)`
              : `${result.buildings_n} Gebäude (${result.source === 'alkis' ? 'amtlich/ALKIS' : 'OSM'})`}
            {result.trees_n != null ? ` · ${result.trees_n} Bäume (Baumkataster, saisonaler Laub-Faktor)` : ' · Bäume nicht enthalten'}
            {result.on_building ? ' · Punkt liegt auf einem Gebäude (Dach?)' : ''}
          </div>
          <button type="button" onClick={run} disabled={running} style={{ ...neuKnopf(running, hoch), marginTop: 8 }}>
            <RefreshCw size={13} style={running ? { animation: 'spin 1s linear infinite' } : undefined} /> {running ? (fortschritt ? `rechnet … ${fortschritt}` : 'rechnet …') : 'Neu berechnen'}
          </button>
          <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
        </>
      )}
    </div>
  )
}

/* ── Starkregen-Check: Ampel gegen die Berliner Starkregengefahrenkarte.
   Ergebnis wird in properties.starkregen gespeichert (wie Sonnenanalyse). */
export function RainCheck({ feature, centroid, canCapture, onUpdateProperties, hoch = 36 }) {
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(null)
  const [localResult, setLocalResult] = useState(null)
  const result = localResult || feature.properties?.starkregen || null

  async function run() {
    if (!centroid) return
    setRunning(true); setError(null)
    try {
      const res = await checkStarkregen(centroid.lat, centroid.lng)
      setLocalResult(res)
      if (canCapture) onUpdateProperties({ starkregen: res })
    } catch {
      setError(navigator.onLine ? 'Starkregengefahrenkarte gerade nicht erreichbar.' : 'Offline — Prüfung braucht Internet.')
    } finally {
      setRunning(false)
    }
  }

  if (!centroid || !isInBerlin(centroid.lat, centroid.lng)) return null
  const ampel = result ? AMPEL[result.ampel] : null

  return (
    <div>
      {!result && (
        <button type="button" onClick={run} disabled={running}
          style={startKnopf(!running, hoch)}>
          {running ? <Loader size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <CloudRain size={15} />}
          {running ? 'Prüfe Überflutungsgefahr …' : 'Überflutungsgefahr prüfen'}
        </button>
      )}
      {error && <div style={{ fontSize: 12, color: DANGER, marginTop: 6 }}>{error}</div>}

      {result && ampel && (
        <>
          <div style={{ marginBottom: 6 }}>
            <Badge color={AMPEL_FARBE[result.ampel] || MUTED}>{ampel.label}</Badge>
            <div style={{ ...KLEIN, marginTop: 4 }}>{ampel.hint}</div>
          </div>
          {result.modellgebiet && SZENARIEN.map(s => {
            const v = result.szenarien?.[s.key]
            if (!v) return null
            return (
              <div key={s.key} style={{ display: 'flex', gap: 8, fontSize: 12, padding: '3px 0' }}>
                <span style={{ fontFamily: MONO, fontSize: 10, color: MUTED, minWidth: 118, paddingTop: 2 }}>{s.label}</span>
                <span style={{ color: FG, flex: 1 }}>
                  {v.anteil_pct > 0 ? `${v.anteil_pct}% des Umfelds betroffen` : 'Umfeld frei'}
                  {v.klasse ? ` · am Punkt: ${v.klasse}` : ''}
                </span>
              </div>
            )
          })}
          <div style={{ ...KLEIN, marginTop: 4 }}>
            {result.computed_at && <>Geprüft am {new Date(result.computed_at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })} · </>}
            Starkregengefahrenkarte Berlin · 120-m-Umfeld um den Flächenschwerpunkt
          </div>
          <button type="button" onClick={run} disabled={running} style={{ ...neuKnopf(running, hoch), marginTop: 8 }}>
            <RefreshCw size={13} style={running ? { animation: 'spin 1s linear infinite' } : undefined} /> {running ? 'prüft …' : 'Neu prüfen'}
          </button>
        </>
      )}
    </div>
  )
}
