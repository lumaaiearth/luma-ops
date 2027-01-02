// Florales™: vom Lageplan zur Baustellenmappe.
// Der Planer selbst ist eine eigenständige Seite (public/pflanzplaner/, gebaut
// aus dem Pflanzplan-Werkzeug). Diese Seite führt die Projektliste, reicht ein
// Projekt in den Planer und sichert jeden Stand, den er zurückmeldet.
import { useEffect, useRef, useState } from 'react'
import { Plus, ArrowLeft, Trash2, FileText, Map } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { Button, PageHeader, EmptyState } from '../components/ui.jsx'
import { projekteLaden, projektLaden, projektSichern, projektLoeschen, neueId } from '../lib/pflanzprojekte.js'

const PLANER = `${import.meta.env.BASE_URL}pflanzplaner/index.html?eingebettet`
const datum = s => s ? new Date(s).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

export default function PflanzplanPage() {
  const navigate = useNavigate()
  const { user } = useAuth() || {}
  const [liste, setListe] = useState(null)
  const [lokal, setLokal] = useState(false)
  const ort = useLocation()
  const [offen, setOffen] = useState(() => {      // { id, projekt } – im Planer geöffnet
    const neu = ort.state?.neuerPflanzplan
    return neu ? { id: null, projekt: neu.projekt || null, neu: true } : null
  })
  const [fehler, setFehler] = useState('')
  const [loeschen, setLoeschen] = useState(null)
  const rahmen = useRef(null)

  const [runde, setRunde] = useState(0)
  const neuLaden = () => setRunde(n => n + 1)
  useEffect(() => {
    let weg = false
    projekteLaden().then(r => { if (!weg) { setListe(r.liste); setLokal(r.lokal) } }).catch(e => { if (!weg) { setFehler(e.message); setListe([]) } })
    return () => { weg = true }
  }, [runde])

  // Übergabe aus BIOME™ („In Florales™ planen“ im Detailfeld einer Fläche):
  // sofort ein neuer Pflanzplan im Planer, benannt nach der Fläche. Der Zustand
  // der Adresse wird danach geleert, damit Neuladen nicht noch einen anlegt.
  useEffect(() => {
    if (ort.state?.neuerPflanzplan) navigate(ort.pathname, { replace: true, state: null })
  }, [ort.state, ort.pathname, navigate])

  const oeffnen = async id => {
    setFehler('')
    try { setOffen({ id, projekt: id ? await projektLaden(id, lokal) : null, neu: !id }) } catch (e) { setFehler('Das Projekt ließ sich nicht laden: ' + e.message) }
  }

  // Nachrichten des Planers: „bereit“ → Projekt hineinreichen, „stand“ → sichern.
  useEffect(() => {
    if (!offen) return
    const id = offen.id || neueId()
    const hoeren = async e => {
      if (e.origin !== window.location.origin || e.data?.quelle !== 'luma-pflanzplaner') return
      const ziel = rahmen.current?.contentWindow; if (!ziel || e.source !== ziel) return
      if (e.data.typ === 'bereit') ziel.postMessage({ quelle: 'luma-ops', typ: 'laden', projekt: offen.projekt }, window.location.origin)
      if (e.data.typ === 'stand') {
        try {
          await projektSichern(id, e.data.projekt, e.data.bild, lokal, user?.id)
          ziel.postMessage({ quelle: 'luma-ops', typ: 'gesichert', ok: true, zeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + (lokal ? ' (nur dieser Browser)' : '') }, window.location.origin)
        } catch (err) {
          ziel.postMessage({ quelle: 'luma-ops', typ: 'gesichert', ok: false, grund: err.message }, window.location.origin)
        }
      }
    }
    window.addEventListener('message', hoeren)
    return () => window.removeEventListener('message', hoeren)
  }, [offen, lokal, user])

  if (offen) return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px', borderBottom: '1px solid var(--luma-border)', background: 'var(--luma-surface)' }}>
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => { setOffen(null); neuLaden() }}>Alle Pflanzpläne</Button>
        {lokal && <span style={{ fontSize: 13, color: 'var(--luma-warn)' }}>Die Projekte liegen nur in diesem Browser. Regelmäßig „Als Datei sichern“.</span>}
      </div>
      <iframe ref={rahmen} title="Pflanzplaner" src={PLANER} style={{ flex: 1, width: '100%', border: 0, background: 'var(--luma-bg)' }} />
    </div>
  )

  return (
    <div style={{ padding: '24px clamp(16px, 4vw, 40px)', maxWidth: 980, margin: '0 auto', width: '100%', overflow: 'auto' }}>
      <PageHeader title="Florales™" sub="Vom Lageplan zur Baustellenmappe in sechs Schritten: Beete einzeichnen, Arten wählen, Mengen verteilen, prüfen, Lieferung abhaken, Mappe drucken."
        actions={<>
          <Button variant="ghost" icon={Map} onClick={() => navigate('/planning/karte')}>Fläche aus BIOME™ planen</Button>
          <Button icon={Plus} onClick={() => oeffnen(null)}>Neuer Pflanzplan</Button>
        </>} />
      {lokal && <p style={{ padding: '10px 12px', border: '1px solid var(--luma-warn)', borderRadius: 4, fontSize: 14, margin: '0 0 16px' }}>
        Die Datenbanktabelle für Pflanzpläne ist noch nicht eingerichtet. Bis dahin liegen Projekte nur in diesem Browser – nach jeder Sitzung im Planer „Als Datei sichern“.
      </p>}
      {fehler && <p style={{ color: 'var(--luma-danger)' }}>{fehler}</p>}
      {liste === null ? <p>Lädt …</p> : liste.length === 0 ? (
        <EmptyState icon={FileText} title="Noch kein Pflanzplan" hint="Mit „Neuer Pflanzplan“ beginnen. Eine gesicherte Projektdatei lässt sich dort über „Datei laden“ öffnen." />
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {liste.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: 'var(--luma-surface)', border: '1px solid var(--luma-border)', borderRadius: 4 }}>
              <FileText size={18} style={{ flexShrink: 0, opacity: .6 }} />
              <button onClick={() => oeffnen(p.id)} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}>
                <b style={{ fontSize: 16 }}>{p.kuerzel}</b> <span>{p.name}</span>
                <div style={{ fontSize: 13, opacity: .7 }}>{p.stand}{p.stand && p.updated_at ? ' · ' : ''}{p.updated_at ? 'zuletzt gesichert ' + datum(p.updated_at) : ''}</div>
              </button>
              {loeschen === p.id ? (
                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
                  Wirklich löschen?
                  <Button variant="danger" size="sm" onClick={async () => { await projektLoeschen(p.id, lokal); setLoeschen(null); neuLaden() }}>Löschen</Button>
                  <Button variant="ghost" size="sm" onClick={() => setLoeschen(null)}>Abbrechen</Button>
                </span>
              ) : (
                <Button variant="ghost" size="sm" icon={Trash2} aria-label={`${p.kuerzel} löschen`} onClick={() => setLoeschen(p.id)} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
