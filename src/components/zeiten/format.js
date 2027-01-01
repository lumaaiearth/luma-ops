// Deutsche Schreibweise für Zahlen, Stunden und Mehrzahl auf der Zeiten-Seite.
// Reine Funktionen ohne React, geprüft mit scripts/test-zeiten.mjs.

/** 4.5 → „4,5“; höchstens `stellen` Nachkommastellen, ohne überflüssige Nullen. */
export function zahl(n, stellen = 2) {
  const x = Number(n)
  if (!Number.isFinite(x)) return ''
  return x.toLocaleString('de-DE', { maximumFractionDigits: stellen })
}

/** 4.5 → „4,5 h“ (geschütztes Leerzeichen, damit die Einheit nicht umbricht). */
export function stunden(n, stellen = 2) {
  const z = zahl(n, stellen)
  return z === '' ? '' : `${z}\u00a0h`
}

/** 1250.5 → „1.250,50 €“ */
export function euro(n, stellen = 2) {
  const x = Number(n)
  if (!Number.isFinite(x)) return ''
  return x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }) + '\u00a0€'
}

/**
 * Eingabe einer Zahl mit Komma oder Punkt: „4,5“, „4.5“, „ 4,50 h“ → 4.5.
 * Gibt null zurück, wenn der Text keine Zahl ist.
 */
export function parseZahl(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null
  const t = String(text ?? '').trim().replace(/\s*(h|std\.?|stunden|€)$/i, '').replace(/\s/g, '')
  if (!/^\d+([.,]\d+)?$|^[.,]\d+$/.test(t)) return null
  const x = Number(t.replace(',', '.'))
  return Number.isFinite(x) ? x : null
}

/** Stunden eines Eintrags: größer als 0, höchstens 24; sonst null. */
export function parseStunden(text) {
  const x = parseZahl(text)
  if (x == null || x <= 0 || x > 24) return null
  return Math.round(x * 100) / 100
}

/** Einen Schritt (z. B. 0,25 h) weiter oder zurück, auf das Raster gerundet, zwischen 0 und 24. */
export function schritt(wert, richtung, weite = 0.25) {
  const x = Number(wert) || 0
  const raster = richtung > 0 ? Math.floor(x / weite + 1e-9) + 1 : Math.ceil(x / weite - 1e-9) - 1
  return Math.min(24, Math.max(0, Math.round(raster * weite * 100) / 100))
}

/** mehrzahl(1, 'Eintrag', 'Einträge') → „1 Eintrag“ */
export function mehrzahl(n, eins, viele) {
  return `${zahl(n)} ${Number(n) === 1 ? eins : viele}`
}

/** „Heute“, „Gestern“ oder „Mo., 28.12.2026“ */
export function tagName(iso, heute) {
  if (!iso) return ''
  if (iso === heute) return 'Heute'
  const d = new Date(iso + 'T00:00:00')
  const h = new Date(heute + 'T00:00:00')
  if (Math.round((h - d) / 86400000) === 1) return 'Gestern'
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}
