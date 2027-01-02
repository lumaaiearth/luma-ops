// Startansicht von „Zeiten“: die eigenen Einsätze von heute und noch
// unbestätigte der letzten Tage. Die geplante Dauer ist vorbelegt, ein Tipp
// bucht sie. Haben alle Eingeteilten bestätigt, ist der Einsatz erledigt
// (derselbe Abschluss wie im Dialog „Einsatz abschließen“); bis dahin steht
// dabei, auf wen er wartet. Das freie Formular liegt hinter „Anderen Eintrag
// erfassen“.
import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Plus, CalendarCheck, X } from 'lucide-react'
import { useTime } from '../../context/TimeContext.jsx'
import { useOps } from '../../context/OpsContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { SURFACE, BORDER, FG, MUTED, OK, WARN, SPACE, RADIUS, TEXT, tint } from '../../lib/theme.js'
import { Button, EmptyState, SectionLabel, INPUT_STYLE } from '../ui.jsx'
import { isoToday, weekStart, getWeekDays } from '../../lib/storage.js'
import { meineEinsaetze, eintragFuer, statusNachBestaetigung, aufzaehlung } from './einsaetze.js'
import { findPerson } from '../../lib/people.js'
import { zahl, stunden, parseStunden, schritt, tagName } from './format.js'
import LogForm from './LogForm.jsx'

// Fixture-Modus (Playwright-Abnahme): Testeinsätze nur für diese Ansicht.
// Vite ersetzt die Bedingung beim Produktionsbau durch false, der Zweig samt
// Import fällt aus dist/ heraus (gleiches Muster wie portalDaten.js).
const FIXTURE = !!import.meta.env.VITE_BIOME_FIXTURE

function useTestEinsaetze() {
  const [jobs, setJobs] = useState([])
  useEffect(() => {
    if (!FIXTURE) return
    let weg = false
    import('../../../fixtures/zeiten.js').then(({ zeitenFixture }) => {
      let variante = ''
      try { variante = localStorage.getItem('luma_abnahme_zeiten') || '' } catch { /* ohne Speicher: Standard */ }
      if (!weg) setJobs(zeitenFixture(new Date(), variante).jobs)
    })
    return () => { weg = true }
  }, [])
  return [jobs, setJobs]
}

const uhr = (t) => (t || '').slice(0, 5)

function Zeile({ zeile, projekt, heute, isMobile, onBestaetigen, onZuruecknehmen }) {
  const { job, geplant, bestaetigt, summe, gebucht } = zeile
  const [text, setText] = useState(geplant != null ? zahl(geplant) : '')
  const wert = parseStunden(text)
  const titel = job.title || 'Einsatz'
  const zeit = job.start_time && job.end_time ? `${uhr(job.start_time)}–${uhr(job.end_time)} Uhr` : null
  const abgerechnet = gebucht.some(e => e.invoice_id)
  // Nach dem eigenen Bestätigen: Ist der Einsatz damit erledigt, oder auf wen wartet er noch?
  const stand = zeile.erledigt ? 'Einsatz erledigt'
    : zeile.fehlt.length ? `wartet auf ${aufzaehlung(zeile.fehlt.map(id => findPerson(id)?.name || 'eine weitere Person'))}`
    : null

  const angaben = [
    zeile.istHeute ? null : tagName(job.date, heute),
    projekt?.name,
    zeit,
    !bestaetigt && geplant != null ? `geplant ${stunden(geplant)}` : null,
    !bestaetigt && geplant == null ? 'keine Dauer geplant' : null,
  ].filter(Boolean)

  const knopf = {
    width: 44, height: 44, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'transparent', border: 'none', color: FG, cursor: 'pointer',
  }

  return (
    <div data-test="zeiten-einsatz" data-einsatz={job.id}
      style={{
        display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row',
        gap: isMobile ? SPACE[3] : SPACE[4], padding: SPACE[4],
        background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md,
      }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: TEXT.lg, fontWeight: 600, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titel}</div>
        <div style={{ fontSize: TEXT.sm, color: MUTED, marginTop: 2, lineHeight: 1.5 }}>{angaben.join(' · ')}</div>
      </div>

      {bestaetigt ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: isMobile ? 'flex-start' : 'flex-end', gap: 2 }}>
            <span data-test="zeiten-bestaetigt" style={{ display: 'inline-flex', alignItems: 'center', gap: SPACE[2], fontSize: TEXT.base, fontWeight: 500, color: OK }}>
              <Check size={16} /> {stunden(summe)} bestätigt
            </span>
            {stand && <span data-test="zeiten-stand" style={{ fontSize: TEXT.sm, color: MUTED }}>{stand}</span>}
          </span>
          {!abgerechnet && (
            <Button variant="ghost" size="sm" onClick={() => onZuruecknehmen(zeile)}>Zurücknehmen</Button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: SPACE[2] }}>
          <div style={{ display: 'flex', alignItems: 'center', border: `1px solid ${BORDER}`, borderRadius: RADIUS.md, flexShrink: 0 }}>
            <button type="button" style={knopf} className="lu-btn-ghost" aria-label={`Eine Viertelstunde weniger für ${titel}`}
              disabled={!wert} onClick={() => setText(zahl(schritt(wert || 0, -1)))}>
              <Minus size={16} />
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4, padding: '0 2px', cursor: 'text' }}>
              <input type="text" inputMode="decimal" autoComplete="off" value={text} placeholder="0"
                aria-label={`Stunden für ${titel}`} aria-invalid={text !== '' && wert == null}
                onChange={e => setText(e.target.value)}
                onBlur={() => { if (wert != null) setText(zahl(wert)) }}
                onKeyDown={e => { if (e.key === 'Enter' && wert != null) onBestaetigen(zeile, wert) }}
                style={{ ...INPUT_STYLE, width: 46, height: 44, padding: 0, textAlign: 'right', border: 'none', borderRadius: 0, background: 'transparent', fontSize: TEXT.lg, fontWeight: 600, color: text !== '' && wert == null ? WARN : FG }} />
              <span aria-hidden="true" style={{ fontSize: TEXT.base, color: MUTED }}>h</span>
            </label>
            <button type="button" style={knopf} className="lu-btn-ghost" aria-label={`Eine Viertelstunde mehr für ${titel}`}
              disabled={(wert || 0) >= 24} onClick={() => setText(zahl(schritt(wert || 0, 1)))}>
              <Plus size={16} />
            </button>
          </div>
          <Button icon={isMobile ? undefined : Check} disabled={wert == null} onClick={() => onBestaetigen(zeile, wert)}
            style={{ minHeight: 44, ...(isMobile ? { flex: '1 1 150px', padding: '7px 10px' } : null) }}>
            Stunden bestätigen
          </Button>
        </div>
      )}
    </div>
  )
}

export default function Heute({ isMobile, onEintraege }) {
  const { entries, logTime, deleteEntry } = useTime()
  const { jobs, projects, setJobStatus } = useOps()
  const { user, myTeamId, isAdmin } = useAuth()
  const [testJobs, setTestJobs] = useTestEinsaetze()
  const heute = isoToday()
  const [formOffen, setFormOffen] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)

  const ich = useMemo(() => [myTeamId, user?.id].filter(Boolean), [myTeamId, user?.id])
  const zeilen = useMemo(
    () => meineEinsaetze({ jobs: [...jobs, ...testJobs], entries, ich, heute }),
    [jobs, testJobs, entries, ich, heute])

  const heutige = zeilen.filter(z => z.istHeute)
  const aeltere = zeilen.filter(z => !z.istHeute)

  const woche = getWeekDays(weekStart(heute))
  const wochenSumme = entries.filter(e => ich.includes(e.user_id) && woche.includes(e.date))
    .reduce((s, e) => s + Number(e.hours || 0), 0)

  // Einsätze aus den Testdaten kennt die Datenbank nicht: ihr Status ändert sich nur hier.
  function setzeStatus(job, status) {
    if (testJobs.some(j => j.id === job.id)) setTestJobs(liste => liste.map(j => j.id === job.id ? { ...j, status } : j))
    else setJobStatus(job.id, status)
  }
  function bestaetigen(zeile, h) {
    const eintrag = logTime(eintragFuer(zeile, h))
    const status = statusNachBestaetigung(zeile.job, [...entries, eintrag])
    if (status) setzeStatus(zeile.job, status)
  }
  function zuruecknehmen(zeile) {
    const weg = zeile.gebucht.filter(e => !e.invoice_id)
    weg.forEach(e => deleteEntry(e.id))
    const status = statusNachBestaetigung(zeile.job, entries.filter(e => !weg.includes(e)), true)
    if (status) setzeStatus(zeile.job, status)
  }
  function speichern(daten) {
    logTime(daten)
    setGespeichert(true)
    setTimeout(() => setGespeichert(false), 3500)
  }

  const projekt = id => projects.find(p => p.id === id)
  const liste = (teil) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE[2] }}>
      {teil.map(z => (
        <Zeile key={z.job.id} zeile={z} projekt={projekt(z.job.project_id)} heute={heute} isMobile={isMobile}
          onBestaetigen={bestaetigen} onZuruecknehmen={zuruecknehmen} />
      ))}
    </div>
  )
  const andererEintrag = (
    <Button variant="ghost" icon={Plus} onClick={() => setFormOffen(true)} style={{ minHeight: 44 }}>
      Anderen Eintrag erfassen
    </Button>
  )
  const ohneZuordnung = !isAdmin && !myTeamId

  return (
    <div data-test="zeiten-heute" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: SPACE[5] }}>
      {heutige.length > 0 ? (
        <section>
          <SectionLabel style={{ marginBottom: SPACE[2] }}>Deine Einsätze heute</SectionLabel>
          {liste(heutige)}
        </section>
      ) : (
        <EmptyState icon={CalendarCheck}
          title="Heute ist kein Einsatz für dich eingeplant."
          hint={ohneZuordnung
            ? 'Dein Konto ist noch keiner Person im Team zugeordnet. Bitte sag der Geschäftsführung Bescheid, dann erscheinen deine Einsätze hier.'
            : aeltere.length ? 'Weiter unten stehen noch Einsätze der letzten Tage, die du bestätigen kannst.' : 'Hast du trotzdem gearbeitet, trag die Zeit selbst ein.'}
          action={!formOffen && !aeltere.length ? andererEintrag : null} />
      )}

      {aeltere.length > 0 && (
        <section>
          <SectionLabel style={{ marginBottom: SPACE[2] }}>Noch nicht bestätigt</SectionLabel>
          {liste(aeltere)}
        </section>
      )}

      {formOffen ? (
        <section data-test="zeiten-formular" style={{ padding: SPACE[4], background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACE[3] }}>
            <div style={{ fontSize: TEXT.lg, fontWeight: 600, color: FG }}>Anderen Eintrag erfassen</div>
            <button type="button" onClick={() => setFormOffen(false)} aria-label="Formular schließen" className="lu-btn-ghost lu-tap-icon"
              style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', color: MUTED, cursor: 'pointer', borderRadius: RADIUS.sm }}>
              <X size={16} />
            </button>
          </div>
          <LogForm onSave={speichern} />
        </section>
      ) : (
        (heutige.length > 0 || aeltere.length > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[3], flexWrap: 'wrap' }}>
            <span style={{ fontSize: TEXT.sm, color: MUTED }}>
              {wochenSumme > 0 ? `Diese Woche hast du ${stunden(wochenSumme)} gebucht.` : 'Diese Woche ist noch nichts gebucht.'}
            </span>
            {andererEintrag}
          </div>
        )
      )}

      {gespeichert && (
        <div role="status" className="lu-fade-in" style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], padding: '10px 14px', background: tint(OK, 10), border: `1px solid ${tint(OK, 30)}`, borderRadius: RADIUS.md, color: OK, fontSize: TEXT.base }}>
          <Check size={14} /> Eintrag gespeichert
          <button type="button" onClick={onEintraege} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: OK, cursor: 'pointer', fontSize: TEXT.sm, textDecoration: 'underline', fontFamily: 'inherit' }}>
            Zu den Einträgen
          </button>
        </div>
      )}
    </div>
  )
}
