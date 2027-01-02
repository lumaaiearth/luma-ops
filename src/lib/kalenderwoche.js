// Kalenderwoche und Wochenkopf für Wochenplan und Kalender.
// Reine Funktionen ohne Browser, geprüft in scripts/test-kalenderwoche.mjs.
//
// Anlass (K6 in KRITIK-RUNDE2.md): Der Wochenplan hängte das Jahr des Montags
// an das Datum des Sonntags. In der Woche über den Jahreswechsel stand dort
// „28.12. – 3.1.2026“, obwohl der 3.1. im Jahr 2027 liegt.

function teile(iso) {
  return { jahr: +iso.slice(0, 4), monat: +iso.slice(5, 7), tag: +iso.slice(8, 10) }
}

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** ISO-Kalenderwoche (ISO 8601) und ihr Wochenjahr zu einem Datum 'YYYY-MM-DD'.
 *  Der Donnerstag der Woche bestimmt das Jahr: Der 1.1.2027 (Freitag) liegt
 *  in KW 53 des Jahres 2026, der 31.12.2024 (Dienstag) in KW 1 des Jahres 2025. */
export function isoWoche(iso) {
  const { jahr, monat, tag } = teile(iso)
  const d = new Date(Date.UTC(jahr, monat - 1, tag))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3)   // Donnerstag dieser Woche
  const wochenjahr = d.getUTCFullYear()
  const vierter = new Date(Date.UTC(wochenjahr, 0, 4))           // der 4.1. liegt immer in KW 1
  const kw = 1 + Math.round(((d - vierter) / 864e5 - 3 + ((vierter.getUTCDay() + 6) % 7)) / 7)
  return { jahr: wochenjahr, kw }
}

/** Zeitraum einer Woche in Ziffern: „4.1. – 10.1.2027“. Liegen Anfang und Ende
 *  in verschiedenen Jahren, trägt jedes Datum sein eigenes Jahr:
 *  „28.12.2026 – 3.1.2027“. */
export function wochenBereich(vonIso, bisIso) {
  const a = teile(vonIso), b = teile(bisIso)
  const von = `${a.tag}.${a.monat}.${a.jahr === b.jahr ? '' : a.jahr}`
  return `${von} – ${b.tag}.${b.monat}.${b.jahr}`
}

/** Kopfzeile des Wochenplans: „KW 53 · 28.12.2026 – 3.1.2027“.
 *  @param {string[]} tage sieben Tage Montag bis Sonntag als 'YYYY-MM-DD' */
export function wochenKopf(tage) {
  return `KW ${isoWoche(tage[0]).kw} · ${wochenBereich(tage[0], tage[tage.length - 1])}`
}

/** Zeitraum mit ausgeschriebenem Monat für den Kalender:
 *  „4. – 10. Januar 2027“, „25. Januar – 31. Januar 2027“ wird zu
 *  „25. – 31. Januar 2027“, über den Monat „29. März – 4. April 2027“,
 *  über das Jahr „28. Dezember 2026 – 3. Januar 2027“. */
export function wochenBereichLang(vonIso, bisIso) {
  const a = teile(vonIso), b = teile(bisIso)
  const ende = `${b.tag}. ${MONATE[b.monat - 1]} ${b.jahr}`
  if (a.jahr !== b.jahr) return `${a.tag}. ${MONATE[a.monat - 1]} ${a.jahr} – ${ende}`
  if (a.monat !== b.monat) return `${a.tag}. ${MONATE[a.monat - 1]} – ${ende}`
  return `${a.tag}. – ${ende}`
}
