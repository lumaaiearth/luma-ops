import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { sb, sbUpsert, sbDelete, sbUpdate, sbInsert } from '../lib/supabase.js'
import { genId, addDays } from '../lib/storage.js'
import { tgSend, tgGroups, groupsForUsers } from '../lib/telegram.js'
import { maybeSendWeeklySummary } from '../lib/weeklySummary.js'
import { maybeSendTaskReminders } from '../lib/taskReminders.js'
import { pruefeAlarm } from '../lib/sensorAlarm.js'
import { useAuth } from './AuthContext.jsx'
import * as gcal from '../lib/gcal.js'
import { JOB_TYPES, SEED_CLIENTS, VEHICLES as SEED_VEHICLES, SEED_BOARDS, TEAM } from '../data/seed.js'
import { setFreelancerRegistry, normalizePerson } from '../lib/people.js'
import { liesAufgabe, liesAufgaben } from '../lib/aufgabenStatus.js'

// Messwert-Historie: max. ein Reading pro Sensor pro 5 Minuten aufzeichnen,
// damit die Simulation die Tabelle nicht flutet. Fehler still schlucken
// (History ist ein Nebenprodukt, kein kritischer Schreibpfad).
const lastReadingAt = {}
function recordSensorReading(sensorId, value) {
  const now = Date.now()
  if (lastReadingAt[sensorId] && now - lastReadingAt[sensorId] < 5 * 60_000) return
  lastReadingAt[sensorId] = now
  sbInsert('sensor_readings', { sensor_id: sensorId, value }).catch(() => {})
}

// Surface DB errors visibly so data loss is never silent
// `zuruecknehmen` (optional) stellt die Anzeige auf den Stand vor der Änderung
// zurück. Ohne das blieb ein nie gespeicherter Eintrag bis zum Neuladen stehen.
function dbErr(table, op, zuruecknehmen) {
  return (err) => {
    console.error(`[DB] ${op} on ${table} failed:`, err?.message || err)
    let msg = 'Das Laden hat nicht geklappt.'
    if (op !== 'read') {
      if (zuruecknehmen) {
        try { zuruecknehmen() } catch (e) { console.error(e) }
        msg = 'Das Speichern hat nicht geklappt. Die Änderung wurde zurückgenommen – bitte Verbindung prüfen und noch einmal versuchen.'
      } else {
        msg = 'Das Speichern hat nicht geklappt. Bitte Verbindung prüfen und noch einmal versuchen – nach dem Neuladen ist die Änderung sonst weg.'
      }
    }
    if (window.__lumaToast) window.__lumaToast(msg)
  }
}

// Rücknahmen für die drei Fälle: neu angelegt, geändert, gelöscht.
const nimmRaus  = (setzen, id)  => () => setzen(prev => prev.filter(x => x.id !== id))
const stelleHer = (setzen, alt) => () => { if (alt) setzen(prev => prev.map(x => x.id === alt.id ? alt : x)) }
const legeZurueck = (setzen, alt) => () => { if (alt) setzen(prev => prev.some(x => x.id === alt.id) ? prev : [...prev, alt]) }

const DEFAULT_CHIPS = [
  'Wochenpflege', 'Rasenmähen', 'Baumpflege', 'Schröpfschnitt',
  'Mulchen', 'Pflanzung', 'Bewässerung', 'Dokumentation',
  'Beratung/Meeting', 'Aufräumen', 'Unkrautentfernung', 'Schnittarbeiten',
]

const OpsContext = createContext(null)

export function OpsProvider({ children }) {
  // Nur interne Nutzer (admin/mitarbeiter) dürfen Ops-Daten schreiben/seeden.
  // Für Gäste, Kunden und noch nicht freigeschaltete Konten würde ein Seed-
  // Upsert sonst an der RLS scheitern („new row violates row-level security…").
  const { isMitarbeiter, user } = useAuth()
  const [jobs, setJobsState] = useState([])
  const [recurring, setRecurringState] = useState([])
  const [sensors, setSensorsState] = useState([])
  const [projects, setProjectsState] = useState([])
  const [clients, setClientsState] = useState([])
  const [vehicles, setVehiclesState] = useState([])
  const [chips, setChipsState] = useState(() => {
    try { return JSON.parse(localStorage.getItem('luma_chips')) || DEFAULT_CHIPS } catch { return DEFAULT_CHIPS }
  })
  const [mapFeatures, setMapFeaturesState] = useState([])
  const [pflanzplaene, setPflanzplaeneState] = useState([])
  const [tasks, setTasksState] = useState([])
  const [boards, setBoardsState] = useState([])
  const [freelancers, setFreelancersRaw] = useState([])
  const [loading, setLoading] = useState(true)

  // Freelancer-State + Modul-Registry (lib/people.js) immer gemeinsam setzen,
  // damit Render-Helfer ohne Context-Zugriff dieselben Personen auflösen.
  function setFreelancersState(updater) {
    setFreelancersRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      setFreelancerRegistry(next)
      return next
    })
  }

  // ── Load from Supabase on mount ──────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    async function load() {
      // Fixture-Modus (Karten-Funktionstest): Testprojekte statt Datenbank.
      // Vite ersetzt die Bedingung beim Produktionsbau durch false, der Zweig
      // samt Import fällt aus dist/ heraus.
      if (import.meta.env.VITE_BIOME_FIXTURE) {
        const fx = (await import('../../fixtures/karte.json')).default
        // Einsätze und Aufgaben nur auf Wunsch (localStorage `luma_abnahme_dashboard`).
        const zusatz = (await import('../../fixtures/dashboard.js')).dashboardFixture()
        if (!cancelled) {
          setClientsState(fx.clients); setProjectsState(fx.projects); setMapFeaturesState(fx.map_features)
          if (zusatz) { setJobsState(zusatz.jobs); setTasksState(liesAufgaben(zusatz.tasks)) }
          setLoading(false)
        }
        return
      }
      // Ohne aktive Session (z. B. auf der Login-Seite) gar nicht laden/seeden:
      // Reads kämen leer zurück und jeder Seed-Upsert würde an der RLS scheitern
      // („new row violates row-level security policy"). Sobald sich jemand
      // anmeldet, ändert sich `user?.id` und der Effekt läuft erneut.
      const { data: { session } } = await sb.auth.getSession()
      if (!session) {
        if (!cancelled) setLoading(false)
        return
      }
      try {
        const [pRows, jRows, rRows, sRows, cRows, vRows, settingsRow, mfRows, ppRows, tRows, bRows, flRows] = await Promise.all([
          sb.from('projects').select('*'),
          sb.from('jobs').select('*').order('date'),
          sb.from('recurring_templates').select('*'),
          sb.from('sensors').select('*'),
          sb.from('clients').select('*').order('name'),
          sb.from('vehicles').select('*').order('name'),
          sb.from('app_settings').select('*').eq('key', 'activity_chips').maybeSingle(),
          sb.from('map_features').select('*').order('created_at'),
          sb.from('pflanzplaene').select('*').order('created_at', { ascending: false }),
          sb.from('tasks').select('*').order('sort_order').order('created_at', { ascending: false }),
          sb.from('boards').select('*').order('sort_order'),
          sb.from('people').select('*').order('sort_order').order('name'),
        ])
        // Was die Datenbank liefert, gilt — auch wenn es leer ist. Früher sprangen
        // hier bei 0 Zeilen oder einem Fehler die Demodaten aus seed.js ein:
        // erfundene Sensoren und Einsätze, und ein Kundenkonto, dem die RLS
        // keine Projekte zeigt, hätte die Projektliste von LUMA gesehen.
        for (const [name, res] of [['projects', pRows], ['jobs', jRows], ['recurring_templates', rRows], ['sensors', sRows]]) {
          if (res.error) dbErr(name, 'read')(res.error)
        }
        if (pRows.data) setProjectsState(pRows.data)
        if (jRows.data) setJobsState(jRows.data)
        if (rRows.data) setRecurringState(rRows.data)
        if (sRows.data) setSensorsState(sRows.data)
        if (cRows.data?.length) {
          setClientsState(cRows.data)
        } else if (cRows.data && isMitarbeiter) {
          sbUpsert('clients', SEED_CLIENTS).catch(dbErr('ops','write'))
          setClientsState(SEED_CLIENTS)
        }
        if (vRows.data?.length) {
          setVehiclesState(vRows.data)
        } else if (vRows.data && isMitarbeiter) {
          sbUpsert('vehicles', SEED_VEHICLES).catch(dbErr('ops','write'))
          setVehiclesState(SEED_VEHICLES)
        } else if (!vRows.data) {
          setVehiclesState(SEED_VEHICLES) // Offline-Fallback (Query fehlgeschlagen)
        }
        if (settingsRow.data?.value) {
          setChipsState(settingsRow.data.value)
          localStorage.setItem('luma_chips', JSON.stringify(settingsRow.data.value))
        }
        if (mfRows.data) setMapFeaturesState(mfRows.data)
        if (ppRows.data) setPflanzplaeneState(ppRows.data)
        if (tRows.data) setTasksState(liesAufgaben(tRows.data))
        if (bRows.data?.length) {
          setBoardsState(bRows.data)
        } else if (bRows.data && isMitarbeiter) {
          // Erstbefüllung: Standard-Bereiche anlegen
          sbUpsert('boards', SEED_BOARDS).catch(dbErr('boards', 'write'))
          setBoardsState(SEED_BOARDS)
        }
        if (flRows.data) setFreelancersState(flRows.data)
      } catch (e) {
        // Kein Ersatz durch Demodaten — der Fehler wird angezeigt.
        dbErr('Betriebsdaten', 'read')(e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
    // Neu laden, sobald sich der Login-Status (user?.id) ändert oder die Rolle
    // feststeht (interne Nutzer dürfen dann seeden).
  }, [isMitarbeiter, user?.id])

  // ── Weekly summary: fires Monday 08:00–09:59 on app load ────────────────────
  useEffect(() => {
    if (!loading) {
      maybeSendWeeklySummary(jobs, projects)
      maybeSendTaskReminders(tasks.filter(t => !t.deleted_at), projects)
    }
  }, [loading])

  // ── Auto-Archiv: Aufgaben, die seit 14 Tagen unverändert auf „Erledigt"
  //    stehen, wandern beim App-Start automatisch ins Archiv (nicht gelöscht).
  useEffect(() => {
    if (loading || !isMitarbeiter) return
    const cutoff = new Date(Date.now() - 14 * 86400_000).toISOString()
    tasks
      .filter(t => t.status === 'done' && !t.deleted_at && (t.updated_at || t.created_at || '') < cutoff)
      .forEach(t => updateTask(t.id, { status: 'archive' }))
  }, [loading])

  // ── Realtime subscriptions ───────────────────────────────────────────────────
  useEffect(() => {
    const channel = sb.channel('ops-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, payload => {
        setJobsState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(j => j.id !== payload.old.id)
          if (payload.eventType === 'INSERT') {
            const existing = prev.find(j => j.id === payload.new.id)
            // Merge: keep local non-null values for fields that Supabase may return null
            // (can happen briefly after schema migration or if Realtime lags behind upsert)
            const merged = existing ? {
              ...payload.new,
              start_time:  payload.new.start_time  ?? existing.start_time  ?? null,
              end_time:    payload.new.end_time    ?? existing.end_time    ?? null,
              vehicle_ids: payload.new.vehicle_ids ?? existing.vehicle_ids ?? [],
              location:    payload.new.location    ?? existing.location    ?? null,
            } : payload.new
            return [...prev.filter(j => j.id !== merged.id), merged]
          }
          return prev.map(j => j.id === payload.new.id ? payload.new : j)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, payload => {
        setProjectsState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(p => p.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(p => p.id !== payload.new.id), payload.new]
          return prev.map(p => p.id === payload.new.id ? payload.new : p)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recurring_templates' }, payload => {
        setRecurringState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(r => r.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(r => r.id !== payload.new.id), payload.new]
          return prev.map(r => r.id === payload.new.id ? payload.new : r)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, payload => {
        setClientsState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(c => c.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(c => c.id !== payload.new.id), payload.new].sort((a, b) => a.name.localeCompare(b.name))
          return prev.map(c => c.id === payload.new.id ? payload.new : c)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, payload => {
        setVehiclesState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(v => v.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(v => v.id !== payload.new.id), payload.new]
          return prev.map(v => v.id === payload.new.id ? payload.new : v)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sensors' }, payload => {
        setSensorsState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(s => s.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(s => s.id !== payload.new.id), payload.new]
          return prev.map(s => s.id === payload.new.id ? payload.new : s)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'map_features' }, payload => {
        setMapFeaturesState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(f => f.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(f => f.id !== payload.new.id), payload.new]
          return prev.map(f => f.id === payload.new.id ? payload.new : f)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, payload => {
        setTasksState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(t => t.id !== payload.old.id)
          // Alte Statuswerte werden beim Lesen auf offen, wartet, erledigt abgebildet.
          const neu = liesAufgabe(payload.new)
          if (payload.eventType === 'INSERT') return [...prev.filter(t => t.id !== neu.id), neu]
          return prev.map(t => t.id === neu.id ? neu : t)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'boards' }, payload => {
        setBoardsState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(b => b.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(b => b.id !== payload.new.id), payload.new].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          return prev.map(b => b.id === payload.new.id ? payload.new : b)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'people' }, payload => {
        setFreelancersState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(p => p.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [...prev.filter(p => p.id !== payload.new.id), payload.new].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
          return prev.map(p => p.id === payload.new.id ? payload.new : p)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pflanzplaene' }, payload => {
        setPflanzplaeneState(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(p => p.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [payload.new, ...prev.filter(p => p.id !== payload.new.id)]
          return prev.map(p => p.id === payload.new.id ? payload.new : p)
        })
      })
      .subscribe()
    return () => sb.removeChannel(channel)
  }, [])

  // ── Jobs ────────────────────────────────────────────────────────────────────
  function createJob(data) {
    const job = { ...data, id: genId(), created_at: new Date().toISOString() }
    setJobsState(prev => [...prev, job])
    sbUpsert('jobs', [job]).catch(dbErr('ops','write', nimmRaus(setJobsState, job.id)))
    meldeNeuenJob(job, data)
    return job
  }

  // Wie createJob, wartet aber, bis der Einsatz gespeichert ist. Nötig, wenn
  // direkt danach Zeilen mit job_id geschrieben werden (time_entries,
  // pflege_gaenge haben einen Fremdschlüssel auf jobs) — sonst kann die
  // Folgezeile vor dem Einsatz ankommen und abgewiesen werden.
  // stumm: keine Telegram-Meldung und kein Kalendertermin (nachträglich
  // erfasste Einsätze).
  async function createJobAsync(data, { stumm = false } = {}) {
    const job = { ...data, id: genId(), created_at: new Date().toISOString() }
    setJobsState(prev => [...prev, job])
    await sbUpsert('jobs', [job])
    if (!stumm) meldeNeuenJob(job, data)
    return job
  }

  function meldeNeuenJob(job, data) {
    if (gcal.isConnected()) {
      const project = projects.find(p => p.id === data.project_id)
      gcal.createEvent(job, project?.name).then(gcalId => {
        if (gcalId) {
          const updated = { ...job, gcal_event_id: gcalId }
          setJobsState(prev => prev.map(j => j.id === job.id ? updated : j))
          sbUpdate('jobs', job.id, { gcal_event_id: gcalId }).catch(dbErr('ops','write'))
        }
      }).catch(() => {})
    }
    if (data.assigned_users?.some(id => ['jona', 'anselm'].includes(id))) {
      const project = projects.find(p => p.id === data.project_id)
      const type = JOB_TYPES.find(t => t.id === data.job_type)
      const dateStr = new Date(data.date + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' })
      const endStr = data.date_end && data.date_end > data.date
        ? ` – ${new Date(data.date_end + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}`
        : ''
      tgSend(tgGroups().pflege, `🌿 <b>Neuer Einsatz</b>\n<b>${data.title}</b>\n${project?.name || ''} · ${type?.label || ''}\n📅 ${dateStr}${endStr}`)
    }
    if (data.vehicle_id) {
      const conflict = jobs.find(j =>
        j.vehicle_id === data.vehicle_id && j.status !== 'cancelled' &&
        (j.date === data.date || (j.date_end && j.date_end >= data.date && j.date <= (data.date_end || data.date)))
      )
      if (conflict) {
        tgSend(tgGroups().inter, `⚠️ <b>Fahrzeugkonflikt</b>\nFahrzeug wird doppelt gebucht am ${data.date}:\n– ${conflict.title}\n– ${data.title}`)
      }
    }
  }

  function updateJob(id, changes) {
    const existing = jobs.find(j => j.id === id)
    setJobsState(prev => prev.map(j => j.id === id ? { ...j, ...changes } : j))
    sbUpdate('jobs', id, changes).catch(dbErr('ops','write', stelleHer(setJobsState, existing)))

    if (gcal.isConnected() && existing?.gcal_event_id) {
      const merged = { ...existing, ...changes }
      const project = projects.find(p => p.id === merged.project_id)
      gcal.updateEvent(existing.gcal_event_id, merged, project?.name).catch(() => {})
    }
    if (existing && changes.status === 'cancelled' && existing.status !== 'cancelled') {
      const groups = groupsForUsers(existing.assigned_users || [])
      const project = projects.find(p => p.id === existing.project_id)
      const msg = `❌ <b>Einsatz abgesagt</b>\n<b>${existing.title}</b>\n${project?.name || ''} · ${existing.date}`
      groups.forEach(g => tgSend(tgGroups()[g], msg))
    } else if (existing && changes.date && changes.date !== existing.date) {
      const groups = groupsForUsers(existing.assigned_users || [])
      const project = projects.find(p => p.id === existing.project_id)
      const msg = `📅 <b>Einsatz verschoben</b>\n<b>${existing.title}</b>\n${project?.name || ''}\n${existing.date} → ${changes.date}`
      groups.forEach(g => tgSend(tgGroups()[g], msg))
    }
  }

  function deleteJob(id) {
    const job = jobs.find(j => j.id === id)
    setJobsState(prev => prev.filter(j => j.id !== id))
    sbDelete('jobs', id).catch(dbErr('ops','write', legeZurueck(setJobsState, job)))
    if (gcal.isConnected() && job?.gcal_event_id) {
      gcal.deleteEvent(job.gcal_event_id).catch(() => {})
    }
  }

  function setJobStatus(id, status) {
    updateJob(id, { status })
    // Einsatz erledigt → verknüpfte Aufgaben mit erledigen
    if (status === 'done') {
      tasks.filter(t => t.job_id === id && t.status !== 'done' && t.status !== 'archive' && !t.deleted_at)
        .forEach(t => updateTask(t.id, { status: 'done' }))
    }
    const job = jobs.find(j => j.id === id)
    if (status === 'done' && job?.recurring_template_id) {
      const tmpl = recurring.find(r => r.id === job.recurring_template_id)
      if (tmpl) {
        const nextDate = addDays(job.date, tmpl.interval_days)
        const nextJob = {
          id: genId(), project_id: tmpl.project_id, title: tmpl.title,
          job_type: tmpl.job_type, date: nextDate, duration: 'full',
          assigned_users: tmpl.assigned_users, vehicle_id: tmpl.vehicle_id,
          tools: tmpl.tools, notes: tmpl.notes, status: 'planned',
          recurring_template_id: tmpl.id, created_at: new Date().toISOString(),
          date_end: null, start_time: null, end_time: null, location: null, color: null, vehicle_ids: [],
        }
        setJobsState(prev => [...prev, nextJob])
        sbUpsert('jobs', [nextJob]).catch(dbErr('ops','write'))
        const updatedTmpl = { ...tmpl, last_date: job.date, next_date: nextDate }
        setRecurringState(prev => prev.map(r => r.id === tmpl.id ? updatedTmpl : r))
        sbUpdate('recurring_templates', tmpl.id, { last_date: job.date, next_date: nextDate }).catch(dbErr('ops','write'))
      }
    }
  }

  // Fertiggestellten Einsatz bestätigen → Archiv (bleibt erhalten, nur ausgeblendet)
  function archiveJob(id) {
    updateJob(id, { status: 'archived' })
  }
  function restoreJob(id) {
    updateJob(id, { status: 'done' })
  }

  // ── Recurring ───────────────────────────────────────────────────────────────
  function createRecurring(data) {
    // Strip job-only fields that don't exist as columns in recurring_templates
    // eslint-disable-next-line no-unused-vars
    const { color, date_end, start_time, end_time, location, vehicle_ids, make_recurring, ...templateFields } = data
    const tmpl = { ...templateFields, id: genId(), last_date: null }
    setRecurringState(prev => [...prev, tmpl])
    sbUpsert('recurring_templates', [tmpl]).catch(dbErr('ops','write', nimmRaus(setRecurringState, tmpl.id)))
    const job = {
      id: genId(), project_id: tmpl.project_id, title: tmpl.title,
      job_type: tmpl.job_type, date: tmpl.next_date, duration: 'full',
      assigned_users: tmpl.assigned_users, vehicle_id: tmpl.vehicle_id,
      tools: tmpl.tools, notes: tmpl.notes || '', status: 'planned',
      recurring_template_id: tmpl.id, created_at: new Date().toISOString(),
      date_end: null, start_time: null, end_time: null, location: null, color: null, vehicle_ids: [],
    }
    setJobsState(prev => [...prev, job])
    sbUpsert('jobs', [job]).catch(dbErr('ops','write', nimmRaus(setJobsState, job.id)))
    return tmpl
  }

  function deleteRecurring(id) {
    const alt = recurring.find(r => r.id === id)
    setRecurringState(prev => prev.filter(r => r.id !== id))
    sbDelete('recurring_templates', id).catch(dbErr('ops','write', legeZurueck(setRecurringState, alt)))
  }

  // ── Sensors ─────────────────────────────────────────────────────────────────
  // Was bei welcher Schwelle passiert, entscheidet src/lib/sensorAlarm.js
  // (reine, testbare Logik inkl. Hysterese und Ruhezeit). Hier wird nur
  // gespeichert und verschickt.
  function updateSensorValue(id, value) {
    const prev = sensors.find(s => s.id === id)
    // Sensoren ohne eigene Regel folgen der Alarmvorlage ihres Projekts.
    const vorlage = projects.find(p => p.id === prev?.project_id)?.alarm_defaults || null
    const alarm = pruefeAlarm({ sensor: prev, value, vorlage })
    const status = alarm.stufe
    const now = new Date().toISOString()
    setSensorsState(current => current.map(s => s.id === id ? { ...s, value, status, last_updated: now, alarm_state: alarm.state } : s))
    sbUpdate('sensors', id, { value, status, last_updated: now, alarm_state: alarm.state }).catch(dbErr('ops', 'write'))
    recordSensorReading(id, value)

    if (alarm.melden && alarm.meldung) {
      const project = projects.find(p => p.id === prev?.project_id)
      const ort = project?.name ? `\n${project.name}` : ''
      tgSend(tgGroups()[alarm.ziel], alarm.meldung + ort)
    }

    // Aufgabe je Sensor dedupliziert — ein offener Auftrag reicht.
    if (alarm.aufgabe) {
      const ref = `sensor:${id}`
      const openExists = tasks.some(t => t.source_ref === ref && t.status !== 'done' && t.status !== 'archive')
      if (!openExists) {
        const project = projects.find(p => p.id === prev?.project_id)
        const clientId = project?.client_id || clients.find(c => c.name === project?.client)?.id || null
        createTask({
          ...alarm.aufgabe,
          status: 'not_started',
          project_id: prev?.project_id || null,
          client_id: clientId,
          source_ref: ref,
        })
      }
    }
  }

  // Sensor anlegen (z.B. aus BIOME per Karten-Klick — lat/lng = GPS-Position).
  // Braucht die Migration 20260721 (lat/lng-Spalten), sonst schlägt der DB-Write fehl.
  function createSensor(data) {
    // Bewusst OHNE Startwert: ein frisch gesetzter Sensor hat noch nicht
    // gemessen — „0 %" sah aus wie eine echte (alarmierende) Messung.
    const sensor = {
      value: null, status: 'ok', unit: '%', threshold_low: 20, threshold_high: 80,
      ...data,
      id: data.id || genId(),
      last_updated: null,
    }
    setSensorsState(prev => [...prev, sensor])
    sbUpsert('sensors', [sensor]).catch(dbErr('sensors', 'write', nimmRaus(setSensorsState, sensor.id)))
    return sensor
  }

  function updateSensor(id, changes) {
    const alt = sensors.find(x => x.id === id)
    setSensorsState(prev => prev.map(s => s.id === id ? { ...s, ...changes } : s))
    sbUpdate('sensors', id, changes).catch(dbErr('sensors', 'write', stelleHer(setSensorsState, alt)))
  }

  function deleteSensor(id) {
    const alt = sensors.find(x => x.id === id)
    setSensorsState(prev => prev.filter(s => s.id !== id))
    sbDelete('sensors', id).catch(dbErr('sensors', 'write', legeZurueck(setSensorsState, alt)))
  }

  // ── Projects ─────────────────────────────────────────────────────────────────
  function createProject(data) {
    const project = { ...data, id: data.id || genId() }
    setProjectsState(prev => [...prev, project])
    sbUpsert('projects', [project]).catch(dbErr('ops','write', nimmRaus(setProjectsState, project.id)))
    return project
  }

  function updateProject(id, changes) {
    const alt = projects.find(x => x.id === id)
    setProjectsState(prev => prev.map(p => p.id === id ? { ...p, ...changes } : p))
    sbUpdate('projects', id, changes).catch(dbErr('ops','write', stelleHer(setProjectsState, alt)))
  }

  function deleteProject(id) {
    const alt = projects.find(x => x.id === id)
    setProjectsState(prev => prev.filter(p => p.id !== id))
    sbDelete('projects', id).catch(dbErr('ops','write', legeZurueck(setProjectsState, alt)))
  }

  // ── Map Features ─────────────────────────────────────────────────────────────
  function createMapFeature(data) {
    // created_by setzt die Datenbank selbst (auth.uid()); lokal sofort mitführen,
    // damit eigene Objekte ohne Neuladen korrigiert werden können (K7).
    const feature = { ...data, id: data.id || genId(), ...(user?.id && { created_by: user.id }), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
    setMapFeaturesState(prev => [...prev, feature])
    // Lehnt die Datenbank ab, verschwindet das Objekt wieder: die Karte zeigt nichts, was nicht gespeichert ist
    sbInsert('map_features', feature).catch(dbErr('map_features', 'write', () => setMapFeaturesState(prev => prev.filter(f => f.id !== feature.id))))
    return feature
  }

  // Viele Objekte auf einmal (Import): ein State-Update, Schreiben in Blöcken.
  // Ein abgelehnter Block wird wieder entfernt, damit die Karte nichts zeigt,
  // was nicht gespeichert ist. Liefert die Zahl der gespeicherten Objekte.
  async function createMapFeatures(liste, { blockGroesse = 500 } = {}) {
    const jetzt = new Date().toISOString()
    const neu = liste.map(d => ({ ...d, id: d.id || genId(), ...(user?.id && { created_by: user.id }), created_at: jetzt, updated_at: jetzt }))
    setMapFeaturesState(prev => [...prev, ...neu])
    let gespeichert = 0
    for (let i = 0; i < neu.length; i += blockGroesse) {
      const block = neu.slice(i, i + blockGroesse)
      try {
        await sbUpsert('map_features', block)
        gespeichert += block.length
      } catch (e) {
        dbErr('map_features', 'write')(e)
        const ids = new Set(block.map(f => f.id))
        setMapFeaturesState(prev => prev.filter(f => !ids.has(f.id)))
      }
    }
    return gespeichert
  }

  function updateMapFeature(id, changes) {
    const upd = { ...changes, updated_at: new Date().toISOString() }
    const alt = mapFeatures.find(f => f.id === id)
    setMapFeaturesState(prev => prev.map(f => f.id === id ? { ...f, ...upd } : f))
    sbUpdate('map_features', id, upd).catch(dbErr('map_features', 'write', stelleHer(setMapFeaturesState, alt)))
  }

  function deleteMapFeature(id) {
    const alt = mapFeatures.find(f => f.id === id)
    setMapFeaturesState(prev => prev.filter(f => f.id !== id))
    sbDelete('map_features', id).catch(dbErr('map_features', 'write', legeZurueck(setMapFeaturesState, alt)))
  }

  // ── Clients ──────────────────────────────────────────────────────────────────
  async function createClient(data) {
    const client = { ...data, id: data.id || genId(), created_at: new Date().toISOString() }
    setClientsState(prev => [...prev, client].sort((a, b) => a.name.localeCompare(b.name)))
    await sbInsert('clients', client).catch(dbErr('ops','write', nimmRaus(setClientsState, client.id)))
    return client
  }

  function updateClient(id, changes) {
    const alt = clients.find(x => x.id === id)
    setClientsState(prev => prev.map(c => c.id === id ? { ...c, ...changes } : c))
    sbUpdate('clients', id, changes).catch(dbErr('ops','write', stelleHer(setClientsState, alt)))
  }

  function deleteClient(id) {
    const alt = clients.find(x => x.id === id)
    setClientsState(prev => prev.filter(c => c.id !== id))
    sbDelete('clients', id).catch(dbErr('ops','write', legeZurueck(setClientsState, alt)))
  }

  // ── Vehicles ─────────────────────────────────────────────────────────────────
  async function createVehicle(data) {
    const vehicle = { ...data, id: data.id || genId(), created_at: new Date().toISOString() }
    setVehiclesState(prev => [...prev, vehicle])
    await sbInsert('vehicles', vehicle).catch(dbErr('ops','write', nimmRaus(setVehiclesState, vehicle.id)))
    return vehicle
  }

  function updateVehicle(id, changes) {
    const alt = vehicles.find(x => x.id === id)
    setVehiclesState(prev => prev.map(v => v.id === id ? { ...v, ...changes } : v))
    sbUpdate('vehicles', id, changes).catch(dbErr('ops','write', stelleHer(setVehiclesState, alt)))
  }

  function deleteVehicle(id) {
    const alt = vehicles.find(x => x.id === id)
    setVehiclesState(prev => prev.filter(v => v.id !== id))
    sbDelete('vehicles', id).catch(dbErr('ops','write', legeZurueck(setVehiclesState, alt)))
  }

  // ── Personen / Freelancer ────────────────────────────────────────────────────
  async function createFreelancer(data) {
    const person = {
      rolle: 'freelancer', active: true, sort_order: freelancers.length,
      ...data,
      id: data.id || genId(),
      created_at: new Date().toISOString(),
    }
    setFreelancersState(prev => [...prev, person])
    await sbInsert('people', person).catch(dbErr('people', 'write', nimmRaus(setFreelancersState, person.id)))
    return person
  }

  function updateFreelancer(id, changes) {
    const upd = { ...changes, updated_at: new Date().toISOString() }
    const alt = freelancers.find(x => x.id === id)
    setFreelancersState(prev => prev.map(p => p.id === id ? { ...p, ...upd } : p))
    sbUpdate('people', id, upd).catch(dbErr('people', 'write', stelleHer(setFreelancersState, alt)))
  }

  function deleteFreelancer(id) {
    const alt = freelancers.find(x => x.id === id)
    setFreelancersState(prev => prev.filter(p => p.id !== id))
    sbDelete('people', id).catch(dbErr('people', 'write', legeZurueck(setFreelancersState, alt)))
  }

  // ── Pflanzplaene ─────────────────────────────────────────────────────────────
  async function createPflanzplan(data) {
    const now = new Date().toISOString()
    const plan = {
      titel: 'Unbenannter Plan',
      status: 'planung',
      positionen: [],
      habitate: [],
      ...data,
      id: data.id || crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    }
    setPflanzplaeneState(prev => [plan, ...prev])
    // Über die Outbox: puffert bei Offline/Netzwerkfehler und sendet bei Reconnect
    await sbUpsert('pflanzplaene', [plan]).catch(dbErr('pflanzplaene', 'write'))
    return plan
  }

  function updatePflanzplan(id, changes) {
    const updated = { ...changes, updated_at: new Date().toISOString() }
    setPflanzplaeneState(prev => prev.map(p => p.id === id ? { ...p, ...updated } : p))
    sbUpdate('pflanzplaene', id, updated).catch(dbErr('pflanzplaene', 'write'))
  }

  function deletePflanzplan(id) {
    setPflanzplaeneState(prev => prev.filter(p => p.id !== id))
    sbDelete('pflanzplaene', id).catch(dbErr('pflanzplaene', 'write'))
  }

  // ── Tasks / Aufgaben ─────────────────────────────────────────────────────────
  function createTask(data) {
    const now = new Date().toISOString()
    const task = {
      title: 'Neue Aufgabe',
      description: '',
      status: 'not_started',
      priority: 'medium',
      assigned_users: [],
      material: [],
      tools: [],
      checklist: [],
      summary: '',
      sort_order: 0,
      ...data,
      id: data.id || genId(),
      created_at: now,
      updated_at: now,
    }
    setTasksState(prev => [task, ...prev])
    sbUpsert('tasks', [task]).catch(dbErr('tasks', 'write', nimmRaus(setTasksState, task.id)))

    // Benachrichtige zugewiesene Feldkräfte über Telegram (wie bei Einsätzen)
    if (task.assigned_users?.some(id => ['jona', 'anselm'].includes(id))) {
      const project = projects.find(p => p.id === task.project_id)
      const due = task.due_date ? `\n📅 fällig ${new Date(task.due_date + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}` : ''
      tgSend(tgGroups().pflege, `✅ <b>Neue Aufgabe</b>\n<b>${task.title}</b>${project ? `\n${project.name}` : ''}${due}`)
    }
    return task
  }

  function updateTask(id, changes) {
    const upd = { ...changes, updated_at: new Date().toISOString() }
    const alt = tasks.find(t => t.id === id)
    setTasksState(prev => prev.map(t => t.id === id ? { ...t, ...upd } : t))
    sbUpdate('tasks', id, upd).catch(dbErr('tasks', 'write', stelleHer(setTasksState, alt)))
  }

  function deleteTask(id) {
    // Soft-Delete → landet im Papierkorb, wird nicht sofort gelöscht
    updateTask(id, { deleted_at: new Date().toISOString() })
  }

  function restoreTask(id) {
    updateTask(id, { deleted_at: null })
  }

  function purgeTask(id) {
    const alt = tasks.find(t => t.id === id)
    setTasksState(prev => prev.filter(t => t.id !== id))
    sbDelete('tasks', id).catch(dbErr('tasks', 'write', legeZurueck(setTasksState, alt)))
  }

  function setTaskStatus(id, status) {
    updateTask(id, { status })
  }

  // ── Boards / Bereiche ────────────────────────────────────────────────────────
  function createBoard(data) {
    const board = {
      name: 'Neuer Bereich', emoji: '📋', color: '#67A469', members: [], client_id: null,
      sort_order: boards.length,
      ...data,
      id: data.id || genId(),
      created_at: new Date().toISOString(),
    }
    setBoardsState(prev => [...prev, board])
    sbUpsert('boards', [board]).catch(dbErr('boards', 'write', nimmRaus(setBoardsState, board.id)))
    return board
  }

  function updateBoard(id, changes) {
    const alt = boards.find(x => x.id === id)
    setBoardsState(prev => prev.map(b => b.id === id ? { ...b, ...changes } : b))
    sbUpdate('boards', id, changes).catch(dbErr('boards', 'write', stelleHer(setBoardsState, alt)))
  }

  function deleteBoard(id) {
    // Aufgaben bleiben erhalten (board_id wird per FK auf NULL gesetzt)
    const alt = boards.find(x => x.id === id)
    setBoardsState(prev => prev.filter(b => b.id !== id))
    setTasksState(prev => prev.map(t => t.board_id === id ? { ...t, board_id: null } : t))
    sbDelete('boards', id).catch(dbErr('boards', 'write', legeZurueck(setBoardsState, alt)))
  }

  // ── Chips ────────────────────────────────────────────────────────────────────
  function saveChips(newChips) {
    setChipsState(newChips)
    localStorage.setItem('luma_chips', JSON.stringify(newChips))
    sb.from('app_settings').upsert({ key: 'activity_chips', value: newChips, updated_at: new Date().toISOString() }, { onConflict: 'key' }).then(res => { if (res?.error) dbErr('ops','write')(res.error) })
  }

  // Archivierte Einsätze überall herausfiltern (Liste, Kalender, Dashboard …);
  // nur der Archiv-Filter der Einsatzübersicht greift auf archivedJobs zu.
  const visibleJobs = jobs.filter(j => j.status !== 'archived')
  const archivedJobs = jobs.filter(j => j.status === 'archived')

  const activeTasks = tasks.filter(t => !t.deleted_at)
  const deletedTasks = tasks.filter(t => t.deleted_at)
  // Alle auswählbaren Personen: festes Kern-Team + aktive Freelancer
  const normalizedFreelancers = freelancers.map((f, i) => normalizePerson(f, i))
  const people = [...TEAM, ...normalizedFreelancers.filter(f => f.active !== false)]

  return (
    <OpsContext.Provider value={{ jobs: visibleJobs, archivedJobs, recurring, sensors, projects, clients, vehicles, chips, mapFeatures, pflanzplaene, tasks: activeTasks, deletedTasks, boards, people, freelancers: normalizedFreelancers, loading, createJob, createJobAsync, updateJob, deleteJob, setJobStatus, archiveJob, restoreJob, createRecurring, deleteRecurring, updateSensorValue, createSensor, updateSensor, deleteSensor, createProject, updateProject, deleteProject, createClient, updateClient, deleteClient, createVehicle, updateVehicle, deleteVehicle, createFreelancer, updateFreelancer, deleteFreelancer, saveChips, createMapFeature, createMapFeatures, updateMapFeature, deleteMapFeature, createPflanzplan, updatePflanzplan, deletePflanzplan, createTask, updateTask, deleteTask, restoreTask, purgeTask, setTaskStatus, createBoard, updateBoard, deleteBoard }}>

      {children}
    </OpsContext.Provider>
  )
}

export const useOps = () => useContext(OpsContext)
