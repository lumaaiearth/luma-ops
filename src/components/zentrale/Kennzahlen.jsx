// Wenige große Zahlen: Linie oben, Zahl, darunter die Erklärung.
// Eine Zahl erscheint nur, wenn es dazu Daten gibt – keine Null als Platzhalter.
// Das Raster hat immer vier Plätze: eine einzelne Zahl zieht sich nicht über die ganze Breite.
import { A, FG, MUTED, TEXT, SPACE } from '../../lib/theme.js'
import { ganz, stunden, anzahl } from './format.js'

/**
 * @param {object} p
 * @param {ReturnType<import('./kennzahlen.js').kennzahlen>} p.werte
 * @param {boolean} p.eigeneStunden  true: die Stunden sind nur die eigenen
 */
export default function Kennzahlen({ werte, eigeneStunden = false, isMobile = false, onOeffnen }) {
  const { einsaetze, stunden: zeit, baeume, sensoren } = werte
  const zahlen = [
    einsaetze && {
      id: 'einsaetze', zahl: ganz(einsaetze.offen), wort: einsaetze.offen === 1 ? 'Einsatz offen' : 'Einsätze offen',
      sub: `diese Woche, ${einsaetze.erledigt} von ${einsaetze.gesamt} erledigt`, ziel: '/jobs',
    },
    zeit && {
      id: 'stunden', zahl: stunden(zeit.summe), wort: eigeneStunden ? 'deine Stunden' : 'Stunden gebucht',
      sub: eigeneStunden
        ? `diese Woche, ${stunden(zeit.bestaetigt)} auf Einsätze bestätigt`
        : `diese Woche von ${anzahl(zeit.personen, 'Person', 'Personen')}, ${stunden(zeit.bestaetigt)} auf Einsätze bestätigt`,
      ziel: '/time',
    },
    baeume && {
      id: 'baeume', zahl: ganz(baeume.anzahl), wort: baeume.anzahl === 1 ? 'Baum im Bestand' : 'Bäume im Bestand',
      sub: `im Baumkataster, ${anzahl(baeume.standorte, 'Standort', 'Standorte')}`, ziel: '/biome/baeume',
    },
    sensoren && {
      id: 'sensoren', zahl: `${ganz(sensoren.online)}/${ganz(sensoren.gesamt)}`, wort: sensoren.gesamt === 1 ? 'Sensor liefert' : 'Sensoren liefern',
      sub: 'Werte aus den letzten drei Tagen', ziel: '/sensors',
    },
  ].filter(Boolean)
  if (!zahlen.length) return null

  return (
    <div data-test="zentrale-kennzahlen" style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', columnGap: SPACE[5], rowGap: SPACE[4] }}>
      {zahlen.map(k => (
        <button key={k.id} type="button" data-test={`kennzahl-${k.id}`} onClick={() => onOeffnen?.(k.ziel)} className="lu-tap"
          style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'block', alignSelf: 'start', borderTop: `2px solid ${A}`, paddingTop: SPACE[2], minWidth: 0 }}>
          <div style={{ fontSize: isMobile ? 32 : 44, fontWeight: 500, color: FG, letterSpacing: '-0.04em', lineHeight: 1.05, whiteSpace: 'nowrap' }}>{k.zahl}</div>
          <div style={{ fontSize: TEXT.base, fontWeight: 600, color: FG, marginTop: SPACE[1] }}>{k.wort}</div>
          <div style={{ fontSize: TEXT.xs, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>{k.sub}</div>
        </button>
      ))}
    </div>
  )
}
