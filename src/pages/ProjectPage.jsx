import { useState, useEffect } from 'react'
import SpeicherBild from '../components/SpeicherBild.jsx'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, GeoJSON, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowLeft, MapPin, Calendar, Clock, Camera, Radio, FileText, Edit3, Save, X, ExternalLink, ListTodo, Plus, Trash2, Globe, KeyRound, Bell } from 'lucide-react'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { sb } from '../lib/supabase.js'
import { A, BG, SURFACE, BORDER, FG, MUTED, CARD, A06, A14, A18, OK, WARN, DANGER, INFO } from '../lib/theme.js'
import { JOB_TYPES, TASK_STATUSES, TASK_PRIORITIES } from '../data/seed.js'
import { findPerson, peopleForIds, avatarFor } from '../lib/people.js'
import { Avatar, Seite, ListeLaedt, EmptyState, Button } from '../components/ui.jsx'
import { isoToday, formatDate } from '../lib/storage.js'
import TaskModal from '../components/TaskModal.jsx'
import { AlarmFelder, SpeichernLeiste, regelFelder } from '../components/AlarmRegelForm.jsx'
import { alarmRegel, regelHerkunft } from '../lib/sensorAlarm.js'

const TASK_S = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))
const TASK_P = Object.fromEntries(TASK_PRIORITIES.map(p => [p.id, p]))

const STATUS_COLOR = { planned: INFO, in_progress: A, done: OK, cancelled: '#7B766D' }
const STATUS_LABEL = { planned: 'Geplant', in_progress: 'Läuft', done: 'Erledigt', cancelled: 'Abgesagt' }

function makePin(color) {
  return L.divIcon({
    html: `<div style="width:14px;height:14px;border-radius:50%;background:${color};border:2px solid rgba(255,255,255,0.9);box-shadow:0 2px 8px rgba(0,0,0,0.5)"></div>`,
    className: '', iconSize: [14, 14], iconAnchor: [7, 7],
  })
}

function MapFit({ lat, lng }) {
  const map = useMap()
  useEffect(() => { if (lat && lng) map.setView([lat, lng], 15) }, [lat, lng])
  return null
}

// Ein-/Aus-Schalter für die BIOME-Freigabe
function PubToggle({ on, onChange, label, hint }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, color: FG }}>{label}</div>
        {hint && <div style={{ fontSize: 11, color: MUTED, marginTop: 1 }}>{hint}</div>}
      </div>
      <button onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label}
        style={{ width: 40, height: 22, borderRadius: 999, border: 'none', cursor: 'pointer', position: 'relative', background: on ? A : BORDER, transition: 'background 0.15s', flexShrink: 0 }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 20 : 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,0.3)' }} />
      </button>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{ width: 36, height: 36, borderRadius: 8, background: A06, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={16} color={color || A} />
      </div>
      <div>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 300, color: color || FG, letterSpacing: '-0.02em' }}>{value}</div>
      </div>
    </div>
  )
}

export default function ProjectPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { projects, jobs, sensors, clients, tasks, boards, loading, updateProject, createTask, updateTask, deleteTask, setTaskStatus } = useOps()
  const { isAdmin, isMitarbeiter } = useAuth()
  const [tab, setTab] = useState('overview')
  const [photos, setPhotos] = useState([])
  const [editingNotes, setEditingNotes] = useState(false)
  const [notesVal, setNotesVal] = useState('')
  const [editingPubDesc, setEditingPubDesc] = useState(false)
  const [pubDescVal, setPubDescVal] = useState('')
  const [taskModal, setTaskModal] = useState(null)
  const today = isoToday()

  const project = projects.find(p => p.id === id)

  useEffect(() => {
    if (!project) return
    setNotesVal(project.notes || '')
    setPubDescVal(project.public_description || '')
    // Load photos for all jobs in this project
    const projectJobIds = jobs.filter(j => j.project_id === id).map(j => j.id)
    if (projectJobIds.length === 0) return
    sb.from('job_photos')
      .select('*')
      .in('job_id', projectJobIds)
      .order('created_at', { ascending: false })
      .then(({ data }) => setPhotos(data || []))
  }, [project, jobs, id])

  // Erst nach dem Laden entscheiden, ob es das Projekt gibt: ein direkter Link
  // zeigte sonst kurz „nicht gefunden".
  if (!project && loading) return <Seite><ListeLaedt zeilen={3} /></Seite>
  if (!project) {
    return (
      <Seite>
        <EmptyState icon={MapPin} title="Dieses Projekt gibt es nicht"
          hint="Vielleicht wurde es gelöscht oder der Link stimmt nicht. Alle Projekte findest du in den Stammdaten."
          action={<Button onClick={() => navigate('/data')}>Zu den Projekten</Button>} />
      </Seite>
    )
  }

  const projectJobs = jobs.filter(j => j.project_id === id).sort((a, b) => b.date.localeCompare(a.date))
  const projectSensors = sensors.filter(s => s.project_id === id)
  const projectTasks = (tasks || []).filter(t => t.project_id === id)
  const openTasks = projectTasks.filter(t => t.status !== 'done' && t.status !== 'archive')
  const doneJobs = projectJobs.filter(j => j.status === 'done')
  const upcomingJobs = projectJobs.filter(j => j.date >= today && j.status !== 'cancelled' && j.status !== 'done')
  const lastVisit = doneJobs[0]?.date
  const allWorkers = new Set(projectJobs.flatMap(j => j.assigned_users || []))

  async function saveNotes() {
    await updateProject(id, { notes: notesVal })
    setEditingNotes(false)
  }

  async function savePubDesc() {
    await updateProject(id, { public_description: pubDescVal })
    setEditingPubDesc(false)
  }

  function createTasksFromPlan() {
    if (!project.plant_plan?.length) return
    const list = project.plant_plan.map(p => `${p.count}× ${p.name}`).join(', ')
    const total = project.plant_plan.reduce((s, p) => s + (p.count || 0), 0)
    const base = { project_id: id, client_id: clientOfProject?.id || null, board_id: 'b_pflege', priority: 'medium', status: 'not_started' }
    createTask({ ...base, title: `Pflanzen bestellen — ${project.name}`, task_type: 'bestellung', description: `${total} Pflanzen (${project.plant_plan.length} Arten) bestellen: ${list}` })
    createTask({ ...base, title: `Pflanzung durchführen — ${project.name}`, task_type: 'pflanzung', description: `${total} Pflanzen setzen: ${list}` })
    setTab('tasks')
  }

  const TABS = [
    { id: 'overview', label: 'Übersicht', icon: MapPin },
    { id: 'tasks', label: `Aufgaben (${projectTasks.length})`, icon: ListTodo },
    { id: 'jobs', label: `Einsätze (${projectJobs.length})`, icon: Calendar },
    { id: 'photos', label: `Fotos (${photos.length})`, icon: Camera },
    { id: 'sensors', label: `Sensoren (${projectSensors.length})`, icon: Radio },
  ]

  const clientOfProject = clients?.find(c => c.id === project.client_id) || clients?.find(c => c.name === project.client)

  return (
    <div style={{ padding: '0 0 40px' }}>
      {/* Header */}
      <div style={{ background: SURFACE, borderBottom: `1px solid ${BORDER}`, padding: '16px 24px' }}>
        <button onClick={() => navigate(-1)} className="lu-tap"
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: MUTED, cursor: 'pointer', fontSize: 13, marginBottom: 12, padding: 0, fontFamily: "'Geist', sans-serif" }}>
          <ArrowLeft size={14} /> Zurück
        </button>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 400, color: FG, letterSpacing: '-0.02em', marginBottom: 6 }}>{project.name}</h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {project.client && (() => {
                const clientObj = clients?.find(c => c.id === project.client_id) || clients?.find(c => c.name === project.client)
                const dest = clientObj ? `/clients/${clientObj.id}` : null
                return dest ? (
                  <button onClick={() => navigate(dest)}
                    style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11, color: A, background: A06, border: `1px solid color-mix(in srgb, ${A} 19%, transparent)`, padding: '3px 10px', borderRadius: 20, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: `color-mix(in srgb, ${A} 25%, transparent)` }}>
                    {project.client}
                  </button>
                ) : (
                  <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11, color: A, background: A06, border: `1px solid color-mix(in srgb, ${A} 19%, transparent)`, padding: '3px 10px', borderRadius: 20 }}>{project.client}</span>
                )
              })()}
              {project.location && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: MUTED }}>
                  <MapPin size={12} /> {project.location}
                </span>
              )}
              <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: project.status === 'active' ? OK : MUTED, background: project.status === 'active' ? `color-mix(in srgb, ${OK} 10%, transparent)` : A06, border: `1px solid ${project.status === 'active' ? `color-mix(in srgb, ${OK} 25%, transparent)` : BORDER}`, padding: '2px 8px', borderRadius: 20 }}>
                {{ active: 'Aktiv', paused: 'Pausiert', completed: 'Abgeschlossen' }[project.status] || project.status || 'Aktiv'}
              </span>
            </div>
          </div>
          <button onClick={() => navigate('/map', { state: { focusProjectId: id } })}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", flexShrink: 0 }}>
            <ExternalLink size={13} /> Auf Karte zeigen
          </button>
        </div>
      </div>

      <div style={{ padding: '20px 24px' }}>
        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 24 }}>
          <StatCard icon={ListTodo} label="Offene Aufgaben" value={openTasks.length} color={openTasks.length > 0 ? A : undefined} />
          <StatCard icon={Calendar} label="Einsätze gesamt" value={projectJobs.length} />
          <StatCard icon={Clock} label="Davon erledigt" value={doneJobs.length} color={OK} />
          <StatCard icon={Radio} label="Aktive Sensoren" value={projectSensors.length} />
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 2, background: SURFACE, borderRadius: 14, padding: 4, border: `1px solid ${BORDER}`, marginBottom: 24, overflowX: 'auto' }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 0 auto', padding: '8px 14px', borderRadius: 6, border: 'none', background: tab === t.id ? A : 'transparent', color: tab === t.id ? 'var(--luma-on-a)' : MUTED, cursor: 'pointer', fontSize: 13, fontWeight: tab === t.id ? 500 : 400, whiteSpace: 'nowrap', fontFamily: "'Geist', sans-serif" }}>
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>

        {/* Tab: Übersicht */}
        {tab === 'overview' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
            {/* Mini map */}
            <div style={{ borderRadius: 8, overflow: 'hidden', border: `1px solid ${BORDER}`, height: 280 }}>
              {project.lat && project.lng ? (
                <MapContainer center={[project.lat, project.lng]} zoom={15} style={{ width: '100%', height: '100%' }} zoomControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false} attributionControl={false}>
                  <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={19} />
                  {project.geojson && <GeoJSON data={project.geojson} style={{ color: A, weight: 2.5, fillColor: A, fillOpacity: 0.15 }} />}
                  <Marker position={[project.lat, project.lng]} icon={makePin(A)} />
                  <MapFit lat={project.lat} lng={project.lng} />
                </MapContainer>
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: A06, color: MUTED, flexDirection: 'column', gap: 8 }}>
                  <MapPin size={24} />
                  <span style={{ fontSize: 12 }}>Keine Koordinaten</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Info */}
              <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>Projektinfo</div>
                {lastVisit && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                    <span style={{ color: MUTED }}>Letzter Besuch</span>
                    <span style={{ color: FG }}>{new Date(lastVisit + 'T00:00:00').toLocaleDateString('de-DE')}</span>
                  </div>
                )}
                {project.lat && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                    <span style={{ color: MUTED }}>Koordinaten</span>
                    <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11, color: FG }}>{project.lat.toFixed(4)}, {project.lng.toFixed(4)}</span>
                  </div>
                )}
                {project.geojson && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: MUTED }}>Fläche</span>
                    <span style={{ color: OK, fontSize: 11, fontFamily: "'Geist Mono', monospace" }}>● kartiert</span>
                  </div>
                )}
              </div>

              {/* Team */}
              {allWorkers.size > 0 && (
                <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>Team</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[...allWorkers].map(uid => {
                      const u = findPerson(uid)
                      if (!u) return null
                      return (
                        <button key={uid} onClick={() => navigate('/team', { state: { focusUser: uid } })}
                          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 20, background: `${u.color}18`, border: `1px solid ${u.color}40`, cursor: 'pointer' }}>
                          <Avatar initials={u.initials} color={u.color} size={20} src={avatarFor(u.id)} />
                          <span style={{ fontSize: 13, color: u.color }}>{u.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Flächen-Infoblatt (ersetzt Blätter 3_BEW / 4_JOPE der Pflegetabelle) */}
              <InfoblattCard project={project} canEdit={isMitarbeiter} onSave={changes => updateProject(id, changes)} />

              {/* Zugangsdaten — nur intern (RLS), nie für Kunden-Viewer/Gäste */}
              {isMitarbeiter && <ZugangCard projectId={id} />}

              {/* Pflanzplan */}
              {project.plant_plan?.length > 0 && (
                <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Pflanzplan</div>
                    <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: A }}>{project.plant_plan.reduce((s, p) => s + p.count, 0)} Pflanzen · {project.plant_plan.length} Arten</span>
                  </div>
                  <button onClick={createTasksFromPlan}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'center', padding: '8px 12px', borderRadius: 6, background: A06, border: `1px solid color-mix(in srgb, ${A} 25%, transparent)`, color: A, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", marginBottom: 10 }}>
                    <ListTodo size={13} /> Aufgaben erzeugen (Bestellung + Pflanzung)
                  </button>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {project.plant_plan.map(p => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, padding: '4px 0', borderBottom: `1px solid ${BORDER}` }}>
                        <span style={{ color: FG }}>{p.name}</span>
                        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11, color: A }}>×{p.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Notes */}
              <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Notizen</div>
                  {isAdmin && !editingNotes && (
                    <button onClick={() => setEditingNotes(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 2 }}><Edit3 size={13} /></button>
                  )}
                </div>
                {editingNotes ? (
                  <div>
                    <textarea value={notesVal} onChange={e => setNotesVal(e.target.value)}
                      style={{ width: '100%', background: BG, border: `1px solid ${BORDER}`, borderRadius: 6, padding: '8px 10px', color: FG, fontSize: 13, resize: 'vertical', minHeight: 80, fontFamily: "'Geist', sans-serif", outline: 'none' }} />
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
                      <button onClick={() => { setEditingNotes(false); setNotesVal(project.notes || '') }}
                        style={{ padding: '5px 12px', borderRadius: 5, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 12 }}><X size={12} /></button>
                      <button onClick={saveNotes}
                        style={{ padding: '5px 12px', borderRadius: 5, border: 'none', background: A, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Save size={12} /> Speichern</button>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: project.notes ? FG : MUTED, lineHeight: 1.6 }}>
                    {project.notes || 'Keine Notizen. Klicke auf Bearbeiten um Notizen hinzuzufügen.'}
                  </div>
                )}
              </div>

              {/* Öffentlichkeit · BIOME (nur Admin) — steuert, was Gäste sehen */}
              {isAdmin && (
                <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Öffentlichkeit · BIOME</div>
                    <Globe size={13} color={project.is_public ? A : MUTED} />
                  </div>
                  <PubToggle on={!!project.is_public} onChange={v => updateProject(id, { is_public: v })}
                    label="Projekt öffentlich zeigen" hint="Erscheint für Gäste in der BIOME-Vorschau" />
                  {project.is_public && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14, paddingTop: 14, borderTop: `1px solid ${BORDER}` }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <div style={{ fontSize: 12, color: MUTED }}>Öffentliche Beschreibung</div>
                          {!editingPubDesc && (
                            <button onClick={() => setEditingPubDesc(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 2 }}><Edit3 size={12} /></button>
                          )}
                        </div>
                        {editingPubDesc ? (
                          <div>
                            <textarea value={pubDescVal} onChange={e => setPubDescVal(e.target.value)}
                              placeholder="Kurzer, öffentlicher Text (keine internen/sensiblen Infos)…"
                              style={{ width: '100%', background: BG, border: `1px solid ${BORDER}`, borderRadius: 6, padding: '8px 10px', color: FG, fontSize: 13, resize: 'vertical', minHeight: 70, fontFamily: "'Geist', sans-serif", outline: 'none' }} />
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
                              <button onClick={() => { setEditingPubDesc(false); setPubDescVal(project.public_description || '') }}
                                style={{ padding: '5px 12px', borderRadius: 5, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 12 }}><X size={12} /></button>
                              <button onClick={savePubDesc}
                                style={{ padding: '5px 12px', borderRadius: 5, border: 'none', background: A, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Save size={12} /> Speichern</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: 13, color: project.public_description ? FG : MUTED, lineHeight: 1.5 }}>
                            {project.public_description || 'Keine öffentliche Beschreibung.'}
                          </div>
                        )}
                      </div>
                      <PubToggle on={!!project.pub_photos} onChange={v => updateProject(id, { pub_photos: v })}
                        label="Fotos öffentlich" hint="Projektfotos für Gäste sichtbar" />
                      <PubToggle on={!!project.pub_sensors} onChange={v => updateProject(id, { pub_sensors: v })}
                        label="Sensordaten öffentlich" hint="Live-Sensorwerte für Gäste sichtbar" />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Aufgaben */}
        {tab === 'tasks' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11, color: MUTED }}>{openTasks.length} offen · {projectTasks.length} gesamt</div>
              <button onClick={() => setTaskModal({ defaults: { project_id: id, client_id: clientOfProject?.id || '' } })}
                className="lu-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 7, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                <Plus size={14} /> Aufgabe
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {projectTasks.length === 0 && (
                <div style={{ padding: 40, textAlign: 'center', color: MUTED, fontSize: 14 }}>Noch keine Aufgaben für dieses Projekt.</div>
              )}
              {projectTasks
                .sort((a, b) => (a.status === 'done' || a.status === 'archive' ? 1 : 0) - (b.status === 'done' || b.status === 'archive' ? 1 : 0))
                .map(t => {
                  const st = TASK_S[t.status]
                  const prio = TASK_P[t.priority]
                  const done = t.status === 'done' || t.status === 'archive'
                  const workerIds = [...new Set([t.owner_id, ...(t.assigned_users || [])].filter(Boolean))]
                  const workers = peopleForIds(workerIds)
                  const overdue = t.due_date && !done && t.due_date < today
                  const zr = t.start_date && t.due_date && t.start_date !== t.due_date
                    ? `${formatDate(t.start_date)} – ${formatDate(t.due_date)}`
                    : t.due_date ? `fällig ${formatDate(t.due_date)}` : t.start_date ? `ab ${formatDate(t.start_date)}` : null
                  return (
                    <div key={t.id} onClick={() => setTaskModal({ task: t })}
                      style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderLeft: `3px solid ${prio?.color || BORDER}`, borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: done ? MUTED : FG, textDecoration: t.status === 'archive' ? 'line-through' : 'none', marginBottom: 3 }}>{t.title}</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <button onClick={e => { e.stopPropagation(); const order = TASK_STATUSES.map(s => s.id); setTaskStatus(t.id, order[(order.indexOf(t.status) + 1) % order.length]) }}
                            style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: st?.color, background: st?.color + '18', border: `1px solid ${st?.color}40`, padding: '1px 7px', borderRadius: 10, cursor: 'pointer' }}>{st?.label}</button>
                          {zr && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: overdue ? DANGER : MUTED }}>{zr}{overdue ? ' · überfällig' : ''}</span>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        {workers.map(w => (
                          <Avatar key={w.id} title={w.name} initials={w.initials} color={w.color} size={24} src={avatarFor(w.id)} />
                        ))}
                      </div>
                      <button onClick={e => { e.stopPropagation(); deleteTask(t.id) }}
                        className="lu-btn-ghost" style={{ width: 28, height: 28, borderRadius: 5, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )
                })}
            </div>
          </div>
        )}

        {/* Tab: Einsätze */}
        {tab === 'jobs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {projectJobs.length === 0 && (
              <div style={{ padding: 40, textAlign: 'center', color: MUTED, fontSize: 14 }}>Noch keine Einsätze für dieses Projekt.</div>
            )}
            {projectJobs.map(job => {
              const type = JOB_TYPES.find(t => t.id === job.job_type)
              const workers = peopleForIds(job.assigned_users)
              const isUpcoming = job.date >= today
              return (
                <div key={job.id} style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderLeft: `3px solid ${type?.color || A}`, borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ minWidth: 64, textAlign: 'center' }}>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>{new Date(job.date + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'short' })}</div>
                    <div style={{ fontSize: 16, fontWeight: 400, color: isUpcoming ? A : FG }}>{new Date(job.date + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: FG, marginBottom: 2 }}>{job.title}</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {type && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: type.color }}>{type.label}</span>}
                      <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: STATUS_COLOR[job.status], background: `color-mix(in srgb, ${STATUS_COLOR[job.status]} 10%, transparent)`, padding: '1px 6px', borderRadius: 10 }}>{STATUS_LABEL[job.status]}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    {workers.map(w => (
                      <Avatar key={w.id} title={w.name} initials={w.initials} color={w.color} size={24} src={avatarFor(w.id)} />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Tab: Fotos */}
        {tab === 'photos' && (
          <div>
            {photos.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: MUTED, fontSize: 14 }}>
                <Camera size={32} style={{ marginBottom: 8, opacity: 0.3 }} />
                <div>Noch keine Fotos. Fotos werden beim Erstellen von Einsätzen hochgeladen.</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
                {photos.map(p => (
                  <div key={p.id} style={{ borderRadius: 8, overflow: 'hidden', border: `1px solid ${BORDER}`, aspectRatio: '1', background: A06 }}>
                    <SpeicherBild src={p.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      onError={e => { e.target.style.display = 'none' }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Sensoren */}
        {tab === 'sensors' && (
          <div>
            {projectSensors.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: MUTED, fontSize: 14 }}>
                <Radio size={32} style={{ marginBottom: 8, opacity: 0.3 }} />
                <div>Keine Sensoren für dieses Projekt konfiguriert.</div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                {projectSensors.map(s => {
                  const pct = s.threshold_high > 0 ? Math.min((s.value / s.threshold_high) * 100, 100) : 50
                  const statusColor = s.status === 'critical' ? DANGER : s.status === 'warning' ? WARN : OK
                  return (
                    <div key={s.id} onClick={() => navigate(`/sensors/${s.id}`)} className="lu-card lu-clickable" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: FG }}>{s.name}</div>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: statusColor, marginTop: 4 }} />
                      </div>
                      <div style={{ fontSize: 28, fontWeight: 300, color: statusColor, letterSpacing: '-0.03em', marginBottom: 8 }}>
                        {s.value}<span style={{ fontSize: 14, color: MUTED, marginLeft: 3 }}>{s.unit}</span>
                      </div>
                      <div style={{ background: A06, borderRadius: 4, height: 4, overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: statusColor, borderRadius: 4, transition: 'width 0.3s' }} />
                      </div>
                      <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginTop: 6 }}>{s.type} · {s.last_updated ? new Date(s.last_updated).toLocaleDateString('de-DE') : 'kein Update'}</div>
                    </div>
                  )
                })}
              </div>
            )}

            <AlarmVorlageCard project={project} sensoren={projectSensors} boards={boards}
              canEdit={isMitarbeiter} onSave={v => updateProject(id, { alarm_defaults: v })} />
          </div>
        )}
      </div>

      {taskModal && (
        <TaskModal
          initialTask={taskModal.task}
          defaults={taskModal.defaults}
          onSave={data => {
            if (taskModal.task) updateTask(taskModal.task.id, data)
            else createTask(data)
            setTaskModal(null)
          }}
          onClose={() => setTaskModal(null)}
        />
      )}
    </div>
  )
}

/* ─── FLÄCHEN-INFOBLATT ────────────────────────────────────────────────── */
const IB_LABEL = { fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em', width: 110, flexShrink: 0, paddingTop: 2 }
const IB_INPUT = { width: '100%', background: BG, border: `1px solid ${BORDER}`, borderRadius: 6, padding: '7px 9px', color: FG, fontSize: 12.5, fontFamily: "'Geist', sans-serif", outline: 'none', resize: 'vertical' }

function InfoblattRow({ label, children }) {
  if (!children) return null
  return (
    <div style={{ display: 'flex', gap: 10, padding: '6px 0', borderBottom: `1px dashed ${BORDER}`, fontSize: 12.5, lineHeight: 1.55 }}>
      <span style={IB_LABEL}>{label}</span>
      <span style={{ color: FG, whiteSpace: 'pre-wrap', minWidth: 0 }}>{children}</span>
    </div>
  )
}

function InfoblattCard({ project, canEdit, onSave }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})

  function startEdit() {
    setForm({
      contacts: (project.contacts || []).map(c => [c.name, c.phone, c.firma].filter(Boolean).join(' · ')).join('\n'),
      lager: project.lager || '',
      ausruestung: project.ausruestung || '',
      bilder_link: project.bilder_link || '',
      hinweise: project.hinweise || '',
    })
    setEditing(true)
  }

  function save() {
    // Kontakte: eine Zeile pro Person — "Name · Telefon · Firma"
    const contacts = form.contacts.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const [name, phone, firma] = l.split('·').map(s => s.trim())
      return { name: name || l, phone: phone || '', firma: firma || '' }
    })
    onSave({ contacts, lager: form.lager, ausruestung: form.ausruestung, bilder_link: form.bilder_link, hinweise: form.hinweise })
    setEditing(false)
  }

  const contacts = project.contacts || []
  const empty = !contacts.length && !project.lager && !project.ausruestung && !project.bilder_link && !project.hinweise

  return (
    <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          Flächen-Infoblatt{project.flaeche_code ? ` · ${project.flaeche_code}` : ''}
        </div>
        {canEdit && !editing && (
          <button onClick={startEdit} style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 2 }}><Edit3 size={13} /></button>
        )}
      </div>

      {editing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>
            <div style={{ ...IB_LABEL, width: 'auto', marginBottom: 3 }}>Ansprechpartner (je Zeile: Name · Telefon · Firma)</div>
            <textarea style={{ ...IB_INPUT, minHeight: 56 }} value={form.contacts} onChange={e => setForm(f => ({ ...f, contacts: e.target.value }))} />
          </div>
          <div>
            <div style={{ ...IB_LABEL, width: 'auto', marginBottom: 3 }}>Lager</div>
            <textarea style={{ ...IB_INPUT, minHeight: 40 }} value={form.lager} onChange={e => setForm(f => ({ ...f, lager: e.target.value }))} />
          </div>
          <div>
            <div style={{ ...IB_LABEL, width: 'auto', marginBottom: 3 }}>Ausrüstung vor Ort</div>
            <textarea style={{ ...IB_INPUT, minHeight: 40 }} value={form.ausruestung} onChange={e => setForm(f => ({ ...f, ausruestung: e.target.value }))} />
          </div>
          <div>
            <div style={{ ...IB_LABEL, width: 'auto', marginBottom: 3 }}>Foto-Doku-Link (Drive)</div>
            <input style={IB_INPUT} value={form.bilder_link} onChange={e => setForm(f => ({ ...f, bilder_link: e.target.value }))} />
          </div>
          <div>
            <div style={{ ...IB_LABEL, width: 'auto', marginBottom: 3 }}>Hinweise</div>
            <textarea style={{ ...IB_INPUT, minHeight: 56 }} value={form.hinweise} onChange={e => setForm(f => ({ ...f, hinweise: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <button onClick={() => setEditing(false)} style={{ padding: '5px 12px', borderRadius: 5, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 12 }}><X size={12} /></button>
            <button onClick={save} style={{ padding: '5px 12px', borderRadius: 5, border: 'none', background: A, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Save size={12} /> Speichern</button>
          </div>
        </div>
      ) : empty ? (
        <div style={{ fontSize: 12.5, color: MUTED }}>Noch kein Infoblatt — Ansprechpartner, Lager und Ausrüstung hier pflegen.</div>
      ) : (
        <div>
          {contacts.length > 0 && (
            <InfoblattRow label="Kontakt">
              {contacts.map((c, i) => (
                <span key={i} style={{ display: 'block' }}>
                  {c.name}
                  {c.phone && <> · <a href={`tel:${c.phone.replace(/\s/g, '')}`} style={{ color: A, textDecoration: 'none' }}>{c.phone}</a></>}
                  {c.firma && <span style={{ color: MUTED }}> · {c.firma}</span>}
                </span>
              ))}
            </InfoblattRow>
          )}
          <InfoblattRow label="Lager">{project.lager}</InfoblattRow>
          <InfoblattRow label="Ausrüstung">{project.ausruestung}</InfoblattRow>
          {project.bilder_link && (
            <InfoblattRow label="Foto-Doku">
              <a href={project.bilder_link} target="_blank" rel="noreferrer" style={{ color: A, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Drive-Ordner öffnen <ExternalLink size={11} />
              </a>
            </InfoblattRow>
          )}
          <InfoblattRow label="Hinweise">{project.hinweise}</InfoblattRow>
        </div>
      )}
    </div>
  )
}

/* ─── ZUGANGSDATEN (nur intern — RLS project_access) ───────────────────── */
function ZugangCard({ projectId }) {
  const [row, setRow] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState('')
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    sb.from('project_access').select('*').eq('project_id', projectId).maybeSingle()
      .then(({ data }) => { setRow(data); setLoaded(true) })
  }, [projectId])

  function save() {
    sb.from('project_access')
      .upsert({ project_id: projectId, zugang: val, updated_at: new Date().toISOString() }, { onConflict: 'project_id' })
      .then(({ error }) => { if (!error) setRow(r => ({ ...(r || { project_id: projectId }), zugang: val })) })
    setEditing(false)
  }

  if (!loaded) return null

  return (
    <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          <KeyRound size={11} style={{ verticalAlign: '-1px', marginRight: 5 }} />Zugang, vertraulich, nie weitergeben
        </div>
        {!editing && (
          <button onClick={() => { setVal(row?.zugang || ''); setEditing(true) }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 2 }}><Edit3 size={13} /></button>
        )}
      </div>
      {editing ? (
        <div>
          <textarea style={{ ...IB_INPUT, minHeight: 64 }} value={val} onChange={e => setVal(e.target.value)} placeholder="Codes, Schlüssel-Orte, Besonderheiten …" />
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
            <button onClick={() => setEditing(false)} style={{ padding: '5px 12px', borderRadius: 5, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 12 }}><X size={12} /></button>
            <button onClick={save} style={{ padding: '5px 12px', borderRadius: 5, border: 'none', background: A, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Save size={12} /> Speichern</button>
          </div>
        </div>
      ) : row?.zugang ? (
        revealed ? (
          <div style={{ fontSize: 12.5, color: FG, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{row.zugang}</div>
        ) : (
          <button onClick={() => setRevealed(true)}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 6, background: A06, border: `1px dashed ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif" }}>
            ••••• Zugangsdaten anzeigen (Klick) — bitte diskret behandeln
          </button>
        )
      ) : (
        <div style={{ fontSize: 12.5, color: MUTED }}>Keine Zugangsdaten hinterlegt.</div>
      )}
    </div>
  )
}

/* ── Alarmvorlage des Projekts ───────────────────────────────────────────────
 * Eine Regel für alle Sensoren des Projekts, statt jeden einzeln zu pflegen.
 * Sensoren mit eigener Regel bleiben unberührt — das steht auch dran, sonst
 * wundert sich jemand, warum seine Änderung dort nicht ankommt.            */
function AlarmVorlageCard({ project, sensoren, boards, canEdit, onSave }) {
  const gespeicherteVorlage = project?.alarm_defaults || {}
  const hatVorlage = Object.keys(gespeicherteVorlage).length > 0
  // Einheit der Vorlage: die häufigste unter den Sensoren des Projekts —
  // eine Vorlage über verschiedene Messgrößen hinweg ergibt sonst Unsinn.
  const einheiten = [...new Set((sensoren || []).map(s => s.unit).filter(Boolean))]
  const referenz = (sensoren || [])[0] || {}
  const leer = { threshold_low: null, threshold_high: null, alarm_config: { modus: 'eigen', ...gespeicherteVorlage } }

  const [form, setForm] = useState(alarmRegel(leer))
  const [gespeichert, setGespeichert] = useState(false)
  useEffect(() => {
    setForm(alarmRegel({ threshold_low: null, threshold_high: null, alarm_config: { modus: 'eigen', ...(project?.alarm_defaults || {}) } }))
    setGespeichert(false)
  }, [project?.id, JSON.stringify(project?.alarm_defaults)]) // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = JSON.stringify(form) !== JSON.stringify(alarmRegel(leer))
  const folgen = (sensoren || []).filter(s => regelHerkunft(s) === 'projekt')
  const eigene = (sensoren || []).length - folgen.length

  if (!sensoren?.length) return null

  return (
    <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 18, marginTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          <Bell size={11} style={{ verticalAlign: '-1px', marginRight: 5 }} />Alarmvorlage
        </div>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>
          gilt für {folgen.length} von {sensoren.length} Sensoren{eigene > 0 ? ` · ${eigene} mit eigener Regel` : ''}
        </div>
      </div>
      <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.6, marginBottom: 14 }}>
        {hatVorlage
          ? 'Änderungen hier wirken sofort auf alle Sensoren, die dieser Vorlage folgen.'
          : 'Noch keine Vorlage: die Sensoren rechnen mit ihren eigenen Schwellwerten. Sobald hier etwas steht, gilt es für alle Sensoren ohne eigene Regel.'}
        {einheiten.length > 1 && (
          <> <b style={{ color: WARN }}>Achtung:</b> dieses Projekt mischt Messgrößen ({einheiten.join(', ')}) — eine gemeinsame Vorlage passt dann selten. Besser einzelne Regeln am Sensor.</>
        )}
      </div>

      <AlarmFelder form={form} onSet={(k, v) => { setForm(f => ({ ...f, [k]: v })); setGespeichert(false) }}
        disabled={!canEdit} boards={boards} unit={einheiten.length === 1 ? einheiten[0] : (referenz.unit || '')} isMobile={false} />

      {canEdit
        ? <SpeichernLeiste dirty={dirty} gespeichert={gespeichert}
            onSpeichern={() => { onSave(regelFelder(form)); setGespeichert(true) }}
            onVerwerfen={() => setForm(alarmRegel(leer))} />
        : <div style={{ marginTop: 14, fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>Nur das LUMA-Team kann die Vorlage ändern.</div>}
    </div>
  )
}
