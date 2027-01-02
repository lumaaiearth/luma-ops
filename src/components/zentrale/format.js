// Deutsche Zahlen, Einheiten und Zeitangaben für die Zentrale.
// Reine Funktionen, geprüft mit scripts/test-zentrale.mjs.

const zahl = (v, stellen = 1, fest = false) => Number(v).toLocaleString('de-DE', {
  minimumFractionDigits: fest ? stellen : 0, maximumFractionDigits: stellen,
})

/** „4,5 h“, „8 h“ */
export const stunden = (v) => (Number.isFinite(Number(v)) ? `${zahl(v, 2)} h` : '–')
/** „12,3 °C“, „−1,0 °C“ (echtes Minuszeichen) */
export const grad = (v) => (v == null || !Number.isFinite(Number(v)) ? '–' : `${zahl(v, 1, true).replace('-', '−')} °C`)
/** Nur die Zahl mit Gradzeichen, für Achsen: „−5°“ */
export const gradKurz = (v) => `${zahl(v, 0).replace('-', '−')}°`
/** „3,2 mm“ */
export const mm = (v) => (v == null || !Number.isFinite(Number(v)) ? '–' : `${zahl(v, 1)} mm`)
/** Messwert mit Einheit: „18,4 %“, „12,3 °C“ */
export function messwert(v, einheit = '') {
  if (v == null || v === '' || !Number.isFinite(Number(v))) return '–'
  const n = Number(v)
  const text = zahl(n, Math.abs(n) >= 100 ? 0 : 1).replace('-', '−')
  return einheit ? `${text} ${einheit.trim()}` : text
}
export const ganz = (v) => zahl(v, 0)

const TAG = 86400000
const mitternacht = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/**
 * Wann etwas war, in Worten. `genau: false` heißt, es ist nur der Tag bekannt
 * (z. B. ein Einsatzdatum): dann steht nie eine Uhrzeit oder „vor 3 Stunden“ da.
 */
export function wann(ts, jetzt = new Date(), genau = true) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const tage = Math.round((mitternacht(jetzt) - mitternacht(d)) / TAG)
  const uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  if (tage === 0) {
    if (!genau) return 'heute'
    const min = Math.floor((jetzt - d) / 60000)
    if (min < 1) return 'gerade eben'
    if (min < 60) return `vor ${min} Min.`
    return `heute, ${uhr} Uhr`
  }
  if (tage === 1) return genau ? `gestern, ${uhr} Uhr` : 'gestern'
  if (tage > 1 && tage < 7) return `vor ${tage} Tagen`
  const mitJahr = d.getFullYear() !== jetzt.getFullYear()
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', ...(mitJahr && { year: 'numeric' }) })
}

/** Dasselbe knapp, für Listen: „vor 12 Min.“, „14:05 Uhr“, „gestern“, „vor 3 Tagen“, „10.8.2026“ */
export function wannKurz(ts, jetzt = new Date(), genau = true) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const tage = Math.round((mitternacht(jetzt) - mitternacht(d)) / TAG)
  if (tage === 0) {
    if (!genau) return 'heute'
    const min = Math.floor((jetzt - d) / 60000)
    if (min < 1) return 'gerade eben'
    if (min < 60) return `vor ${min} Min.`
    return `${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`
  }
  if (tage === 1) return 'gestern'
  if (tage > 1 && tage < 7) return `vor ${tage} Tagen`
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', ...(d.getFullYear() !== jetzt.getFullYear() && { year: 'numeric' }) })
}

/** „Mo 28.“ für die Zeitachse */
export function tagKurz(iso) {
  const d = new Date(iso + 'T00:00:00')
  return `${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')} ${d.getDate()}.`
}
/** „Montag, 28. Dezember“ für den Tooltip */
export function tagLang(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** „1 Einsatz“, „2 Einsätze“ */
export const anzahl = (n, eins, viele) => `${ganz(n)} ${n === 1 ? eins : viele}`

/** Namen aufzählen: „Jona“, „Jona und Anselm“, „Jona, Anselm und 2 weitere“ */
export function namen(liste) {
  const n = [...new Set((liste || []).filter(Boolean))]
  if (n.length <= 1) return n[0] || ''
  if (n.length === 2) return `${n[0]} und ${n[1]}`
  return `${n[0]}, ${n[1]} und ${n.length - 2 === 1 ? '1 weitere Person' : `${n.length - 2} weitere`}`
}
