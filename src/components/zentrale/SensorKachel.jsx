// Sensoren: je Sensor der aktuelle Wert, der Verlauf als Kurve und – nur wenn
// ein Grenzwert hinterlegt ist – der Zustand in Worten. Auffällige stehen oben.
import { createElement } from 'react'
import { AreaChart, Area, YAxis, XAxis, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts'
import { CheckCircle2, Droplet, AlertTriangle, ChevronRight, WifiOff } from 'lucide-react'
import { BORDER, FG, MUTED, OK, WARN, DANGER, TEXT, SPACE } from '../../lib/theme.js'
import { Badge, PanelLink } from '../ui.jsx'
import { SENSOR_TYPE_LABELS, sensorSymbol } from '../../data/sensorTypes.js'
import { seriesSpan } from '../../lib/sensorSeries.js'
import Kachel, { Leersatz, TooltipRahmen } from './Kachel.jsx'
import { sensorZustand } from './kennzahlen.js'
import { sensorFarbe } from './farben.js'
import { messwert, anzahl } from './format.js'

const RANG = { critical: 0, warning: 1, ok: 2 }
const stufeVon = (s) => sensorZustand(s)?.stufe ?? (RANG[s.status] != null ? s.status : 'ok')

function KurvenTooltip({ active, payload, einheit, farbe }) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  const zeit = new Date(p.ts).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
  return <TooltipRahmen titel={`${zeit} Uhr`} zeilen={[{ name: 'Messwert', wert: messwert(p.value, einheit), farbe }]} />
}

function Sensor({ sensor, reihe, projekt, isLight, onOeffnen, jetzt, kurve = true }) {
  const zustand = sensorZustand(sensor)
  const spanne = seriesSpan(reihe, jetzt.getTime())
  const letzte = sensor.last_updated ? new Date(sensor.last_updated).getTime() : spanne?.to
  const alterTage = letzte ? Math.floor((jetzt.getTime() - letzte) / 86400000) : null
  const still = alterTage != null && alterTage >= 3
  const farbe = still ? 'var(--luma-faint)' : sensorFarbe(sensor.type, isLight)
  const stufenFarbe = zustand ? { ok: OK, warning: WARN, critical: DANGER }[zustand.stufe] : null
  const stufenZeichen = zustand?.stufe === 'ok' ? CheckCircle2 : zustand?.text === 'Braucht Wasser' ? Droplet : AlertTriangle
  const werte = (reihe || []).map(p => p.value)
  const grenze = zustand?.grenze ?? (sensor.threshold_low != null ? Number(sensor.threshold_low) : null)
  const min = Math.min(...werte, ...(grenze != null ? [grenze] : [])), max = Math.max(...werte, ...(grenze != null ? [grenze] : []))
  const luft = (max - min || 1) * 0.12
  const auffaellig = zustand && zustand.stufe !== 'ok'

  return (
    <button type="button" data-test="sensor-zeile" data-stufe={zustand?.stufe || 'ohne'} onClick={() => onOeffnen?.(`/sensors/${sensor.id}`)}
      style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'block', width: '100%', padding: `${SPACE[3]} 0`, borderTop: `1px solid ${BORDER}` }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: SPACE[3] }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: TEXT.base, fontWeight: 600, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sensor.name}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[1], fontSize: TEXT.xs, color: MUTED, marginTop: 1 }}>
            {createElement(sensorSymbol(sensor.type), { size: 11, style: { flexShrink: 0 } })}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {[SENSOR_TYPE_LABELS[sensor.type] || sensor.type, projekt?.name].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
        <div style={{ fontSize: TEXT.xl, fontWeight: 500, letterSpacing: '-0.02em', color: still ? MUTED : FG, lineHeight: 1.1, whiteSpace: 'nowrap', flexShrink: 0 }}>{messwert(sensor.value, sensor.unit)}</div>
      </div>

      {kurve && werte.length > 1 && (
        <div aria-hidden="true" style={{ marginTop: SPACE[2] }}>
          <ResponsiveContainer width="100%" height={52}>
            <AreaChart data={reihe} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
              <XAxis dataKey="ts" type="number" domain={['dataMin', 'dataMax']} hide />
              <YAxis domain={[min - luft, max + luft]} hide />
              {grenze != null && <ReferenceLine y={grenze} stroke={auffaellig ? stufenFarbe : 'var(--luma-border-strong)'} strokeDasharray="3 3" strokeWidth={1} />}
              <Area dataKey="value" type="monotone" stroke={farbe} strokeWidth={2} fill={farbe} fillOpacity={0.12} dot={false} isAnimationActive={false}
                activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--luma-surface)' }} />
              <Tooltip cursor={{ stroke: 'var(--luma-border-strong)', strokeWidth: 1 }} content={<KurvenTooltip einheit={sensor.unit} farbe={farbe} />} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2], marginTop: SPACE[2], flexWrap: 'wrap' }}>
        {still
          ? <Badge color={MUTED} icon={WifiOff}>{`Seit ${anzahl(alterTage, 'Tag', 'Tagen')} kein neuer Wert`}</Badge>
          : zustand ? <Badge color={stufenFarbe} icon={stufenZeichen}>{zustand.text}</Badge> : <span />}
        <span style={{ fontSize: TEXT.xs, color: MUTED, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          {[grenze != null && auffaellig ? `Grenzwert ${messwert(grenze, sensor.unit)}` : null, kurve && spanne ? spanne.label : null].filter(Boolean).join(' · ')}
        </span>
      </div>
    </button>
  )
}

/**
 * @param {object} p
 * @param {object[]} p.sensoren
 * @param {Record<string, Array<{ts:number,value:number}>>} p.reihen
 * @param {object[]} [p.projekte]
 * @param {number} [p.max]   so viele Sensoren bekommen eine Kurve
 */
export default function SensorKachel({ sensoren, reihen, projekte = [], isLight, onOeffnen, max = 3, jetzt = new Date() }) {
  if (!sensoren?.length) {
    return (
      <Kachel titel="Sensoren" data-test="zentrale-sensoren">
        <Leersatz data-test="sensoren-leer">Es ist noch kein Sensor eingerichtet. Sobald einer misst, stehen hier Bodenfeuchte und Temperatur als Kurve.</Leersatz>
      </Kachel>
    )
  }
  // Ein Sensor, der seit Tagen schweigt, ist auch eine Nachricht: er steht gleich nach den Warnungen.
  const schweigt = (s) => !!s.last_updated && (jetzt.getTime() - new Date(s.last_updated).getTime()) / 86400000 >= 3
  const rang = (s) => (stufeVon(s) !== 'ok' ? RANG[stufeVon(s)] : schweigt(s) ? 1.5 : 2)
  const sortiert = [...sensoren].sort((a, b) =>
    rang(a) - rang(b) || String(b.last_updated || '').localeCompare(String(a.last_updated || '')))
  // Auffällige stehen immer da, auch über die Höchstzahl hinaus.
  const auffaellige = sortiert.filter(s => rang(s) < 2).length
  const zeigen = sortiert.slice(0, Math.max(max, auffaellige))
  const rest = sortiert.length - zeigen.length

  return (
    <Kachel titel="Sensoren" data-test="zentrale-sensoren" innen={{ paddingTop: SPACE[3], paddingBottom: SPACE[2] }}
      aktion={<PanelLink icon={ChevronRight} onClick={() => onOeffnen?.('/sensors')}>Alle Sensoren</PanelLink>}>
      {zeigen.map((s, i) => (
        <Sensor key={s.id} sensor={s} reihe={reihen?.[s.id] || []} projekt={projekte.find(p => p.id === s.project_id)}
          isLight={isLight} onOeffnen={onOeffnen} jetzt={jetzt} kurve={i < max} />
      ))}
      {rest > 0 && (
        <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: SPACE[2], fontSize: TEXT.xs, color: MUTED }}>
          und {anzahl(rest, 'weiterer Sensor', 'weitere Sensoren')}
        </div>
      )}
    </Kachel>
  )
}
