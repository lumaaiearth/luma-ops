// ─────────────────────────────────────────────────────────────────────────────
// Kundenportal als Standortseite.
//
// Eine Kundin öffnet die Seite und sieht ohne Klick, wie es ihrem Standort
// geht: oben ein Satz zum Stand, darunter Lage, letzte Einsätze, nächste
// Termine und Unterlagen. Alles zum Lesen. Der eine Knopf ist die Rückfrage,
// sie landet beim Team als Aufgabe.
//
// Die Seite zeigt keine Beträge und keine internen Notizen. Stunden stehen
// nur im Leistungsnachweis, der als Unterlage geöffnet wird.
// Was gezeigt wird, entscheidet src/lib/portalStandort.js.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, Marker, GeoJSON } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MapPin, FileText, LogOut, Leaf, MessageSquare, CalendarDays, Camera, ChevronDown, ClipboardCheck,
} from 'lucide-react'
import LumaLogo from '../components/LumaLogo.jsx'
import SpeicherBild, { SpeicherLink } from '../components/SpeicherBild.jsx'
import {
  Seite, PageHeader, Card, Button, Badge, Chips, EmptyState, SectionLabel, Skeleton, ListeLaedt,
  Modal, ModalActions, DateInput, INPUT_STYLE, LABEL_STYLE, SANS,
} from '../components/ui.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useIsMobile } from '../lib/useBreakpoint.js'
import { A, BG, BORDER, FG, MUTED, SURFACE, SURFACE_2, OK, WARN, SPACE, RADIUS, TEXT, tint } from '../lib/theme.js'
import { buildLeistungsnachweis, formatStunden, jahrVon } from '../lib/leistungsnachweis.js'
import { druckeLeistungsnachweis } from '../lib/printNachweis.js'
import { ladePortalDaten, sendeRueckfrage } from '../lib/portalDaten.js'
import { standortSeite, ersterStandort, datumInWorten } from '../lib/portalStandort.js'

const PFLANZPLAN_STAND = {
  planung:               'in Planung',
  pdf_erstellt:          'in Planung',
  bestellung:            'Pflanzen bestellt',
  bestellung_bestaetigt: 'Pflanzen bestellt',
  pflanzung_laufend:     'Pflanzung läuft',
  wachstum:              'gepflanzt, wächst an',
  maintenance:           'in Pflege',
}

const ANLIEGEN = [
  ['hinweis',        'Frage oder Hinweis'],
  ['verschieben',    'Termin verschieben'],
  ['zusatzleistung', 'Zusätzliche Leistung gewünscht'],
]

const RUECKFRAGE_STAND = {
  offen:      { text: 'in Prüfung',    farbe: WARN },
  angenommen: { text: 'übernommen',    farbe: OK },
  abgelehnt:  { text: 'nicht möglich', farbe: MUTED },
  erledigt:   { text: 'erledigt',      farbe: OK },
}

const LEER = {
  kunde: null, projekte: [], leistungen: [], plaene: [], gaenge: [], einsaetze: [],
  fotos: [], angebote: [], wuensche: [], pflanzplaene: [],
}

export default function KundenPortalPage() {
  const { profile, displayName, logout } = useAuth()
  const isMobile = useIsMobile()

  const [daten, setDaten]             = useState(LEER)
  const [loading, setLoading]         = useState(true)
  const [portalFehlt, setPortalFehlt] = useState(false)   // Ansichten noch nicht angelegt
  const [netzFehler, setNetzFehler]   = useState(false)   // Laden wegen fehlender Verbindung gescheitert
  const [ladeVersuch, setLadeVersuch] = useState(0)
  const [gewaehlt, setGewaehlt]       = useState(null)    // Standort, den die Kundin selbst gewählt hat
  const [rueckfrage, setRueckfrage]   = useState(false)   // Dialog offen
  const [gesendet, setGesendet]       = useState(false)

  useEffect(() => {
    let abgebrochen = false
    ladePortalDaten(profile?.org_id).then((d) => {
      if (abgebrochen) return
      setNetzFehler(d.netzFehler)
      if (!d.netzFehler) { setDaten(d); setPortalFehlt(d.portalFehlt) }
      setLoading(false)
    })
    return () => { abgebrochen = true }
  }, [profile, ladeVersuch])

  const { kunde, projekte, leistungen, plaene, gaenge, einsaetze, fotos, angebote, wuensche, pflanzplaene } = daten

  const projekt = useMemo(() => projekte.find(p => p.id === gewaehlt)
    || ersterStandort({ projekte, leistungen, einsaetze, fotos }),
  [projekte, gewaehlt, leistungen, einsaetze, fotos])

  const seite = useMemo(() => projekt
    ? standortSeite({ projekt, leistungen, einsaetze, gaenge, fotos, wuensche, angebote })
    : null,
  [projekt, leistungen, einsaetze, gaenge, fotos, wuensche, angebote])

  const kopfleiste = (
    <div style={{ borderBottom: `1px solid ${BORDER}`, padding: `${SPACE[3]} ${isMobile ? SPACE[3] : SPACE[6]}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: SURFACE, gap: SPACE[3] }}>
      <LumaLogo size={isMobile ? 20 : 24} zusatz={isMobile ? undefined : 'Kundenportal'} />
      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], minWidth: 0 }}>
        {!isMobile && <span style={{ fontSize: TEXT.sm, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</span>}
        <Button variant="ghost" size="sm" icon={LogOut} onClick={logout}>Abmelden</Button>
      </div>
    </div>
  )

  const rahmen = (inhalt) => (
    <div style={{ minHeight: '100vh', background: BG, color: FG, fontFamily: SANS }}>
      {kopfleiste}
      <Seite isMobile={isMobile}>{inhalt}</Seite>
    </div>
  )

  if (loading) return rahmen(
    <div role="status" aria-label="Ihre Daten werden geladen">
      <Skeleton width={220} height={26} />
      <Skeleton width="70%" height={18} style={{ marginTop: SPACE[5] }} />
      <Skeleton width="48%" height={18} style={{ marginTop: SPACE[2], marginBottom: SPACE[6] }} />
      <ListeLaedt zeilen={3} />
    </div>,
  )

  if (netzFehler) return rahmen(
    <div data-test="portal-netzfehler">
      <EmptyState
        title="Keine Verbindung"
        hint="Ihre Daten konnten gerade nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal."
        action={<Button onClick={() => { setLoading(true); setLadeVersuch(n => n + 1) }}>Erneut laden</Button>}
        style={{ marginTop: SPACE[7] }} />
    </div>,
  )

  if (!projekt) return rahmen(
    <div data-test="portal-ohne-standort">
      <PageHeader isMobile={isMobile} title={kunde?.name || 'Ihr Standort'} />
      {portalFehlt ? (
        <EmptyState icon={MapPin} title="Ihr Portal wird gerade eingerichtet"
          hint="Ihr Zugang ist noch nicht freigeschaltet. Ihr LUMA-Ansprechpartner schaltet das in Kürze frei. Danach sehen Sie hier Ihren Standort mit allen Einsätzen und Terminen." />
      ) : (
        <EmptyState icon={MapPin} title="Ihr Zugang wird noch verknüpft"
          hint="Ihrem Konto ist noch kein Standort zugeordnet. Sobald Ihr LUMA-Ansprechpartner das erledigt hat, sehen Sie hier, was auf Ihrem Standort geschieht." />
      )}
    </div>,
  )

  const jahreMitLeistung = [...new Set(leistungen.map(l => jahrVon(l.date)).filter(Boolean))].sort((a, b) => b - a)
  const plaeneHier = pflanzplaene.filter(p => !p.projekt_id || p.projekt_id === projekt.id)
  const fotoZahl = seite.letzte.reduce((s, e) => s + e.fotos.length, 0)

  const kennzeile = [
    seite.fortschritt.gesamt > 0 && `${seite.fortschritt.erledigt} von ${seite.fortschritt.gesamt} Pflegegängen ${seite.jahr} erledigt`,
    seite.letzte.length > 0 && (seite.letzte.length === 1 ? '1 dokumentierter Einsatz' : `${seite.letzte.length} dokumentierte Einsätze`),
    fotoZahl > 0 && (fotoZahl === 1 ? '1 Foto' : `${fotoZahl} Fotos`),
  ].filter(Boolean)

  function nachweisOeffnen(jahr) {
    const nachweis = buildLeistungsnachweis({ leistungen, projekte, plaene, fotos, jahr })
    const ok = druckeLeistungsnachweis(nachweis, { kundeName: kunde?.name || '', titel: `Leistungsnachweis ${jahr}` })
    if (!ok) alert('Bitte erlauben Sie Pop-ups für diese Seite, damit der Nachweis geöffnet werden kann.')
  }

  const spalten = isMobile ? '1fr' : 'minmax(0, 1.55fr) minmax(0, 1fr)'

  return rahmen(
    <div data-test="portal-standort">
      {projekte.length > 1 && (
        <div style={{ marginBottom: SPACE[5] }}>
          <SectionLabel style={{ marginBottom: SPACE[2] }}>Ihre Standorte</SectionLabel>
          <Chips options={projekte.map(p => [p.id, p.name])} value={projekt.id} onChange={setGewaehlt}
            style={isMobile ? { flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: SPACE[1] } : undefined} />
        </div>
      )}

      <PageHeader isMobile={isMobile}
        eyebrow={kunde?.name}
        title={projekt.name}
        sub={projekt.location ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: SPACE[1] }}><MapPin size={13} /> {projekt.location}</span> : null}
        actions={
          <Button icon={MessageSquare} onClick={() => setRueckfrage(true)} data-test="portal-rueckfrage">
            Rückfrage stellen
          </Button>
        } />

      {gesendet && (
        <div role="status" data-test="portal-gesendet" style={{ background: tint(OK, 12), border: `1px solid ${tint(OK, 35)}`, color: FG, borderRadius: RADIUS.md, padding: `${SPACE[3]} ${SPACE[4]}`, marginBottom: SPACE[4], fontSize: TEXT.base }}>
          Ihre Rückfrage ist bei uns eingegangen. Wir melden uns bei Ihnen.
        </div>
      )}

      {/* Stand und Lage */}
      <div style={{ display: 'grid', gridTemplateColumns: spalten, gap: isMobile ? SPACE[4] : SPACE[6], alignItems: 'stretch', marginBottom: SPACE[7] }}>
        <div data-test="portal-stand" style={{ display: 'flex', flexDirection: 'column', gap: SPACE[4], minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: isMobile ? TEXT.lg : TEXT['2xl'], lineHeight: 1.4, color: FG, fontWeight: 500, letterSpacing: '-0.01em', textWrap: 'pretty' }}>
            {seite.stand.join(' ')}
          </p>
          {kennzeile.length > 0 && (
            <div data-test="portal-kennzeile" style={{ display: 'flex', flexWrap: 'wrap', gap: `${SPACE[1]} ${SPACE[4]}`, fontSize: TEXT.sm, color: MUTED }}>
              {kennzeile.map(k => <span key={k}>{k}</span>)}
            </div>
          )}
        </div>
        <Lage projekt={projekt} hoehe={isMobile ? 180 : 220} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: spalten, gap: isMobile ? SPACE[7] : SPACE[6], alignItems: 'start', marginBottom: SPACE[7] }}>
        <LetzteEinsaetze eintraege={seite.letzte} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE[7], minWidth: 0 }}>
          <NaechsteTermine termine={seite.termine} />
          {seite.wuensche.length > 0 && <Rueckfragen wuensche={seite.wuensche} />}
        </div>
      </div>

      <Unterlagen jahre={jahreMitLeistung} leistungen={leistungen} onNachweis={nachweisOeffnen}
        pflanzplaene={plaeneHier} angebote={angebote} />

      {rueckfrage && (
        <RueckfrageDialog projekt={projekt} termine={seite.termine}
          onClose={() => setRueckfrage(false)}
          onSenden={async (eintrag) => {
            const res = await sendeRueckfrage(eintrag)
            if (res.fehler) return res
            setDaten(d => ({ ...d, wuensche: res.wuensche }))
            setRueckfrage(false)
            setGesendet(true)
            return {}
          }} />
      )}
    </div>,
  )
}

// ── Bausteine ─────────────────────────────────────────────────────────────────

function Block({ titel, icon: Icon, test, children }) {
  return (
    <section data-test={test} style={{ minWidth: 0 }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], margin: `0 0 ${SPACE[3]}`, fontSize: TEXT.lg, fontWeight: 600, color: FG, letterSpacing: '-0.01em' }}>
        {Icon && <Icon size={16} color={MUTED} />} {titel}
      </h2>
      {children}
    </section>
  )
}

/** Ein Satz an der Stelle, an der noch nichts steht: was hier erscheinen wird. */
function Leer({ children }) {
  return (
    <div style={{ border: `1px dashed ${BORDER}`, borderRadius: RADIUS.md, padding: `${SPACE[4]} ${SPACE[4]}`, fontSize: TEXT.base, color: MUTED, lineHeight: 1.55 }}>
      {children}
    </div>
  )
}

// ── Lage: nur dieser eine Standort ────────────────────────────────────────────

function farbe(name) {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || undefined } catch { return undefined }
}

function helligkeit(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return 0
  const n = parseInt(m[1], 16)
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
}

function Lage({ projekt, hoehe }) {
  const umriss = useMemo(() => {
    if (!projekt.geojson) return null
    try {
      const b = L.geoJSON(projekt.geojson).getBounds()
      return b.isValid() ? b : null
    } catch { return null }
  }, [projekt])
  const punkt = projekt.lat != null && projekt.lng != null ? [Number(projekt.lat), Number(projekt.lng)] : null
  const rahmen = { height: hoehe, borderRadius: RADIUS.lg, overflow: 'hidden', border: `1px solid ${BORDER}`, background: SURFACE_2 }

  if (!umriss && !punkt) {
    return (
      <div data-test="portal-lage" style={{ ...rahmen, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: SPACE[5], textAlign: 'center', fontSize: TEXT.base, color: MUTED, lineHeight: 1.55 }}>
        Hier erscheint das Luftbild Ihres Standorts, sobald seine Lage hinterlegt ist.
      </div>
    )
  }

  // Leaflet zeichnet als SVG und kennt keine CSS-Variablen: Farbwert auflösen.
  // Auf dem Luftbild trägt die hellere der beiden Markenfarben die Linie,
  // im hellen wie im dunklen Thema.
  const [linie, flaeche] = [farbe('--luma-on-a'), farbe('--luma-a')].sort((x, y) => helligkeit(y) - helligkeit(x))
  const nadel = L.divIcon({
    html: `<div style="width:14px;height:14px;border-radius:50%;background:${flaeche};border:2px solid ${linie}"></div>`,
    className: '', iconSize: [14, 14], iconAnchor: [7, 7],
  })

  return (
    <figure data-test="portal-lage" style={{ margin: 0, minWidth: 0 }}>
      <div style={rahmen} aria-label={`Luftbild des Standorts ${projekt.name}`} role="img">
        <MapContainer key={projekt.id}
          {...(umriss ? { bounds: umriss.pad(0.6) } : { center: punkt, zoom: 17 })}
          maxZoom={19} style={{ width: '100%', height: '100%', background: SURFACE_2 }}
          zoomControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false}
          touchZoom={false} boxZoom={false} keyboard={false} attributionControl={false}>
          <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={19} />
          {umriss
            ? <GeoJSON data={projekt.geojson} interactive={false} style={{ color: linie, weight: 2.5, fillColor: flaeche, fillOpacity: 0.18 }} />
            : <Marker position={punkt} icon={nadel} interactive={false} keyboard={false} />}
        </MapContainer>
      </div>
      <figcaption style={{ fontSize: TEXT.xs, color: MUTED, marginTop: SPACE[1] }}>
        {umriss ? 'Ihr Standort im Luftbild, die Fläche ist umrandet.' : 'Ihr Standort im Luftbild.'} Bild: Esri
      </figcaption>
    </figure>
  )
}

// ── Letzte Einsätze ───────────────────────────────────────────────────────────

const PHASE = { vorher: 'Vorher', nachher: 'Nachher' }

function LetzteEinsaetze({ eintraege }) {
  const [alle, setAlle] = useState(false)
  const sichtbar = alle ? eintraege : eintraege.slice(0, 3)
  return (
    <Block titel="Letzte Einsätze" icon={ClipboardCheck} test="portal-einsaetze">
      {eintraege.length === 0 ? (
        <Leer>Sobald der erste Einsatz auf Ihrem Standort abgeschlossen ist, steht er hier: mit Datum, den ausgeführten Arbeiten und Fotos.</Leer>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE[3] }}>
          {sichtbar.map(e => (
            <Card key={e.datum} padding={`${SPACE[4]} ${SPACE[4]}`}>
              <div style={{ fontSize: TEXT.sm, color: MUTED }}>{datumInWorten(e.datum)}</div>
              <div style={{ fontSize: TEXT.md, fontWeight: 600, color: FG, marginTop: 2 }}>{e.titel || 'Einsatz vor Ort'}</div>
              {e.protokoll && (
                <ul style={{ margin: `${SPACE[2]} 0 0`, paddingLeft: SPACE[4], fontSize: TEXT.base, color: FG, lineHeight: 1.6 }}>
                  {e.protokoll.split(' · ').map((zeile, i) => <li key={i}>{zeile}</li>)}
                </ul>
              )}
              {e.fotos.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: SPACE[2], marginTop: SPACE[3] }}>
                  {sortiereFotos(e.fotos).map((f, i) => (
                    <figure key={i} style={{ margin: 0 }}>
                      <SpeicherLink href={f.url} target="_blank" rel="noreferrer" aria-label="Foto groß öffnen" style={{ display: 'block' }}>
                        <SpeicherBild src={f.url} alt={`Foto vom ${datumInWorten(e.datum)}${f.phase ? `, ${PHASE[f.phase].toLowerCase()}` : ''}`} loading="lazy"
                          style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: RADIUS.sm, border: `1px solid ${BORDER}`, display: 'block', background: SURFACE_2 }} />
                      </SpeicherLink>
                      {PHASE[f.phase] && <figcaption style={{ fontSize: TEXT.xs, color: MUTED, marginTop: 2 }}>{PHASE[f.phase]}</figcaption>}
                    </figure>
                  ))}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], fontSize: TEXT.sm, color: MUTED, marginTop: SPACE[2] }}>
                  <Camera size={13} /> Zu diesem Einsatz liegen keine Fotos vor.
                </div>
              )}
            </Card>
          ))}
          {eintraege.length > 3 && (
            <button type="button" onClick={() => setAlle(a => !a)} className="lu-tap"
              style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: `${SPACE[1]} 0`, color: A, cursor: 'pointer', fontFamily: SANS, fontSize: TEXT.base, fontWeight: 500 }}>
              {alle ? 'Nur die letzten drei zeigen' : `Alle ${eintraege.length} Einsätze zeigen`}
            </button>
          )}
        </div>
      )}
    </Block>
  )
}

function sortiereFotos(fotos) {
  const rang = { vorher: 0, nachher: 1 }
  return [...fotos].sort((a, b) => (rang[a.phase] ?? 2) - (rang[b.phase] ?? 2))
}

// ── Nächste Termine ───────────────────────────────────────────────────────────

function NaechsteTermine({ termine }) {
  const sichtbar = termine.slice(0, 5)
  return (
    <Block titel="Nächste Termine" icon={CalendarDays} test="portal-termine">
      {termine.length === 0 ? (
        <Leer>Sobald der nächste Termin feststeht, lesen Sie ihn hier. Die Termine plant Ihr LUMA-Team nach Witterung und Jahreszeit.</Leer>
      ) : (
        <Card padding="0">
          {sichtbar.map((t, i) => (
            <div key={t.id} style={{ padding: `${SPACE[3]} ${SPACE[4]}`, borderTop: i ? `1px solid ${BORDER}` : 'none' }}>
              <div style={{ fontSize: TEXT.md, fontWeight: 600, color: FG }}>
                {t.fest ? datumInWorten(t.datum) : `Woche ab ${datumInWorten(t.datum)}`}
              </div>
              <div style={{ fontSize: TEXT.base, color: MUTED, marginTop: 2 }}>
                {t.titel}{t.fest ? '' : ' · Tag steht noch nicht fest'}
              </div>
            </div>
          ))}
        </Card>
      )}
      {termine.length > sichtbar.length && (
        <div style={{ fontSize: TEXT.sm, color: MUTED, marginTop: SPACE[2] }}>
          {termine.length - sichtbar.length === 1 ? 'Ein weiterer Termin ist' : `${termine.length - sichtbar.length} weitere Termine sind`} später im Jahr geplant.
        </div>
      )}
    </Block>
  )
}

// ── Eigene Rückfragen ─────────────────────────────────────────────────────────

function Rueckfragen({ wuensche }) {
  return (
    <Block titel="Ihre Rückfragen" icon={MessageSquare} test="portal-rueckfragen">
      <Card padding="0">
        {wuensche.slice(0, 5).map((w, i) => {
          const stand = RUECKFRAGE_STAND[w.status] || RUECKFRAGE_STAND.offen
          const anliegen = ANLIEGEN.find(([id]) => id === w.typ)?.[1] || 'Rückfrage'
          return (
            <div key={w.id} style={{ padding: `${SPACE[3]} ${SPACE[4]}`, borderTop: i ? `1px solid ${BORDER}` : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2] }}>
                <span style={{ fontSize: TEXT.sm, color: MUTED }}>{datumInWorten(w.created_at)} · {anliegen}</span>
                <Badge color={stand.farbe}>{stand.text}</Badge>
              </div>
              {w.nachricht && <div style={{ fontSize: TEXT.base, color: FG, marginTop: SPACE[1], lineHeight: 1.5, overflowWrap: 'anywhere' }}>{w.nachricht}</div>}
            </div>
          )
        })}
      </Card>
    </Block>
  )
}

// ── Unterlagen und Nachweise ──────────────────────────────────────────────────

function Unterlagen({ jahre, leistungen, onNachweis, pflanzplaene, angebote }) {
  const leer = jahre.length === 0 && pflanzplaene.length === 0 && angebote.length === 0
  return (
    <Block titel="Unterlagen und Nachweise" icon={FileText} test="portal-unterlagen">
      {leer ? (
        <Leer>Hier finden Sie künftig den Leistungsnachweis je Jahr, Ihre Pflanzpläne und Ihre Angebote, sobald sie vorliegen.</Leer>
      ) : (
        <Card padding="0">
          {getrennt([...jahre.map(jahr => {
            const zeilen = leistungen.filter(l => jahrVon(l.date) === jahr)
            const tage = new Set(zeilen.map(l => String(l.date).slice(0, 10))).size
            const stunden = zeilen.reduce((s, l) => s + (Number(l.stunden) || 0), 0)
            return (
              <Zeile key={`n-${jahr}`} icon={ClipboardCheck}
                titel={`Leistungsnachweis ${jahr}`}
                text={`${tage === 1 ? '1 Einsatztag' : `${tage} Einsatztage`}, ${formatStunden(stunden)} · alle Ihre Standorte`}
                aktion={<Button variant="ghost" size="sm" onClick={() => onNachweis(jahr)}>Als PDF öffnen</Button>} />
            )
          }),
          ...pflanzplaene.map(plan => <PflanzplanZeile key={`p-${plan.id}`} plan={plan} />),
          ...angebote.map(a => (
            <Zeile key={`a-${a.id}`} icon={FileText}
              titel={`Angebot: ${a.titel || 'Pflege'}`}
              text={[a.angebotsnummer && `Nr. ${a.angebotsnummer}`, zeitraum(a)].filter(Boolean).join(' · ')}
              aktion={<Badge color={a.status === 'angenommen' ? OK : WARN}>{a.status === 'angenommen' ? 'angenommen' : 'liegt Ihnen zur Prüfung vor'}</Badge>} />
          ))])}
        </Card>
      )}
    </Block>
  )
}

/** Zeilen einer Liste, mit einer Linie zwischen je zweien. */
function getrennt(zeilen) {
  return zeilen.map((z, i) => <div key={z.key} style={{ borderTop: i ? `1px solid ${BORDER}` : 'none' }}>{z}</div>)
}

function zeitraum(a) {
  if (!a.zeitraum_von && !a.zeitraum_bis) return ''
  const von = jahrVon(a.zeitraum_von), bis = jahrVon(a.zeitraum_bis)
  if (von && bis) return von === bis ? `für ${von}` : `für ${von} bis ${bis}`
  return von ? `ab ${von}` : `bis ${bis}`
}

function Zeile({ icon: Icon, titel, text, aktion, children }) {
  return (
    <div style={{ padding: `${SPACE[3]} ${SPACE[4]}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], flexWrap: 'wrap' }}>
        <Icon size={16} color={MUTED} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: TEXT.md, fontWeight: 600, color: FG }}>{titel}</div>
          {text && <div style={{ fontSize: TEXT.sm, color: MUTED, marginTop: 2 }}>{text}</div>}
        </div>
        {aktion}
      </div>
      {children}
    </div>
  )
}

function PflanzplanZeile({ plan }) {
  const [offen, setOffen] = useState(false)
  const positionen = plan.positionen || []
  const pflanzen = positionen.reduce((s, p) => s + (Number(p.count) || 1), 0)
  const heimisch = positionen.length ? Math.round((positionen.filter(p => p.heimisch).length / positionen.length) * 100) : null
  const text = [
    PFLANZPLAN_STAND[plan.status],
    positionen.length > 0 && `${positionen.length} Arten, ${pflanzen} Pflanzen`,
    heimisch != null && `${heimisch} % heimische Arten`,
    plan.flaeche_m2 != null && `${Math.round(Number(plan.flaeche_m2))} m²`,
  ].filter(Boolean).join(' · ')

  return (
    <Zeile icon={Leaf} titel={`Pflanzplan: ${plan.titel || 'ohne Titel'}`} text={text}
      aktion={positionen.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => setOffen(o => !o)} aria-expanded={offen}>
          Pflanzliste <ChevronDown size={13} style={{ transform: offen ? 'rotate(180deg)' : 'none' }} />
        </Button>
      )}>
      {offen && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: SPACE[2], marginTop: SPACE[3] }}>
          {positionen.map((pos, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: SPACE[2], padding: `${SPACE[2]} ${SPACE[3]}`, background: BG, borderRadius: RADIUS.md, fontSize: TEXT.base }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, color: FG }}>{pos.name}</div>
                {pos.latin && <div style={{ fontSize: TEXT.xs, color: MUTED, fontStyle: 'italic' }}>{pos.latin}</div>}
              </div>
              <span style={{ fontSize: TEXT.sm, color: MUTED }}>{pos.count || 1} Stück</span>
            </div>
          ))}
        </div>
      )}
    </Zeile>
  )
}

// ── Rückfrage ─────────────────────────────────────────────────────────────────

function RueckfrageDialog({ projekt, termine, onClose, onSenden }) {
  const [typ, setTyp] = useState('hinweis')
  const [wunschtag, setWunschtag] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState(false)

  async function senden(e) {
    e.preventDefault()
    const f = new FormData(e.target)
    // Nur ein Pflegegang lässt sich verknüpfen. Ein fester Termin steht
    // stattdessen als erste Zeile in der Nachricht, damit das Team ihn kennt.
    const termin = typ === 'verschieben' ? termine.find(t => t.id === f.get('termin')) : null
    const text = String(f.get('nachricht') || '').trim()
    // Die Wunschwoche kommt als Datum und wird als Kalenderwoche gespeichert.
    const woche = typ === 'verschieben' && wunschtag ? isoWocheVon(wunschtag) : null
    setSendet(true); setFehler(false)
    const res = await onSenden({
      gang_id: termin?.gangId || null,
      project_id: projekt.id,
      typ,
      wunsch_jahr: woche?.jahr ?? null,
      wunsch_kw: woche?.kw ?? null,
      nachricht: termin?.fest ? `Betrifft den Termin am ${datumInWorten(termin.datum)} (${termin.titel}). ${text}` : text,
      status: 'offen',
    })
    if (res?.fehler) { setFehler(true); setSendet(false) }
  }

  return (
    <Modal eyebrow={projekt.name} eyebrowColor={MUTED} title="Rückfrage stellen" onClose={onClose} maxWidth={480}>
      <form onSubmit={senden} data-test="portal-rueckfrage-form" style={{ padding: SPACE[5], display: 'flex', flexDirection: 'column', gap: SPACE[4] }}>
        <label>
          <span style={LABEL_STYLE}>Worum geht es?</span>
          <select name="typ" value={typ} onChange={e => setTyp(e.target.value)} style={INPUT_STYLE}>
            {ANLIEGEN.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
        </label>
        {typ === 'verschieben' && termine.length > 0 && (
          <label>
            <span style={LABEL_STYLE}>Welcher Termin?</span>
            <select name="termin" defaultValue={termine[0].id} style={INPUT_STYLE}>
              {termine.map(t => <option key={t.id} value={t.id}>{t.fest ? '' : 'Woche ab '}{datumInWorten(t.datum)} · {t.titel}</option>)}
            </select>
          </label>
        )}
        {typ === 'verschieben' && (
          <label>
            <span style={LABEL_STYLE}>Wann würde es Ihnen besser passen? (freiwillig)</span>
            <DateInput value={wunschtag} onChange={setWunschtag} />
          </label>
        )}
        <label>
          <span style={LABEL_STYLE}>Ihre Nachricht</span>
          <textarea name="nachricht" rows={4} required placeholder="Was möchten Sie uns mitteilen?"
            style={{ ...INPUT_STYLE, resize: 'vertical' }} />
        </label>
        {fehler && (
          <div role="alert" style={{ fontSize: TEXT.sm, color: FG, background: tint(WARN, 12), border: `1px solid ${tint(WARN, 35)}`, borderRadius: RADIUS.md, padding: `${SPACE[2]} ${SPACE[3]}`, lineHeight: 1.5 }}>
            Ihre Rückfrage konnte gerade nicht gesendet werden. Bitte versuchen Sie es noch einmal.
          </div>
        )}
        <div style={{ fontSize: TEXT.sm, color: MUTED, lineHeight: 1.5 }}>
          Ihre Rückfrage geht direkt an Ihr LUMA-Team.
        </div>
        <ModalActions onCancel={onClose} submitLabel={sendet ? 'Wird gesendet …' : 'Senden'} />
      </form>
    </Modal>
  )
}

/** ISO-Jahr und ISO-Woche eines Datums aus dem Datumsfeld („2027-04-09“). */
function isoWocheVon(iso) {
  const [j, m, t] = iso.split('-').map(Number)
  if (!j || !m || !t) return null
  const d = new Date(Date.UTC(j, m - 1, t))
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return { jahr: d.getUTCFullYear(), kw: Math.ceil(((d - start) / 86400000 + 1) / 7) }
}
