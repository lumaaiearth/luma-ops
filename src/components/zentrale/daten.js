// Datenanschluss der Zentrale: holt aus den Kontexten, lädt das Wenige nach,
// das dort fehlt (Fotos, Wetterverlauf, Messreihen, Baumkataster), und gibt
// alles so weiter, wie die Kacheln es brauchen. Die Kacheln selbst bekommen nur
// Eigenschaften und kennen keine Datenbank – so lassen sie sich später auch im
// Kundenportal mit dessen Daten füllen.
//
// Rollen: Nur die Geschäftsführung (Admin) sieht die Stunden aller. Alle
// anderen bekommen ausschließlich ihre eigenen Zeiteinträge. Stundensätze und
// Kosten werden hier gar nicht erst gelesen.
import { useEffect, useMemo, useState } from 'react'
import { useOps } from '../../context/OpsContext.jsx'
import { useTime } from '../../context/TimeContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useWeather } from '../../context/WeatherContext.jsx'
import { sb } from '../../lib/supabase.js'
import { useSensorSeries } from '../../lib/sensorHistory.js'
import { findPerson } from '../../lib/people.js'
import { ladeDatenstand } from '../../biome/daten.js'
import { ladeWetterVerlauf } from './wetterVerlauf.js'
import { leiteEreignisseAb } from './ereignisse.js'

// Fixture-Modus (Playwright-Abnahme): Testdaten statt Netz. Vite ersetzt die
// Bedingung beim Produktionsbau durch false, der Zweig samt Import fällt aus
// dist/ heraus (gleiches Muster wie portalDaten.js).
const FIXTURE = !!import.meta.env.VITE_BIOME_FIXTURE

function useTestdaten() {
  const [daten, setDaten] = useState(null)
  useEffect(() => {
    if (!FIXTURE) return
    let weg = false
    import('../../../fixtures/dashboard.js').then(({ zentraleFixture }) => { if (!weg) setDaten(zentraleFixture(new Date())) })
    return () => { weg = true }
  }, [])
  return daten
}

/** Jüngste Fotos aus Einsätzen. Fehler heißt: keine Fotos zeigen, nichts melden. */
function useFotos(aktiv) {
  const [fotos, setFotos] = useState([])
  useEffect(() => {
    if (!aktiv) return
    let weg = false
    sb.from('job_photos').select('id, job_id, url, uploaded_by, created_at')
      .order('created_at', { ascending: false }).limit(40)
      .then(({ data }) => { if (!weg && data) setFotos(data) }, () => {})
    return () => { weg = true }
  }, [aktiv])
  return fotos
}

function useKataster() {
  // null = noch nicht geladen oder nicht erreichbar: dann gibt es keine Zahl, auch keine Null.
  const [stand, setStand] = useState(null)
  useEffect(() => {
    let weg = false
    ladeDatenstand().then(d => { if (!weg) setStand(d) }, () => {})
    return () => { weg = true }
  }, [])
  return stand
}

function useWetterVerlauf(aktiv) {
  const [tage, setTage] = useState(null)   // null = lädt
  useEffect(() => {
    if (!aktiv) return
    let weg = false
    ladeWetterVerlauf().then(t => { if (!weg) setTage(t) })
    return () => { weg = true }
  }, [aktiv])
  return tage
}

const isoHeute = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function useZentraleDaten() {
  const { jobs, tasks, projects, clients, sensors, mapFeatures, loading } = useOps()
  const { entries } = useTime()
  const { isAdmin, istIch, displayName, allProfiles, user } = useAuth()
  const vorhersage = useWeather()
  const test = useTestdaten()
  const kataster = useKataster()
  const fotosDb = useFotos(!FIXTURE && !!user?.id)
  const verlaufDb = useWetterVerlauf(!FIXTURE)

  const alleSensoren = useMemo(() => (FIXTURE ? (test?.sensors || []) : sensors), [test, sensors])
  const sensorIds = useMemo(() => alleSensoren.map(s => s.id), [alleSensoren])
  const geladen = useSensorSeries(sensorIds, { hours: 24 * 30, enabled: !FIXTURE })
  const reihen = FIXTURE ? (test?.reihen || {}) : geladen.series

  const alleZeiten = useMemo(() => (FIXTURE ? (test?.entries || []) : entries), [test, entries])
  // Fremde Stunden sieht nur die Geschäftsführung.
  const zeiten = useMemo(() => (isAdmin ? alleZeiten : alleZeiten.filter(e => istIch(e.user_id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alleZeiten, isAdmin, user?.id])
  const fotos = useMemo(() => (FIXTURE ? (test?.fotos || []) : fotosDb), [test, fotosDb])

  // Wetter: der Verlauf mit zurückliegenden Tagen; ist er nicht erreichbar, bleibt die Vorhersage.
  const wetter = FIXTURE ? (test?.wetter || []) : (verlaufDb?.length ? verlaufDb : vorhersage)
  const wetterLaedt = FIXTURE ? test == null : (verlaufDb == null && vorhersage.length === 0)
  // Luftfeuchte, UV und Warnungen stehen nur in der vorhandenen Vorhersage.
  const mitDetail = FIXTURE ? wetter : vorhersage

  const ereignisse = useMemo(() => leiteEreignisseAb({
    jobs, tasks, entries: zeiten, fotos, features: mapFeatures, sensors: alleSensoren,
    baeume: kataster?.baeume, personen: kataster?.personen,
  }), [jobs, tasks, zeiten, fotos, mapFeatures, alleSensoren, kataster])

  /** Name zu einer Kennung – Team, eigenes Konto oder Profil. Unbekannte bleiben ungenannt. */
  const nameVon = (id) => {
    if (!id) return null
    const p = findPerson(id)
    if (p) return p.name
    if (istIch(id)) return displayName
    return (allProfiles || []).find(x => x.id === id || x.team_id === id)?.name || null
  }
  const personVon = (id) => findPerson(id) || (nameVon(id) ? { id, name: nameVon(id), initials: nameVon(id).slice(0, 2).toUpperCase() } : null)
  const heute = isoHeute()

  return {
    laedt: loading || (FIXTURE && test == null),
    darfTeamStunden: isAdmin,
    jobs, tasks, projects, clients, mapFeatures,
    sensors: alleSensoren, reihen,
    zeiten, fotos, ereignisse,
    wetter, wetterLaedt,
    wetterHeute: mitDetail.find(d => d.date === heute) || null,
    warntage: mitDetail.filter(d => d.date > heute && (d.status === 'warn' || d.status === 'danger')),
    baeume: kataster?.baeume || null, standorte: kataster?.standorte || [],
    nameVon, personVon,
  }
}
