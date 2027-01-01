import { useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useOps } from '../context/OpsContext.jsx'
import { A, SURFACE, BORDER, FG, MUTED, OK, DANGER, INFO } from '../lib/theme.js'
import { Seite, PageHeader, Button, Tabs, Chips, EmptyState, ListeLaedt, Badge, Avatar } from '../components/ui.jsx'
import { JOB_TYPES } from '../data/seed.js'
import { peopleForIds, avatarFor } from '../lib/people.js'
import { formatDate, isoToday } from '../lib/storage.js'
import JobModal from '../components/JobModal.jsx'
import EinsatzAbschliessen from '../components/EinsatzAbschliessen.jsx'
import { useBreakpoint } from '../lib/useBreakpoint.js'
import { Plus, Repeat, Trash2, CheckCircle2, Circle, Pencil, ChevronRight, Archive, RotateCcw, Check, MapPin, CalendarDays } from 'lucide-react'

const STATUS_COLORS  = { planned: INFO, in_progress: A, done: OK, cancelled: MUTED, archived: MUTED }
const STATUS_LABELS  = { planned: 'Geplant', in_progress: 'Läuft', done: 'Erledigt', cancelled: 'Abgesagt', archived: 'Archiv' }
const DURATION_LABEL = { full: 'Ganztags', half_am: 'Vormittag', half_pm: 'Nachmittag' }

export default function JobsPage() {
  const { jobs, archivedJobs, recurring, projects, vehicles, tasks, loading, createJob, updateJob, deleteJob, setJobStatus, archiveJob, restoreJob, createRecurring, deleteRecurring } = useOps()
  const [searchParams, setSearchParams] = useSearchParams()
  const [modal, setModal]   = useState(null)
  const [editJob, setEditJob] = useState(null)
  const [tab, setTab]       = useState(() => searchParams.get('tab') === 'recurring' ? 'recurring' : 'jobs')
  const [filter, setFilter] = useState('all')
  const [abschluss, setAbschluss] = useState(null)   // Einsatz im Abschluss-Dialog

  // Deep-Link: /jobs?open=<id> öffnet den Einsatz direkt
  useEffect(() => {
    const openId = searchParams.get('open')
    if (!openId || jobs.length === 0) return
    const job = [...jobs, ...archivedJobs].find(j => j.id === openId)
    if (job) { setEditJob(job); setModal({ job }) }
    searchParams.delete('open')
    setSearchParams(searchParams, { replace: true })
  }, [searchParams, jobs.length])
  const today = isoToday()
  const bp = useBreakpoint()
  const isMobile = bp === 'xs' || bp === 'sm'

  function handleSave(result) {
    if (result.type === 'job') {
      if (editJob) updateJob(editJob.id, result.data)
      else createJob(result.data)
    } else {
      createRecurring(result.data)
    }
    setModal(null)
    setEditJob(null)
  }

  // Archivierte Einsätze erscheinen nur im Archiv-Filter, sonst nirgends
  const filteredJobs = (filter === 'archived' ? archivedJobs : jobs)
    .filter(j => filter === 'all' || filter === 'archived' || j.status === filter)
    .sort((a, b) => a.date.localeCompare(b.date))

  // Ein Hauptknopf je Bildschirm: ist die gezeigte Liste leer, trägt ihn der Leerzustand.
  const ohneAlles = !loading && (tab === 'jobs' ? jobs.length === 0 && filter === 'all' : recurring.length === 0)

  return (
    <Seite isMobile={isMobile}>

      {/* ── Header ── */}
      <PageHeader
        title="Einsätze"
        isMobile={isMobile}
        actions={ohneAlles ? null : (
          <Button icon={Plus} onClick={() => { setEditJob(null); setModal({ date: today }) }}>
            {isMobile ? 'Neu' : 'Neuer Einsatz'}
          </Button>
        )}
      />

      {/* ── Tabs ── */}
      <Tabs
        tabs={loading
          ? [['jobs', 'Einsätze'], ['recurring', 'Wiederkehrend']]
          : [['jobs', `Einsätze (${jobs.length})`], ['recurring', `Wiederkehrend (${recurring.length})`]]}
        active={tab}
        onChange={setTab}
        isMobile={isMobile}
      />

      {/* ── Jobs List ── */}
      {tab === 'jobs' && (
        <>
          {/* Filter chips */}
          <Chips
            options={[
              ['all', 'Alle'],
              ['planned', 'Geplant'],
              ['in_progress', 'Läuft'],
              ['done', 'Erledigt'],
              ['cancelled', 'Abgesagt'],
              ['archived', 'Archiv'],
            ]}
            value={filter}
            onChange={setFilter}
            colors={STATUS_COLORS}
            style={{ marginBottom: 14, overflowX: isMobile ? 'auto' : 'visible', paddingBottom: 2 }}
          />

          {/* Job rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {loading && filteredJobs.length === 0 && <ListeLaedt />}
            {!loading && filteredJobs.length === 0 && (filter !== 'all' ? (
              <EmptyState icon={CalendarDays} title="Nichts in dieser Auswahl"
                hint="Mit diesem Filter gibt es gerade keinen Einsatz."
                action={<Button variant="ghost" onClick={() => setFilter('all')}>Alle Einsätze zeigen</Button>} />
            ) : (
              <EmptyState icon={CalendarDays} title="Noch keine Einsätze"
                hint="Hier stehen alle geplanten und erledigten Einsätze der Reihe nach. Der erste entsteht, sobald du einen Termin für ein Projekt anlegst."
                action={<Button icon={Plus} onClick={() => { setEditJob(null); setModal({ date: today }) }}>Ersten Einsatz anlegen</Button>} />
            ))}
            {filteredJobs.map(job => (
              <JobRow
                key={job.id}
                job={job}
                projects={projects}
                vehicles={vehicles}
                gangId={tasks.find(t => t.job_id === job.id && t.gang_id)?.gang_id || null}
                today={today}
                isMobile={isMobile}
                onToggleStatus={() => {
                  // Der Schritt nach „erledigt" führt über den Abschluss-Dialog,
                  // damit die Zeit am Einsatz gebucht wird.
                  if (job.status === 'done') setJobStatus(job.id, 'planned')
                  else if (job.status === 'planned') setJobStatus(job.id, 'in_progress')
                  else setAbschluss(job)
                }}
                onEdit={() => { setEditJob(job); setModal({ job }) }}
                onDelete={() => { if (window.confirm(`Einsatz „${job.title}“ löschen?`)) deleteJob(job.id) }}
                onArchive={() => archiveJob(job.id)}
                onRestore={() => restoreJob(job.id)}
              />
            ))}
          </div>
        </>
      )}

      {/* ── Recurring ── */}
      {tab === 'recurring' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {recurring.length === 0 && (
            <EmptyState icon={Repeat} title="Noch keine wiederkehrenden Einsätze"
              hint="Hier stehen Einsätze, die sich von selbst wiederholen, zum Beispiel die Pflege alle vier Wochen. Du legst einen an, indem du bei einem neuen Einsatz „wiederkehrend“ wählst."
              action={<Button icon={Plus} onClick={() => { setEditJob(null); setModal({ date: today }) }}>Einsatz anlegen</Button>} />
          )}
          {recurring.map(r => {
            const type      = JOB_TYPES.find(t => t.id === r.job_type)
            const project   = projects.find(p => p.id === r.project_id)
            const assignees = peopleForIds(r.assigned_users)
            const daysUntil = Math.ceil((new Date(r.next_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000)
            return (
              <div key={r.id} style={{ padding: '14px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, borderLeft: `3px solid ${type?.color || A}` }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <Repeat size={13} color={type?.color || A} />
                      <span style={{ fontSize: 14, fontWeight: 600, color: FG }}>{r.title}</span>
                    </div>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: type?.color, marginBottom: 3 }}>
                      {project?.name} · alle {r.interval_days} Tage
                    </div>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: daysUntil < 0 ? DANGER : daysUntil === 0 ? A : MUTED }}>
                      Nächster: {formatDate(r.next_date)}&nbsp;
                      {daysUntil < 0 ? `(${Math.abs(daysUntil)}d überfällig)` : daysUntil === 0 ? '(heute)' : `(in ${daysUntil}d)`}
                    </div>
                  </div>
                  <button onClick={() => { if (window.confirm('Diesen Serientermin löschen?')) deleteRecurring(r.id) }} aria-label="Serientermin löschen" title="Serientermin löschen" className="lu-btn-danger lu-tap-icon" style={{ width: 32, height: 32, borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {assignees.map(u => (
                    <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 12, background: `${u.color}18`, border: `1px solid ${u.color}30` }}>
                      <Avatar initials={u.initials} color={u.color} size={14} src={avatarFor(u.id)} />
                      <span style={{ fontSize: 11, color: u.color }}>{u.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {abschluss && <EinsatzAbschliessen job={abschluss} onClose={() => setAbschluss(null)} />}
      {modal && (
        <JobModal
          initialDate={modal.date}
          initialJob={editJob}
          onSave={handleSave}
          onClose={() => { setModal(null); setEditJob(null) }}
        />
      )}
    </Seite>
  )
}

/* ─── JOB ROW ───────────────────────────────────────────────────────────── */
function JobRow({ job, projects, vehicles = [], gangId, today, isMobile, onToggleStatus, onEdit, onDelete, onArchive, onRestore }) {
  const type      = JOB_TYPES.find(t => t.id === job.job_type)
  const project   = projects.find(p => p.id === job.project_id)
  const assignees = peopleForIds(job.assigned_users)
  const vehicle   = vehicles.find(v => v.id === job.vehicle_id)
  const isToday   = job.date === today
  const isArchived = job.status === 'archived'
  const isDone    = job.status === 'done' || isArchived

  // Fertiggestellt → per Bestätigung ins Archiv; archiviert → wiederherstellen
  // Pflege-Einsatz aus dem LV → Abschluss-Dialog im Pflege-Tab (Checkliste,
  // Stunden je Teilnehmer, Material) statt bloßem Status-Umschalten.
  const navigate = useNavigate()
  const abschlussBtn = gangId && !isDone ? (
    <button onClick={e => { e.stopPropagation(); navigate(`/pflege?abschluss=${gangId}`) }}
      title="Einsatz abschließen: Aufgaben, Stunden und Material erfassen" className="lu-btn-ghost lu-tap"
      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, background: `color-mix(in srgb, ${OK} 10%, transparent)`, border: `1px solid color-mix(in srgb, ${OK} 30%, transparent)`, color: OK, cursor: 'pointer', fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap' }}>
      <Check size={12} /> Abschließen
    </button>
  ) : null

  const confirmBtn = job.status === 'done' ? (
    <button onClick={e => { e.stopPropagation(); onArchive() }} title="Einsatz bestätigen und ins Archiv legen" className="lu-btn-ghost lu-tap"
      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, background: `color-mix(in srgb, ${OK} 10%, transparent)`, border: `1px solid color-mix(in srgb, ${OK} 30%, transparent)`, color: OK, cursor: 'pointer', fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap' }}>
      <Archive size={12} /> Bestätigen
    </button>
  ) : isArchived ? (
    <button onClick={e => { e.stopPropagation(); onRestore() }} title="Aus dem Archiv zurückholen" className="lu-btn-ghost lu-tap"
      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap' }}>
      <RotateCcw size={12} /> Zurückholen
    </button>
  ) : null

  if (isMobile) {
    // ── MOBILE LAYOUT: 2-row card ──────────────────────────────────────────
    return (
      <div className="lu-card" style={{
        background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14,
        borderLeft: `3px solid ${type?.color || A}`,
        overflow: 'hidden',
      }}>
        {/* Top row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px 6px' }}>
          {/* Status toggle */}
          <button
            onClick={e => { e.stopPropagation(); onToggleStatus() }}
            aria-label="Status weiterschalten" className="lu-tap-icon"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: STATUS_COLORS[job.status], flexShrink: 0, padding: 0, display: 'flex', alignItems: 'center' }}>
            {isDone ? <CheckCircle2 size={20} /> : <Circle size={20} />}
          </button>

          {/* Title */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: 14, fontWeight: 600, color: isDone ? MUTED : FG,
              textDecoration: isDone ? 'line-through' : 'none',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {job.title}
            </div>
          </div>

          {/* Edit tap target */}
          <button onClick={onEdit} aria-label="Einsatz öffnen" className="lu-tap-icon" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: MUTED, padding: '4px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Bottom meta row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px 11px 42px', flexWrap: 'wrap' }}>
          {/* Date */}
          <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: isToday ? A : MUTED, fontWeight: isToday ? 700 : 400, flexShrink: 0 }}>
            {isToday ? '● Heute' : formatDate(job.date)}
          </span>

          {project && (
            <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: type?.color, flexShrink: 0 }}>
              {project.name}
            </span>
          )}

          {/* Status badge */}
          <Badge color={STATUS_COLORS[job.status]}>{STATUS_LABELS[job.status]}</Badge>

          {abschlussBtn}
          {confirmBtn}

          {/* Assignee avatars */}
          <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
            {assignees.slice(0, 4).map(u => (
              <Avatar key={u.id} title={u.name} initials={u.initials} color={u.color} size={20} src={avatarFor(u.id)} style={{ border: `1.5px solid ${SURFACE}` }} />
            ))}
            {assignees.length > 4 && (
              <div style={{ width: 20, height: 20, borderRadius: '50%', background: BORDER, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: 8, color: MUTED }}>+{assignees.length - 4}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── DESKTOP LAYOUT: horizontal row ───────────────────────────────────────
  return (
    <div className="lu-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 6, borderLeft: `3px solid ${type?.color || A}` }}>

      {/* Status toggle */}
      <button onClick={onToggleStatus}
        style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: STATUS_COLORS[job.status], flexShrink: 0, display: 'flex', alignItems: 'center' }}>
        {isDone ? <CheckCircle2 size={18} /> : <Circle size={18} />}
      </button>

      {/* Date */}
      <div style={{ minWidth: 72, fontFamily: "'Geist Mono', monospace", fontSize: 11, color: isToday ? A : MUTED, fontWeight: isToday ? 700 : 400 }}>
        {isToday ? 'Heute' : formatDate(job.date)}
      </div>

      {/* Time */}
      {job.start_time && (
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, minWidth: 80, flexShrink: 0 }}>
          {job.start_time}{job.end_time ? `–${job.end_time}` : ''}
        </div>
      )}

      {/* Main info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: isDone ? MUTED : FG, textDecoration: isDone ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {job.title}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 2, flexWrap: 'wrap', alignItems: 'center' }}>
          {project && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: type?.color }}>{project.name}</span>}
          {vehicle  && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>· {vehicle.name}</span>}
          {job.duration && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>· {DURATION_LABEL[job.duration]}</span>}
          {job.location && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>· <MapPin size={10} style={{ verticalAlign: '-1px' }} /> {job.location.split(',')[0]}</span>}
        </div>
      </div>

      {/* Assignees */}
      <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
        {assignees.slice(0, 5).map(u => (
          <Avatar key={u.id} title={u.name} initials={u.initials} color={u.color} size={24} src={avatarFor(u.id)} />
        ))}
        {assignees.length > 5 && (
          <div style={{ width: 24, height: 24, borderRadius: '50%', background: BORDER, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: 9, color: MUTED }}>+{assignees.length - 5}</span>
          </div>
        )}
      </div>

      {/* Status badge */}
      <Badge color={STATUS_COLORS[job.status]}>{STATUS_LABELS[job.status]}</Badge>

      {confirmBtn}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        <button onClick={onEdit} title="Bearbeiten" className="lu-btn-ghost" style={{ width: 28, height: 28, borderRadius: 5, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Pencil size={12} />
        </button>
        <button onClick={onDelete} title="Löschen" className="lu-btn-danger" style={{ width: 28, height: 28, borderRadius: 5, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  )
}
