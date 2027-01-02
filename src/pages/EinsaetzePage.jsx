// Einsätze-Hub: bündelt Wochenplan, Liste (Einsatzübersicht) und
// Kalender unter einer festen Kopfzeile. Die Kopfzeile sieht in allen drei
// Ansichten gleich aus: links die Reiter, daneben die Navigation der Ansicht,
// rechts der eine Knopf „Einsatz“ (S15 in KRITIK-RUNDE2.md).
// Der zuletzt gewählte Modus wird gemerkt (localStorage); /calendar,
// /wochenplan und /jobs leiten hierher um.
import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { A, BG, SURFACE, BORDER, MUTED, A14 } from '../lib/theme.js'
import { SANS, Button } from '../components/ui.jsx'
import { useBreakpoint } from '../lib/useBreakpoint.js'
import { useOps } from '../context/OpsContext.jsx'
import { isoToday } from '../lib/storage.js'
import JobModal from '../components/JobModal.jsx'

const JobsPage       = lazy(() => import('./JobsPage.jsx'))
const CalendarPage   = lazy(() => import('./CalendarPage.jsx'))
const WochenplanPage = lazy(() => import('./WochenplanPage.jsx'))

// Reihenfolge = Häufigkeit: der Wochenplan plant, die Liste arbeitet ab, der
// Kalender mit seinen Rastern ist die Ausnahme.
const VIEWS = [
  { id: 'wochenplan', label: 'Wochenplan' },   // nicht „Woche“: so heißt schon ein Raster des Kalenders
  { id: 'liste',      label: 'Liste' },
  { id: 'kalender',   label: 'Kalender' },
]
const LS_KEY = 'luma_einsaetze_view'

// Die Liste (JobsPage) bringt einen eigenen Seitenkopf mit Titel und Knopf
// „Neuer Einsatz“ mit. Im Hub trägt die feste Kopfzeile beides; der zweite
// Kopf wird hier ausgeblendet, damit es genau einen Knopf an einer Stelle gibt.
const LISTE_OHNE_KOPF = '[data-einsaetze-liste] div:has(> div > h1) { display: none !important; }'

function Loader() {
  return <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, color: MUTED, fontFamily: SANS, fontSize: 13 }}>lädt…</div>
}

export default function EinsaetzePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { createJob, createRecurring } = useOps()
  const bp = useBreakpoint()
  const isMobile = bp === 'xs' || bp === 'sm'
  const [view, setView] = useState(() => {
    const q = searchParams.get('view')
    if (q && VIEWS.some(v => v.id === q)) return q
    try { const s = localStorage.getItem(LS_KEY); if (VIEWS.some(v => v.id === s)) return s } catch {}
    // Standard: Wochenplan — die Planungsansicht ist der häufigste Einstieg (Wunsch Malte, 08/2026)
    return 'wochenplan'
  })
  // Platz in der Kopfzeile, in den Woche und Kalender ihre Navigation setzen
  const [kopf, setKopf] = useState(null)
  // Zähler: jeder Klick auf „Einsatz“ öffnet das Anlegen in der offenen Ansicht.
  // Die Ansicht zählt ab 0 mit; ein Klick, während sie noch lädt, geht so nicht verloren.
  const [neu, setNeu] = useState(0)
  const [listeNeu, setListeNeu] = useState(false)

  // Deep-Links (?view=…) aus Redirects übernehmen, danach Param aufräumen
  useEffect(() => {
    const q = searchParams.get('view')
    if (q && VIEWS.some(v => v.id === q)) {
      setView(q)
      searchParams.delete('view')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams])

  function switchView(id) {
    setView(id)
    setNeu(0)   // ein Klick auf „Einsatz“ gilt nur für die Ansicht, in der er fiel
    try { localStorage.setItem(LS_KEY, id) } catch {}
  }

  function einsatzAnlegen() {
    if (view === 'liste') setListeNeu(true)
    else setNeu(n => n + 1)
  }

  function listeSpeichern(result) {
    if (result.type === 'job') createJob(result.data)
    else if (result.type === 'recurring') createRecurring(result.data)
    setListeNeu(false)
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: BG }}>
      <style>{LISTE_OHNE_KOPF}</style>
      {/* Feste Kopfzeile: Reiter links, Navigation der Ansicht, „Einsatz“ rechts */}
      <div data-test="einsaetze-kopf" style={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: isMobile ? 8 : 12,
        padding: isMobile ? '8px 12px' : '10px 20px', minHeight: isMobile ? 0 : 56, boxSizing: 'border-box',
        borderBottom: `1px solid ${BORDER}`, background: SURFACE, flexShrink: 0, fontFamily: SANS,
      }}>
        <h1 style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', margin: 0 }}>Einsätze</h1>
        <div role="tablist" aria-label="Ansicht der Einsätze" style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
          {VIEWS.map(({ id, label }) => (
            <button key={id} role="tab" aria-selected={view === id} data-test={`einsaetze-reiter-${id}`}
              onClick={() => switchView(id)} className={view === id ? 'lu-tap' : 'lu-tab lu-tap'}
              style={{
                padding: isMobile ? '6px 12px' : '6px 14px', borderRadius: 8, border: 'none',
                background: view === id ? A14 : 'transparent', color: view === id ? A : MUTED,
                cursor: 'pointer', fontSize: 14, fontWeight: view === id ? 600 : 400,
                fontFamily: SANS, whiteSpace: 'nowrap',
                display: 'inline-flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              }}>
              {label}
              {/* Unsichtbare fette Fassung hält die Breite: der Reiter wandert nicht, wenn er aktiv wird */}
              <span aria-hidden="true" style={{ fontWeight: 600, height: 0, overflow: 'hidden', visibility: 'hidden' }}>{label}</span>
            </button>
          ))}
        </div>
        {/* Am Telefon rutscht die Navigation der Ansicht in eine zweite Zeile */}
        <div ref={setKopf} data-test="einsaetze-kopf-mitte" style={{
          display: 'flex', alignItems: 'center', gap: 8, minWidth: 0,
          ...(isMobile ? { order: 3, flexBasis: '100%', display: view === 'liste' ? 'none' : 'flex' } : { flex: 1, paddingLeft: 12, borderLeft: view === 'liste' ? 'none' : `1px solid ${BORDER}` }),
        }} />
        <Button icon={Plus} onClick={einsatzAnlegen} data-test="einsatz-neu" style={{ marginLeft: 'auto', flexShrink: 0 }}>
          Einsatz
        </Button>
      </div>

      {/* Inhalt: Kalender füllt die Höhe, Liste und Woche scrollen selbst */}
      {view === 'kalender' ? (
        <Suspense fallback={<Loader />}>
          {kopf && <CalendarPage kopf={kopf} neuEinsatz={neu} />}
        </Suspense>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <Suspense fallback={<Loader />}>
            {view === 'liste' && <div data-einsaetze-liste><JobsPage /></div>}
            {view === 'wochenplan' && kopf && <WochenplanPage embedded kopf={kopf} neuEinsatz={neu} />}
          </Suspense>
        </div>
      )}

      {listeNeu && (
        <JobModal initialDate={isoToday()} onSave={listeSpeichern} onClose={() => setListeNeu(false)} />
      )}
    </div>
  )
}
