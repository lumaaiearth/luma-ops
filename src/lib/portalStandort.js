// ─────────────────────────────────────────────────────────────────────────────
// Kundenportal als Standortseite: aus den Zeilen der Kunden-Ansichten wird,
// was die Seite zeigt. Reine Funktionen ohne React und ohne Netz, damit der
// Satz zum Stand einzeln prüfbar ist (scripts/test-portal-standort.mjs).
//
// Grundsatz: Nichts behaupten, was die Daten nicht hergeben. Ein vergangener
// Einsatz gilt nur dann als erfolgt, wenn er abgeschlossen ist, Stunden
// erfasst wurden oder Fotos vorliegen. Ein bloß geplanter Termin, der
// verstrichen ist, taucht nicht als „wir waren vor Ort“ auf.
// ─────────────────────────────────────────────────────────────────────────────

import { MONATE, isoKW } from './leistungsnachweis.js'

const tag = (wert) => String(wert || '').slice(0, 10)

/** Lokales ISO-Datum. Nicht toISOString: in Berlin liegt UTC nachts im Vortag. */
export function isoHeute(heute = new Date()) {
  const m = String(heute.getMonth() + 1).padStart(2, '0')
  const t = String(heute.getDate()).padStart(2, '0')
  return `${heute.getFullYear()}-${m}-${t}`
}

/** „2027-03-12“ → „12. März“, mit Jahr, wenn es nicht das laufende ist. */
export function datumInWorten(iso, heute = new Date()) {
  const [j, m, t] = tag(iso).split('-').map(Number)
  if (!j || !m || !t) return ''
  const kurz = `${t}. ${MONATE[m - 1]}`
  return j === heute.getFullYear() ? kurz : `${kurz} ${j}`
}

/** Montag einer ISO-Kalenderwoche als ISO-Datum. */
export function montagDerKW(jahr, kw) {
  // Der 4. Januar liegt immer in KW 1.
  const d = new Date(Date.UTC(jahr, 0, 4))
  const wochentag = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() - wochentag + 1 + (kw - 1) * 7)
  return d.toISOString().slice(0, 10)
}

/** ISO-Jahr und ISO-Woche eines Datums (das ISO-Jahr weicht um Neujahr ab). */
function jahrUndKW(iso) {
  const [j, m, t] = tag(iso).split('-').map(Number)
  const d = new Date(j, m - 1, t)
  const kw = isoKW(d)
  const jahr = m === 1 && kw > 50 ? j - 1 : m === 12 && kw === 1 ? j + 1 : j
  return { jahr, kw }
}

const ERLEDIGT = new Set(['done', 'archived'])

/**
 * Was auf einem Standort geschehen ist: ein Eintrag je Tag, neuester zuerst.
 * @returns {Array<{datum, titel, protokoll, fotos: Array}>}
 */
export function neuigkeiten({ projectId, leistungen = [], einsaetze = [], fotos = [], heute = new Date() }) {
  const bis = isoHeute(heute)
  const tage = new Map()
  const eintrag = (datum) => {
    let e = tage.get(datum)
    if (!e) { e = { datum, titel: [], protokoll: '', fotos: [], belegt: false }; tage.set(datum, e) }
    return e
  }

  for (const l of leistungen) {
    const d = tag(l?.date)
    if (!d || l.project_id !== projectId || d > bis) continue
    const e = eintrag(d)
    e.belegt = true
    if (l.leistungen) e.protokoll = l.leistungen
  }
  for (const f of fotos) {
    const d = tag(f?.einsatz_datum || f?.created_at)
    if (!d || f.project_id !== projectId || d > bis) continue
    const e = eintrag(d)
    e.belegt = true
    e.fotos.push({ url: f.url, phase: f.phase || null })
    if (f.einsatz_titel && !e.titel.includes(f.einsatz_titel)) e.titel.push(f.einsatz_titel)
  }
  for (const j of einsaetze) {
    const d = tag(j?.date)
    if (!d || j.project_id !== projectId || d > bis) continue
    const abgeschlossen = ERLEDIGT.has(j.status)
    // Ein verstrichener, nie abgeschlossener Termin allein belegt nichts.
    if (!abgeschlossen && !tage.has(d)) continue
    const e = eintrag(d)
    if (abgeschlossen) e.belegt = true
    if (j.title && !e.titel.includes(j.title)) e.titel.push(j.title)
  }

  return [...tage.values()]
    .filter(e => e.belegt)
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .map(e => ({ datum: e.datum, titel: e.titel.join(', '), protokoll: e.protokoll, fotos: e.fotos }))
}

/**
 * Was auf einem Standort ansteht: feste Termine zuerst, danach Pflegegänge,
 * für die es erst eine Woche gibt.
 * @returns {Array<{id, datum, titel, fest, gangId}>}  `datum` ist bei einem
 *   Pflegegang der Montag seiner Woche.
 */
export function naechsteTermine({ projectId, einsaetze = [], gaenge = [], heute = new Date() }) {
  const ab = isoHeute(heute)
  const fest = einsaetze
    .filter(j => j && j.project_id === projectId && tag(j.date) >= ab && !ERLEDIGT.has(j.status))
    .map(j => ({ id: `e-${j.id}`, datum: tag(j.date), titel: j.title || 'Einsatz', fest: true, gangId: null }))

  // Wochen, in denen bereits ein fester Termin steht: Der Pflegegang dieser
  // Woche ist dann derselbe Besuch und würde nur doppelt erscheinen.
  const belegteWochen = new Set(fest.map(t => { const w = jahrUndKW(t.datum); return `${w.jahr}-${w.kw}` }))
  const dieseWoche = jahrUndKW(ab)

  const wochen = gaenge
    .filter(g => g && g.project_id === projectId && (g.status === 'geplant' || g.status === 'terminiert'))
    .filter(g => {
      const jahr = Number(g.jahr), kw = Number(g.kw)
      if (!jahr || !kw) return false
      if (jahr < dieseWoche.jahr || (jahr === dieseWoche.jahr && kw < dieseWoche.kw)) return false
      return !belegteWochen.has(`${jahr}-${kw}`)
    })
    .map(g => ({
      id: `g-${g.id}`, datum: montagDerKW(Number(g.jahr), Number(g.kw)),
      titel: g.titel || 'Pflegegang', fest: false, gangId: g.id,
    }))

  return [...fest, ...wochen].sort((a, b) => a.datum.localeCompare(b.datum) || (a.fest ? -1 : 1))
}

/** Pflegegänge des Jahres: wie viele vereinbart, wie viele erledigt. */
export function pflegeFortschritt({ projectId, gaenge = [], jahr }) {
  const relevant = gaenge.filter(g => g && g.project_id === projectId
    && Number(g.jahr) === Number(jahr) && g.status !== 'entfallen')
  return { gesamt: relevant.length, erledigt: relevant.filter(g => g.status === 'erledigt').length }
}

/**
 * Der Satz zum Stand, in Alltagssprache. Bis zu drei kurze Sätze:
 * was zuletzt war, was als Nächstes kommt, was gerade offen ist.
 */
export function standInWorten({ letzte = [], termine = [], wuensche = [], angebote = [], heute = new Date() }) {
  const saetze = []

  const l = letzte[0]
  if (l) {
    saetze.push(`Zuletzt waren wir am ${datumInWorten(l.datum, heute)} bei Ihnen vor Ort${l.titel ? `: ${l.titel}` : ''}.`)
  } else {
    saetze.push('Auf diesem Standort ist noch kein Einsatz dokumentiert.')
  }

  const n = termine[0]
  if (n?.fest) {
    saetze.push(n.datum === isoHeute(heute)
      ? 'Heute sind wir wieder bei Ihnen.'
      : `Der nächste Termin ist am ${datumInWorten(n.datum, heute)}.`)
  } else if (n) {
    saetze.push(`Der nächste Pflegegang ist für die Woche ab ${datumInWorten(n.datum, heute)} geplant.`)
  } else {
    saetze.push('Ein nächster Termin steht noch nicht fest.')
  }

  const offen = wuensche.filter(w => w.status === 'offen')
  const zurPruefung = angebote.filter(a => a.status === 'versendet')
  if (offen.length === 1) saetze.push('Ihre Rückfrage ist bei uns in Prüfung.')
  else if (offen.length > 1) saetze.push(`${offen.length} Rückfragen von Ihnen sind bei uns in Prüfung.`)
  else if (zurPruefung.length === 1) saetze.push('Ein Angebot liegt Ihnen zur Prüfung vor.')
  else if (zurPruefung.length > 1) saetze.push(`${zurPruefung.length} Angebote liegen Ihnen zur Prüfung vor.`)

  return saetze
}

/** Alles, was die Standortseite für einen Standort braucht. */
export function standortSeite({ projekt, leistungen, einsaetze, gaenge, fotos, wuensche = [], angebote = [], heute = new Date() }) {
  const projectId = projekt.id
  const letzte = neuigkeiten({ projectId, leistungen, einsaetze, fotos, heute })
  const termine = naechsteTermine({ projectId, einsaetze, gaenge, heute })
  const eigeneWuensche = wuensche.filter(w => w.project_id === projectId)
  const jahr = heute.getFullYear()
  return {
    letzte, termine,
    wuensche: eigeneWuensche,
    fortschritt: pflegeFortschritt({ projectId, gaenge, jahr }),
    jahr,
    stand: standInWorten({ letzte, termine, wuensche: eigeneWuensche, angebote, heute }),
  }
}

/** Standort, der zuerst gezeigt wird: der mit der jüngsten Bewegung. */
export function ersterStandort({ projekte = [], leistungen = [], einsaetze = [], fotos = [], heute = new Date() }) {
  let bester = projekte[0] || null, juengstes = ''
  for (const p of projekte) {
    const d = neuigkeiten({ projectId: p.id, leistungen, einsaetze, fotos, heute })[0]?.datum || ''
    if (d > juengstes) { juengstes = d; bester = p }
  }
  return bester
}
