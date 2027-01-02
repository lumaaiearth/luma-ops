// Die Zentrale: was zuletzt passiert ist, Wetter, Sensoren, Team und wenige
// große Zahlen auf einen Blick. Setzt die Kacheln zusammen und füllt sie aus
// daten.js. Jede Kachel nimmt nur Eigenschaften entgegen und lässt sich auch
// einzeln verwenden (z. B. später im Kundenportal mit dessen Daten).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext.jsx'
import { SPACE } from '../../lib/theme.js'
import { WEATHER_CITY } from '../../lib/weather.js'
import { isoToday } from '../../lib/storage.js'
import { Skeleton } from '../ui.jsx'
import { useZentraleDaten } from './daten.js'
import { letzterOrt } from './ereignisse.js'
import { kennzahlen, stundenJePerson, stundenJeTag, heuteImEinsatz } from './kennzahlen.js'
import { diagrammFarben } from './farben.js'
import Kennzahlen from './Kennzahlen.jsx'
import { ZuletztKachel, VerlaufKachel, ortFakten } from './ZuletztPassiert.jsx'
import WetterKachel from './WetterKachel.jsx'
import SensorKachel from './SensorKachel.jsx'
import TeamKachel from './TeamKachel.jsx'

/** Breite des eigenen Rahmens: die Seitenleiste nimmt Platz, das Fenster allein sagt zu wenig. */
function useBreite() {
  const ref = useRef(null)
  const [breite, setBreite] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1200))
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setBreite(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, breite]
}

const raster = (vorlage) => ({ display: 'grid', gridTemplateColumns: vorlage, gap: SPACE[5], alignItems: 'stretch' })
const STAPEL = { display: 'flex', flexDirection: 'column', gap: SPACE[5], minWidth: 0 }

export default function Zentrale({ style }) {
  const d = useZentraleDaten()
  const navigate = useNavigate()
  const { isLight } = useTheme()
  const [ref, breite] = useBreite()
  const farben = useMemo(() => diagrammFarben(isLight), [isLight])
  const heute = isoToday()
  const schmal = breite < 680
  const breit = breite >= 1040

  const zuletzt = useMemo(() => letzterOrt(d.ereignisse), [d.ereignisse])
  const werte = useMemo(() => kennzahlen({ jobs: d.jobs, entries: d.zeiten, sensors: d.sensors, baeume: d.baeume }), [d.jobs, d.zeiten, d.sensors, d.baeume])

  const projektName = (id) => d.projects.find(p => p.id === id)?.name || ''
  const ortName = (ort) => {
    if (!ort) return ''
    return ort.art === 'standort' ? (d.standorte.find(s => s.id === ort.id)?.name || '') : projektName(ort.id)
  }

  // Der Ort der großen Kachel mit allem, was dort bekannt ist.
  const ort = useMemo(() => {
    const o = zuletzt?.ort
    if (!o) return null
    if (o.art === 'standort') {
      const s = d.standorte.find(x => x.id === o.id)
      if (!s) return null
      const baeume = (d.baeume || []).filter(b => b.standort_id === s.id)
      return {
        name: s.name, zeile: s.adresse || '', link: `/biome/baeume?standort=${s.id}`, linkText: 'Zum Baumbestand',
        flaechen: [
          ...(s.geometrie ? [{ feature_type: 'area', geometry: s.geometrie }] : []),
          ...baeume.filter(b => b.position).map(b => ({ feature_type: 'tree', geometry: b.position })),
        ],
        fakten: ortFakten({ baeume: baeume.length }),
      }
    }
    const p = d.projects.find(x => x.id === o.id)
    if (!p) return null
    const sensoren = d.sensors.filter(s => s.project_id === p.id)
    return {
      name: p.name, lat: p.lat, lng: p.lng, link: `/projects/${p.id}`, linkText: 'Zum Projekt',
      zeile: [d.clients.find(c => c.id === p.client_id)?.name, p.location].filter(Boolean).join(' · '),
      flaechen: d.mapFeatures.filter(f => f.project_id === p.id), sensoren,
      fakten: ortFakten({
        geplant: d.jobs.filter(j => j.project_id === p.id && j.date >= heute && j.status !== 'done' && j.status !== 'cancelled').length,
        offeneAufgaben: d.tasks.filter(t => t.project_id === p.id && t.status !== 'done' && t.status !== 'archive').length,
        sensoren: sensoren.length, auffaellig: sensoren.filter(s => s.status === 'warning' || s.status === 'critical').length,
      }),
    }
  }, [zuletzt, d.standorte, d.baeume, d.projects, d.clients, d.sensors, d.mapFeatures, d.jobs, d.tasks, heute])

  if (d.laedt) {
    return (
      <div ref={ref} data-test="zentrale-laedt" style={style}>
        <Skeleton height={300} style={{ marginBottom: SPACE[5] }} />
        <Skeleton height={260} />
      </div>
    )
  }

  // Das jüngste Foto vom selben Ort, falls es eines gibt.
  const bild = zuletzt ? [zuletzt.ereignis, ...zuletzt.weitere].find(e => e.art === 'foto' && e.bild)?.bild || null : null
  // Was groß steht, steht nicht noch einmal im Verlauf.
  const verlauf = zuletzt && ort ? d.ereignisse.filter(e => e !== zuletzt.ereignis) : d.ereignisse
  const oeffnen = (weg) => navigate(weg)

  const zuletztKachel = <ZuletztKachel ereignis={ort ? zuletzt.ereignis : null} ort={ort} bild={bild} nameVon={d.nameVon} farben={farben} isMobile={schmal} onOeffnen={oeffnen} />
  const verlaufKachel = <VerlaufKachel ereignisse={verlauf} ortName={ortName} nameVon={d.nameVon} onOeffnen={oeffnen} max={5} />
  const wetterKachel = (
    <WetterKachel tage={d.wetter} heute={heute} ort={WEATHER_CITY} heuteDetail={d.wetterHeute} warntage={d.warntage}
      laedt={d.wetterLaedt} farben={farben} isLight={isLight} isMobile={schmal} />
  )
  const sensorKachel = <SensorKachel sensoren={d.sensors} reihen={d.reihen} projekte={d.projects} isLight={isLight} onOeffnen={oeffnen} max={breit ? 2 : 3} />
  const teamKachel = (
    <TeamKachel alle={d.darfTeamStunden} jePerson={stundenJePerson(d.zeiten)} jeTag={stundenJeTag(d.zeiten)}
      heute={heuteImEinsatz(d.jobs, heute)} heuteIso={heute} personVon={d.personVon} projektName={projektName} farben={farben} />
  )
  const zweiSpalten = raster('minmax(0, 1.75fr) minmax(0, 1fr)')

  return (
    <div ref={ref} data-test="zentrale" style={{ display: 'grid', gap: SPACE[5], ...style }}>
      <Kennzahlen werte={werte} eigeneStunden={!d.darfTeamStunden} isMobile={schmal} onOeffnen={oeffnen} />
      {breit ? (
        <>
          {/* Breit: oben Ort und Verlauf, darunter Wetter neben Sensoren und Team.
              Die Temperaturkurve füllt die Höhe, die der schmale Stapel vorgibt. */}
          <div style={zweiSpalten}>{zuletztKachel}{verlaufKachel}</div>
          <div style={zweiSpalten}>{wetterKachel}<div style={STAPEL}>{sensorKachel}{teamKachel}</div></div>
        </>
      ) : (
        <>
          {zuletztKachel}
          {verlaufKachel}
          {wetterKachel}
          <div style={raster(schmal ? '1fr' : 'minmax(0, 1fr) minmax(0, 1fr)')}>{sensorKachel}{teamKachel}</div>
        </>
      )}
    </div>
  )
}
