import { useState, useEffect, useRef } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useOps } from '../context/OpsContext.jsx'
import { A, SURFACE, BORDER, FG, MUTED, OK, DANGER, INFO, CARD, ELEV, RADIUS, TEXT } from '../lib/theme.js'
import { Seite, PageHeader, Button, Tabs, Chips, EmptyState, ListeLaedt, Badge, Avatar, MONO } from '../components/ui.jsx'
import { JOB_TYPES } from '../data/seed.js'
import { peopleForIds, avatarFor } from '../lib/people.js'
import { formatDate, isoToday } from '../lib/storage.js'
import JobModal from '../components/JobModal.jsx'
import EinsatzAbschliessen from '../components/EinsatzAbschliessen.jsx'
import { useBreakpoint } from '../lib/useBreakpoint.js'
import { Plus, Repeat, Trash2, CheckCircle2, Archive, RotateCcw, Check, MapPin, CalendarDays, MoreHorizontal, Play, Undo2 } from 'lucide-react'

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
                onAbschliessen={() => setAbschluss(job)}
                onStatus={status => setJobStatus(job.id, status)}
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
              hint="Hier stehen Einsätze, die sich von selbst wiederholen, zum Beispiel die Pflege alle vier Wochen. Du legst einen an, indem du bei einem neuen Einsatz unter „Mehr Angaben“ die Wiederholung wählst."
              action={<Button icon={Plus} onClick={() => { setEditJob(null); setModal({ date: today, mehr: true }) }}>Einsatz anlegen</Button>} />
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
          mehrAngabenOffen={!!modal.mehr}
          onSave={handleSave}
          onClose={() => { setModal(null); setEditJob(null) }}
        />
      )}
    </Seite>
  )
}

/* ─── Zeilenmenü: selten Gebrauchtes hinter „Mehr“ ─────────────────────── */
function ZeilenMenue({ eintraege }) {
  const [offen, setOffen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!offen) return
    const klick = e => { if (!ref.current?.contains(e.target)) setOffen(false) }
    const taste = e => { if (e.key === 'Escape') setOffen(false) }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => { document.removeEventListener('mousedown', klick); document.removeEventListener('keydown', taste) }
  }, [offen])
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
      <button type="button" onClick={() => setOffen(o => !o)} aria-label="Weitere Aktionen" title="Weitere Aktionen" aria-haspopup="menu" aria-expanded={offen}
        className="lu-btn-ghost lu-tap-icon"
        style={{ width: 32, height: 32, borderRadius: RADIUS.md, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <MoreHorizontal size={15} />
      </button>
      {offen && (
        <div role="menu" style={{ position: 'absolute', right: 0, top: 'calc(100% + 4px)', zIndex: 50, minWidth: 200, padding: 4, background: CARD, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md, boxShadow: ELEV[2] }}>
          {eintraege.filter(Boolean).map(({ label, icon: Icon, onClick, gefahr }) => (
            <button key={label} type="button" role="menuitem" className="lu-option lu-tap"
              onClick={() => { setOffen(false); onClick() }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 10px', background: 'transparent', border: 'none', borderRadius: RADIUS.sm, cursor: 'pointer', color: gefahr ? DANGER : FG, fontSize: TEXT.base, textAlign: 'left', whiteSpace: 'nowrap' }}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ─── JOB ROW ─────────────────────────────────────────────────────────────
   Ein Klick auf die Zeile öffnet den Einsatz. Rechts steht ein beschrifteter
   Knopf, der sagt, was als Nächstes geht („Abschließen“) oder was gilt
   („Erledigt“). Löschen, Archiv und „Läuft gerade“ liegen im Menü „Mehr“. */
function JobRow({ job, projects, vehicles = [], gangId, today, isMobile, onAbschliessen, onStatus, onEdit, onDelete, onArchive, onRestore }) {
  const type      = JOB_TYPES.find(t => t.id === job.job_type)
  const project   = projects.find(p => p.id === job.project_id)
  const assignees = peopleForIds(job.assigned_users)
  const vehicle   = vehicles.find(v => v.id === job.vehicle_id)
  const isToday   = job.date === today
  const isArchived = job.status === 'archived'
  const isDone    = job.status === 'done' || isArchived
  const offen     = job.status === 'planned' || job.status === 'in_progress'
  const navigate  = useNavigate()
  const farbe     = job.color || type?.color || A

  const halt = fn => e => { e.stopPropagation(); fn() }

  // Pflege-Einsatz aus dem Leistungsverzeichnis → Abschluss in der Pflege
  // (Aufgaben, Stunden, Material), sonst der Abschluss mit Stunden je Person.
  const zustand = offen ? (
    <Button variant="subtle" size="sm" icon={Check} data-test="einsatz-abschliessen"
      title={gangId ? 'Aufgaben, Stunden und Material erfassen' : 'Stunden buchen und als erledigt markieren'}
      onClick={halt(() => gangId ? navigate(`/pflege?abschluss=${gangId}`) : onAbschliessen())}>
      Abschließen
    </Button>
  ) : job.status === 'done' ? (
    <Button variant="ghost" size="sm" icon={CheckCircle2} aria-pressed="true" data-test="einsatz-erledigt"
      title="Erledigt. Klicken, um den Einsatz wieder zu öffnen." style={{ color: OK }}
      onClick={halt(() => { if (window.confirm(`Einsatz „${job.title}“ wieder öffnen? Gebuchte Stunden bleiben bestehen.`)) onStatus('planned') })}>
      Erledigt
    </Button>
  ) : isArchived ? (
    <Button variant="ghost" size="sm" icon={RotateCcw} title="Aus dem Archiv zurückholen" onClick={halt(onRestore)}>
      Zurückholen
    </Button>
  ) : null

  // „Geplant“ ist der Normalfall und braucht kein Schild.
  const schild = job.status === 'in_progress' || job.status === 'cancelled'
    ? <Badge color={STATUS_COLORS[job.status]}>{STATUS_LABELS[job.status]}</Badge> : null

  const menue = (
    <ZeilenMenue eintraege={[
      job.status === 'planned' && { label: 'Läuft gerade', icon: Play, onClick: () => onStatus('in_progress') },
      job.status === 'in_progress' && { label: 'Doch noch nicht begonnen', icon: Undo2, onClick: () => onStatus('planned') },
      job.status === 'done' && { label: 'Ins Archiv legen', icon: Archive, onClick: onArchive },
      { label: 'Löschen', icon: Trash2, onClick: onDelete, gefahr: true },
    ]} />
  )

  // Der Titel ist ein echter Knopf, damit die Zeile auch mit der Tastatur aufgeht.
  const titel = (
    <button type="button" onClick={halt(onEdit)} title="Einsatz öffnen"
      style={{
        display: 'block', width: '100%', padding: 0, background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
        fontSize: isMobile ? 14 : 13, fontWeight: isMobile ? 600 : 500, color: isDone ? MUTED : FG,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
      {job.title}
    </button>
  )

  const zeile = {
    className: 'lu-card lu-row-click', onClick: onEdit, 'data-test': 'einsatz-zeile',
  }

  if (isMobile) {
    // ── Handy: Karte mit zwei Zeilen ──────────────────────────────────────
    return (
      <div {...zeile} style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderLeft: `3px solid ${farbe}`, padding: '10px 12px' }}>
        {titel}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
          <span style={{ fontFamily: MONO, fontSize: 11, color: isToday ? A : MUTED, fontWeight: isToday ? 700 : 400, flexShrink: 0 }}>
            {isToday ? 'Heute' : formatDate(job.date)}{job.start_time ? ` ${job.start_time.slice(0, 5)}` : ''}
          </span>
          {project && <span style={{ fontSize: 12, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{project.name}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
            {assignees.slice(0, 4).map(u => (
              <Avatar key={u.id} title={u.name} initials={u.initials} color={u.color} size={22} src={avatarFor(u.id)} />
            ))}
            {assignees.length > 4 && <span style={{ fontSize: 11, color: MUTED, alignSelf: 'center' }}>+{assignees.length - 4}</span>}
          </div>
          {schild}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>{zustand}{menue}</div>
        </div>
      </div>
    )
  }

  // ── Rechner: eine Zeile ──────────────────────────────────────────────────
  return (
    <div {...zeile} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px 10px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderLeft: `3px solid ${farbe}` }}>

      <div style={{ minWidth: 72, fontFamily: MONO, fontSize: 11, color: isToday ? A : MUTED, fontWeight: isToday ? 700 : 400 }}>
        {isToday ? 'Heute' : formatDate(job.date)}
        {job.start_time && (
          <div style={{ fontSize: 10, color: MUTED, fontWeight: 400, marginTop: 2 }}>
            {job.start_time.slice(0, 5)}{job.end_time ? `–${job.end_time.slice(0, 5)}` : ''}
          </div>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        {titel}
        <div style={{ display: 'flex', gap: 8, marginTop: 2, flexWrap: 'wrap', alignItems: 'center', fontSize: 11, color: MUTED }}>
          {project && <span>{project.name}</span>}
          {vehicle  && <span>· {vehicle.name}</span>}
          {job.duration && DURATION_LABEL[job.duration] && <span>· {DURATION_LABEL[job.duration]}</span>}
          {job.location && <span>· <MapPin size={10} style={{ verticalAlign: '-1px' }} /> {job.location.split(',')[0]}</span>}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
        {assignees.slice(0, 5).map(u => (
          <Avatar key={u.id} title={u.name} initials={u.initials} color={u.color} size={24} src={avatarFor(u.id)} />
        ))}
        {assignees.length > 5 && <span style={{ fontSize: 11, color: MUTED, alignSelf: 'center' }}>+{assignees.length - 5}</span>}
      </div>

      {schild}
      <div style={{ minWidth: 124, display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>{zustand}</div>
      {menue}
    </div>
  )
}
