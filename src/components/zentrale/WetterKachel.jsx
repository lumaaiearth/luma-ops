// Wetter am Standort: Temperatur als Kurve, Niederschlag als Balken – sieben
// Tage zurück, heute, sechs Tage voraus. Zwei Diagramme mit gemeinsamer
// Zeitachse statt zweier Maßstäbe in einem Bild.
import { useEffect, useRef, useState } from 'react'
import { ComposedChart, Area, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, Cell } from 'recharts'
import { AlertTriangle } from 'lucide-react'
import { BORDER, FG, MUTED, FAINT, WARN, TEXT, SPACE } from '../../lib/theme.js'
import { Badge } from '../ui.jsx'
import WeatherIcon from '../WeatherIcon.jsx'
import Kachel, { Leersatz, TooltipRahmen, NUR_VORLESEN } from './Kachel.jsx'
import { temperaturFarbe } from './farben.js'
import { grad, gradKurz, mm, tagKurz, tagLang, anzahl } from './format.js'

const ACHSE = { fill: 'var(--luma-muted)', fontSize: 11, fontFamily: 'Geist, sans-serif' }
const Y_BREITE = 34
const T_MIN = 168, T_OBEN = 14, T_UNTEN = 6
const N_HOEHE = 104

/** Höhe des Rahmens in Pixeln: die Temperaturkurve füllt, was die Kachel übrig lässt. */
function useHoehe(min) {
  const ref = useRef(null)
  const [hoehe, setHoehe] = useState(min)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setHoehe(Math.max(min, Math.floor(e.contentRect.height))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [min])
  return [ref, hoehe]
}

function Zahl({ wert, wort }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: TEXT.xl, fontWeight: 500, letterSpacing: '-0.02em', color: FG, whiteSpace: 'nowrap', lineHeight: 1.2 }}>{wert}</div>
      <div style={{ fontSize: TEXT.xs, color: MUTED, lineHeight: 1.35 }}>{wort}</div>
    </div>
  )
}

function TempTooltip({ active, payload, heute, farbeFuer }) {
  const t = payload?.[0]?.payload
  if (!active || !t) return null
  return <TooltipRahmen titel={`${tagLang(t.date)}${t.date > heute ? ' · Vorhersage' : ''}`} zeilen={[
    { name: 'Höchstwert', wert: grad(t.tempMax), farbe: farbeFuer(t.tempMax) },
    { name: 'Tiefstwert', wert: grad(t.tempMin), farbe: farbeFuer(t.tempMin) },
  ]} />
}
function RegenTooltip({ active, payload, heute, farbe }) {
  const t = payload?.[0]?.payload
  if (!active || !t) return null
  return <TooltipRahmen titel={`${tagLang(t.date)}${t.date > heute ? ' · Vorhersage' : ''}`} zeilen={[
    { name: 'Niederschlag', wert: mm(t.precip), farbe },
    t.date >= heute && t.precipProb != null ? { name: 'Regenwahrscheinlichkeit', wert: `${t.precipProb} %`, farbe: 'transparent' } : null,
  ]} />
}

/**
 * @param {object} p
 * @param {Array<{date:string,tempMax:number,tempMin:number,precip:number,precipProb?:number|null,wmoCode?:number,label?:string}>} p.tage
 * @param {string} p.heute   ISO-Tag
 * @param {string} p.ort
 * @param {object|null} [p.heuteDetail]  Tageswerte mit humidity, uvMax, label (optional)
 * @param {object[]} [p.warntage]        kommende Tage mit warnings[]
 */
export default function WetterKachel({ tage, heute, ort, heuteDetail, warntage = [], laedt = false, farben, isLight, isMobile, style }) {
  const [kurveRef, T_HOEHE] = useHoehe(T_MIN)
  if (!tage?.length) {
    return (
      <Kachel titel="Wetter" zusatz={ort} data-test="zentrale-wetter" style={{ alignSelf: 'start', width: '100%' }}>
        <Leersatz data-test="wetter-leer">{laedt ? 'Das Wetter wird geladen.' : 'Das Wetter ist gerade nicht erreichbar. Sobald die Verbindung steht, erscheinen hier Temperatur und Niederschlag.'}</Leersatz>
      </Kachel>
    )
  }

  const heuteTag = tage.find(t => t.date === heute) || null
  const zurueck = tage.filter(t => t.date < heute)
  const voraus = tage.filter(t => t.date > heute)
  const summe = (liste) => liste.reduce((s, t) => s + (Number(t.precip) || 0), 0)
  const frost = tage.filter(t => t.date >= heute && t.tempMin < 0).length

  // Feste Temperaturskala in 5-Grad-Schritten; die Farbe hängt am Wert, nicht an der Kurve.
  const alle = tage.flatMap(t => [t.tempMax, t.tempMin])
  const lo = Math.floor((Math.min(...alle) - 1) / 5) * 5
  const hi = Math.max(lo + 10, Math.ceil((Math.max(...alle) + 1) / 5) * 5)
  const ticks = []
  for (let v = lo; v <= hi; v += 5) ticks.push(v)
  const farbeFuer = (v) => temperaturFarbe(v, isLight)
  const stopps = []
  for (let v = hi; v >= lo; v -= 2.5) stopps.push({ off: (hi - v) / (hi - lo), farbe: farbeFuer(v - 0.01) })

  const daten = tage.map(t => ({
    ...t,
    spanne: [t.tempMin, t.tempMax],
    maxIst: t.date <= heute ? t.tempMax : null, maxVor: t.date >= heute ? t.tempMax : null,
    minIst: t.date <= heute ? t.tempMin : null, minVor: t.date >= heute ? t.tempMin : null,
  }))
  const regenSpitze = Math.max(...tage.map(t => t.precip || 0))
  const regenMax = regenSpitze <= 4 ? 4 : regenSpitze <= 10 ? 10 : Math.ceil(regenSpitze / 20) * 20
  const linie = { type: 'monotone', strokeWidth: 2, dot: false, isAnimationActive: false, connectNulls: false }
  const punkt = { r: 4, strokeWidth: 2, stroke: 'var(--luma-surface)' }
  const heuteWort = heuteDetail?.label || heuteTag?.label

  return (
    <Kachel titel="Wetter" zusatz={ort} data-test="zentrale-wetter" style={style}
      aktion={warntage.length > 0 && <Badge color={WARN} icon={AlertTriangle}>{warntage[0].warnings?.[0] || anzahl(warntage.length, 'Warntag', 'Warntage')}</Badge>}>
      {/* Kopf: heute groß, daneben die Summen, die fürs Gießen zählen */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: SPACE[6], rowGap: SPACE[3], marginBottom: SPACE[4] }}>
        {heuteTag && (
          <div data-test="wetter-heute" style={{ display: 'flex', alignItems: 'center', gap: SPACE[3] }}>
            <WeatherIcon code={heuteTag.wmoCode} size={30} color={MUTED} />
            <div>
              <div style={{ fontSize: isMobile ? 32 : 40, fontWeight: 500, letterSpacing: '-0.04em', lineHeight: 1, color: FG, whiteSpace: 'nowrap' }}>{grad(heuteTag.tempMax)}</div>
              <div style={{ fontSize: TEXT.xs, color: MUTED, marginTop: SPACE[1] }}>
                {['Heute', heuteWort, `nachts ${grad(heuteTag.tempMin)}`].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: SPACE[5], rowGap: SPACE[2] }}>
          {zurueck.length > 0 && <Zahl wert={mm(summe(zurueck))} wort={`Regen in den letzten ${zurueck.length} Tagen`} />}
          {voraus.length > 0 && <Zahl wert={mm(summe(voraus))} wort={`erwartet in ${voraus.length} Tagen`} />}
          {frost > 0 && <Zahl wert={anzahl(frost, 'Frosttag', 'Frosttage')} wort="ab heute erwartet" />}
          {heuteDetail?.humidity != null && <Zahl wert={`${heuteDetail.humidity} %`} wort="Luftfeuchte heute" />}
          {heuteDetail?.uvMax != null && <Zahl wert={String(heuteDetail.uvMax).replace('.', ',')} wort="UV-Index heute" />}
        </div>
      </div>

      <div data-test="wetter-temperatur" aria-hidden="true" style={{ flex: '1 1 auto', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: SPACE[3], fontSize: TEXT.xs, color: MUTED, marginBottom: 2 }}>
          <span><b style={{ color: FG, fontWeight: 600 }}>Temperatur</b> · Höchst- und Tiefstwert je Tag, °C</span>
          {voraus.length > 0 && <span style={{ color: FAINT, whiteSpace: 'nowrap' }}>gestrichelt: Vorhersage</span>}
        </div>
        <div ref={kurveRef} style={{ flex: `1 1 ${T_MIN}px`, minHeight: T_MIN, maxHeight: 300, position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0 }}>
            <ResponsiveContainer width="100%" height={T_HOEHE}>
              <ComposedChart data={daten} syncId="zentrale-wetter" margin={{ top: T_OBEN, right: 6, bottom: T_UNTEN, left: 0 }}>
                <defs>
                  <linearGradient id="zentrale-temp" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={T_OBEN} y2={T_HOEHE - T_UNTEN}>
                    {stopps.map(s => <stop key={s.off} offset={s.off} stopColor={s.farbe} />)}
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={BORDER} vertical={false} />
                <XAxis dataKey="date" scale="band" hide />
                <YAxis width={Y_BREITE} domain={[lo, hi]} ticks={ticks} tick={ACHSE} axisLine={false} tickLine={false} tickFormatter={gradKurz} />
                {lo < 0 && <ReferenceLine y={0} stroke={farbeFuer(-1)} strokeWidth={1} strokeDasharray="2 3" />}
                <ReferenceLine x={heute} stroke="var(--luma-border-strong)" strokeWidth={1}
                  label={{ value: 'Heute', position: 'top', fill: 'var(--luma-fg)', fontSize: 11, fontWeight: 600, fontFamily: 'Geist, sans-serif' }} />
                <Area dataKey="spanne" type="monotone" stroke="none" fill="url(#zentrale-temp)" fillOpacity={0.16} isAnimationActive={false} activeDot={false} />
                <Line dataKey="maxIst" stroke="url(#zentrale-temp)" {...linie} activeDot={punkt} />
                <Line dataKey="maxVor" stroke="url(#zentrale-temp)" strokeDasharray="5 4" {...linie} activeDot={punkt} />
                <Line dataKey="minIst" stroke="url(#zentrale-temp)" {...linie} strokeWidth={1.5} activeDot={punkt} />
                <Line dataKey="minVor" stroke="url(#zentrale-temp)" strokeDasharray="5 4" {...linie} strokeWidth={1.5} activeDot={punkt} />
                <Tooltip cursor={{ stroke: 'var(--luma-border-strong)', strokeWidth: 1 }} content={<TempTooltip heute={heute} farbeFuer={farbeFuer} />} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div data-test="wetter-niederschlag" aria-hidden="true" style={{ marginTop: SPACE[3] }}>
        <div style={{ fontSize: TEXT.xs, color: MUTED, marginBottom: 2 }}>
          <b style={{ color: FG, fontWeight: 600 }}>Niederschlag</b> · Summe je Tag, mm
        </div>
        <ResponsiveContainer width="100%" height={N_HOEHE}>
          <ComposedChart data={daten} syncId="zentrale-wetter" margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={BORDER} vertical={false} />
            <XAxis dataKey="date" scale="band" tick={ACHSE} axisLine={{ stroke: BORDER }} tickLine={false} interval={isMobile ? 1 : 0} tickFormatter={tagKurz} height={22} />
            <YAxis width={Y_BREITE} domain={[0, regenMax]} ticks={[0, regenMax / 2, regenMax]} tick={ACHSE} axisLine={false} tickLine={false} tickFormatter={v => v.toLocaleString('de-DE')} />
            <ReferenceLine x={heute} stroke="var(--luma-border-strong)" strokeWidth={1} />
            <Bar dataKey="precip" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false}>
              {daten.map(t => <Cell key={t.date} fill={farben.wasser} fillOpacity={t.date > heute ? 0.45 : 1} />)}
            </Bar>
            <Tooltip cursor={{ fill: 'var(--luma-surface-2)' }} content={<RegenTooltip heute={heute} farbe={farben.wasser} />} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Dieselben Werte als Tabelle, für Vorlesehilfen */}
      <table style={NUR_VORLESEN}>
        <caption>Wetter {ort}: Temperatur und Niederschlag je Tag</caption>
        <thead><tr><th>Tag</th><th>Höchstwert</th><th>Tiefstwert</th><th>Niederschlag</th></tr></thead>
        <tbody>
          {tage.map(t => <tr key={t.date}><td>{tagLang(t.date)}{t.date > heute ? ' (Vorhersage)' : ''}</td><td>{grad(t.tempMax)}</td><td>{grad(t.tempMin)}</td><td>{mm(t.precip)}</td></tr>)}
        </tbody>
      </table>
    </Kachel>
  )
}
