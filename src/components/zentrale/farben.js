// Diagrammfarben der Zentrale: Stufen aus dem Farbsystem 1.1 der Corporate
// Identity (brand/Corporate-Identity/farben-1.0/farben.json). Je Thema eigene
// Stufen desselben Verlaufs, damit Linien auf Weiß und auf Tanne gleich gut
// stehen. Verläufe stehen nur in Diagrammen, nie in Text oder Flächen.
//
//   Sonne  → Wärme (Temperatur)
//   Frost  → Kälte (Temperatur unter null)
//   Wasser → Niederschlag, Bodenfeuchte
//   Laub   → Vegetation, Arbeit im Grünen (Stunden)

export const VERLAUF = {
  sonne:  ['#FBF0C4', '#FAE69B', '#F8DC73', '#F7D24A', '#F4C52F', '#F0B32D', '#EBA22C', '#E7902A', '#DC7D2A', '#CF682A', '#C2542A', '#B5402A'],
  frost:  ['#EEF3F6', '#DBE8F3', '#C8DCEF', '#B6D1EC', '#A0C2E8', '#86ACE1', '#6D95D9', '#537FD2', '#426BBD', '#3657A2', '#2B4386', '#1F2F6A'],
  wasser: ['#D3EDE4', '#BBE2D8', '#A4D7CC', '#8CCBC0', '#75BDB3', '#5EAAA6', '#489698', '#31838B', '#276F7C', '#245C6D', '#20485F', '#1C3550'],
  laub:   ['#E3DD7A', '#D0D16D', '#BDC460', '#AAB853', '#96AB4A', '#819C4A', '#6B8E4A', '#567F4A', '#466F45', '#395E3D', '#2C4E36', '#1F3D2E'],
}

/** Eine Linien- und eine Flächenfarbe je Messgröße, passend zum Thema. */
export function diagrammFarben(isLight) {
  return isLight
    ? { waerme: VERLAUF.sonne[9], kaelte: VERLAUF.frost[7], wasser: VERLAUF.wasser[7], laub: VERLAUF.laub[7] }
    : { waerme: VERLAUF.sonne[6], kaelte: VERLAUF.frost[4], wasser: VERLAUF.wasser[4], laub: VERLAUF.laub[3] }
}

/**
 * Farbe einer Temperatur auf fester Skala: Frost unter null, Sonne darüber.
 * Fest heißt: 5 °C sieht im Januar und im Juli gleich aus, die Kurve färbt
 * sich nicht nach ihrem eigenen Höchstwert.
 */
export function temperaturFarbe(grad, isLight) {
  const t = Number(grad)
  if (!Number.isFinite(t)) return 'var(--luma-muted)'
  if (t < 0) {
    const stufen = isLight ? [6, 7, 8, 9] : [5, 4, 3, 2]   // 0 … −15 °C
    return VERLAUF.frost[stufen[Math.min(3, Math.floor(-t / 5))]]
  }
  const stufen = isLight ? [5, 6, 7, 8, 9, 10, 11] : [3, 4, 5, 6, 7, 8, 9]   // 0 … 35 °C
  return VERLAUF.sonne[stufen[Math.min(6, Math.floor(t / 5))]]
}

/** Farbe für eine Sensorart. Unbekannte Arten bleiben neutral. */
export function sensorFarbe(typ, isLight) {
  const f = diagrammFarben(isLight)
  if (typ === 'soil_moisture' || typ === 'rainfall') return f.wasser
  if (typ === 'soil_temp' || typ === 'air_temp') return f.waerme
  return f.laub
}
