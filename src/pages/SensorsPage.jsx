import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useOps } from '../context/OpsContext.jsx'
import { A, SURFACE, SURFACE_2, BORDER, FG, MUTED, WARN, DANGER, SPACE, TEXT, tint } from '../lib/theme.js'
import { AlertTriangle, ChevronRight, Radio } from 'lucide-react'
import { SENSOR_TYPE_LABELS as TYPE_LABELS, sensorSymbol } from '../data/sensorTypes.js'
import { pruefeAlarm } from '../lib/sensorAlarm.js'
import { Seite, PageHeader, Button, EmptyState, ListeLaedt, SectionLabel } from '../components/ui.jsx'
import { useBreakpoint } from '../lib/useBreakpoint.js'

function GaugeBar({ value, low, high, color }) {
  const pct = Math.max(0, Math.min(100, (value / 100) * 100))
  return (
    <div style={{ height: 6, borderRadius: 3, background: SURFACE_2, position: 'relative', overflow: 'hidden', margin: '8px 0' }}>
      {/* Low threshold marker */}
      <div style={{ position: 'absolute', left: `${low}%`, top: 0, bottom: 0, width: 1, background: BORDER, zIndex: 1 }} />
      {/* High threshold marker */}
      <div style={{ position: 'absolute', left: `${high}%`, top: 0, bottom: 0, width: 1, background: BORDER, zIndex: 1 }} />
      <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.6s ease' }} />
    </div>
  )
}

export default function SensorsPage() {
  const { sensors: echteSensoren, projects, loading } = useOps()
  const bp = useBreakpoint()
  const isMobile = bp === 'xs' || bp === 'sm'
  const navigate = useNavigate()
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [simulating, setSimulating] = useState(false)
  const [simWerte, setSimWerte] = useState({})

  // Vorführ-Simulation: nur Anzeige in diesem Browser. Früher lief sie über
  // updateSensorValue — damit landeten Zufallswerte in sensors/sensor_readings
  // (und im Klima-Dashboard der Kunden), und Schwellen konnten echte
  // Telegram-Alarme und Aufgaben auslösen. Jetzt wird nichts gespeichert und
  // nichts verschickt.
  useEffect(() => {
    if (!simulating) return
    const interval = setInterval(() => {
      setSimWerte(prev => {
        const next = {}
        for (const s of echteSensoren) {
          const delta = (Math.random() - 0.48) * 3
          const basis = prev[s.id] ?? s.value ?? 45   // Sensor ohne Messung: plausibel starten
          next[s.id] = Math.max(0, Math.min(100, Math.round((basis + delta) * 10) / 10))
        }
        return next
      })
      setLastRefresh(new Date())
    }, 5000)
    return () => clearInterval(interval)
  }, [simulating, echteSensoren])

  // Stufe aus derselben reinen Alarmlogik wie im echten Pfad — nur angezeigt.
  const sensors = simulating
    ? echteSensoren.map(s => {
        const value = simWerte[s.id] ?? s.value
        if (value == null) return s
        const vorlage = projects.find(p => p.id === s.project_id)?.alarm_defaults || null
        return { ...s, value, status: pruefeAlarm({ sensor: s, value, vorlage }).stufe }
      })
    : echteSensoren

  const criticalCount = sensors.filter(s => s.status === 'critical').length
  const warningCount = sensors.filter(s => s.status === 'warning').length

  const grouped = projects.reduce((acc, p) => {
    const ps = sensors.filter(s => s.project_id === p.id)
    if (ps.length > 0) acc.push({ project: p, sensors: ps })
    return acc
  }, [])
  // Sensoren ohne (bekanntes) Projekt fielen früher ganz aus der Liste.
  const ohneProjekt = sensors.filter(s => !projects.some(p => p.id === s.project_id))
  if (ohneProjekt.length > 0) grouped.push({ project: { id: '_ohne', name: 'Ohne Projekt' }, sensors: ohneProjekt })

  // Ein Satz zum Stand statt dreier Kacheln.
  const auffaellig = criticalCount + warningCount
  const stand = sensors.length === 0 ? null
    : auffaellig === 0
      ? `${sensors.length === 1 ? 'Der eine Sensor ist' : `Alle ${sensors.length} Sensoren sind`} im Rahmen.`
      : `${sensors.length} ${sensors.length === 1 ? 'Sensor' : 'Sensoren'}, davon ${criticalCount > 0 ? `${criticalCount} kritisch` : ''}${criticalCount > 0 && warningCount > 0 ? ' und ' : ''}${warningCount > 0 ? `${warningCount} mit Warnung` : ''}.`

  return (
    <Seite isMobile={isMobile}>
      <PageHeader title="Sensoren" isMobile={isMobile}
        sub={stand && <span data-test="sensor-stand" style={{ color: criticalCount > 0 ? DANGER : warningCount > 0 ? WARN : MUTED }}>{stand}{simulating && ' Vorführung, es wird nichts gespeichert.'}</span>}
        actions={sensors.length > 0 ? <Button variant="ghost" onClick={() => navigate('/klima')}>Klima-Dashboard</Button> : null} />

      {loading && sensors.length === 0 && <ListeLaedt zeilen={3} />}

      {!loading && sensors.length === 0 && (
        <EmptyState icon={Radio} title="Noch keine Sensoren"
          hint="Hier stehen die Messwerte aller Sensoren, nach Projekt geordnet, und was davon auffällig ist. Ein Sensor entsteht, indem du ihn in BIOME™ auf der Karte an seinen Platz setzt."
          action={<Button onClick={() => navigate('/map')}>In BIOME™ setzen</Button>} />
      )}

      {grouped.map(({ project, sensors: ps }) => (
        <div key={project.id} style={{ marginBottom: SPACE[6] }}>
          <SectionLabel style={{ marginBottom: SPACE[3] }}>{project.name}</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
            {ps.map(s => {
              const statusColor = s.status === 'critical' ? DANGER : s.status === 'warning' ? WARN : A
              const ok = s.status === 'ok' || !s.status
              const Symbol = sensorSymbol(s.type)
              return (
                <div key={s.id} onClick={() => navigate(`/sensors/${s.id}`)} className="lu-card lu-clickable"
                  style={{ padding: '16px 18px', background: ok ? SURFACE : tint(statusColor, 8), border: `1px solid ${ok ? BORDER : tint(statusColor, 30)}`, borderRadius: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2], marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <Symbol size={16} color={MUTED} style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: TEXT.base, fontWeight: 500, color: FG, display: 'flex', alignItems: 'center', gap: 3 }}>{s.name} <ChevronRight size={12} color={MUTED} /></div>
                        <div style={{ fontSize: TEXT.xs, color: MUTED }}>{TYPE_LABELS[s.type] || s.type}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className="lu-num" style={{ fontSize: 24, fontWeight: 500, color: s.value == null ? MUTED : ok ? FG : statusColor, lineHeight: 1 }}>
                        {s.value == null ? <span style={{ fontSize: 12, fontFamily: 'var(--lu-font-sans)', fontWeight: 400 }}>noch keine Messung</span> : <>{s.value}<span style={{ fontSize: 12, color: MUTED }}>{s.unit}</span></>}
                      </div>
                    </div>
                  </div>
                  <GaugeBar value={s.value ?? 0} low={s.threshold_low} high={s.threshold_high} color={s.value == null ? BORDER : statusColor} />
                  <div className="lu-num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: TEXT['2xs'], color: MUTED }}>
                    <span>ab {s.threshold_low}{s.unit}</span>
                    <span>bis {s.threshold_high}{s.unit}</span>
                  </div>
                  {!ok && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, padding: '6px 10px', background: tint(statusColor, 10), borderRadius: 4 }}>
                      <AlertTriangle size={12} color={statusColor} />
                      <span style={{ fontSize: TEXT.xs, color: statusColor, fontWeight: 500 }}>
                        {s.status === 'critical' ? 'Gießen nötig' : 'Feuchte prüfen'}
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {sensors.length > 0 && (
        <div style={{ marginTop: SPACE[4], display: 'flex', alignItems: 'center', gap: SPACE[3], flexWrap: 'wrap', fontSize: TEXT.sm, color: MUTED, lineHeight: 1.6 }}>
          <span style={{ flex: '1 1 320px' }}>
            Noch sendet kein Sensor von selbst. Zum Vorführen kannst du Werte laufen lassen: nur in diesem Browser, ohne Speichern und ohne Alarme.
            {simulating && <> Zuletzt {lastRefresh.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.</>}
          </span>
          <Button variant="ghost" size="sm" onClick={() => { setSimWerte({}); setSimulating(x => !x) }}>
            {simulating ? 'Vorführung beenden' : 'Vorführung starten'}
          </Button>
        </div>
      )}
    </Seite>
  )
}
