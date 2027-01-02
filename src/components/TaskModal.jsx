import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { X, MapPin, CalendarPlus, ExternalLink, CheckSquare, Square, Plus, Archive, ArchiveRestore, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import { TASK_STATUSES, TASK_ARCHIV, TASK_PRIORITIES, TASK_EFFORTS, TASK_TYPES } from '../data/seed.js'
import { statusKennung } from '../lib/aufgabenStatus.js'
import { findPerson } from '../lib/people.js'
import PeoplePicker from './PeoplePicker.jsx'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useTime } from '../context/TimeContext.jsx'
import { genId, isoToday } from '../lib/storage.js'
import TaskPhotos from './TaskPhotos.jsx'
import TaskFiles from './TaskFiles.jsx'
import { A, SURFACE, BORDER, FG, MUTED, CARD, A06, A08, RADIUS, TEXT } from '../lib/theme.js'
import { Modal, ModalActions, INPUT_STYLE, LABEL_STYLE, DateInput } from './ui.jsx'

/* ─── Pill selector (single choice from a coloured list) ───────────────────── */
function PillSelect({ options, value, onChange, allowNull = false }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map(o => {
        const active = value === o.id
        return (
          <button key={o.id} type="button" aria-pressed={active} className="lu-tap" onClick={() => onChange(allowNull && active ? null : o.id)}
            style={{ padding: '5px 12px', borderRadius: 20, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif",
              display: 'inline-flex', alignItems: 'center', gap: 6,
              background: active ? 'var(--luma-surface-2)' : 'transparent', border: `1px solid ${active ? 'var(--luma-border-strong)' : BORDER}`,
              color: active ? 'var(--luma-fg)' : MUTED, fontWeight: active ? 600 : 400 }}>
            {/* Die Farbe trägt ein Punkt, der Text bleibt lesbar (helles Gelb auf Weiß war es nicht). */}
            {active && <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: o.color, flexShrink: 0 }} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/* ─── Tag input (material / tools) ─────────────────────────────────────────── */
function TagInput({ id, tags, onChange, placeholder, historyKey }) {
  const [input, setInput] = useState('')
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(historyKey) || '[]') } catch { return [] }
  })
  function add(val) {
    const t = val.trim()
    if (!t || tags.includes(t)) { setInput(''); return }
    onChange([...tags, t])
    const next = [t, ...history.filter(x => x !== t)].slice(0, 60)
    setHistory(next); localStorage.setItem(historyKey, JSON.stringify(next)); setInput('')
  }
  function onKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); add(input) }
    else if (e.key === 'Backspace' && !input && tags.length) onChange(tags.slice(0, -1))
  }
  function onInput(e) {
    const val = e.target.value
    if (val.includes(',')) val.split(',').forEach(p => p.trim() && add(p.trim()))
    else setInput(val)
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '7px 10px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 6, cursor: 'text', minHeight: 42 }}
      onClick={() => document.getElementById(id)?.focus()}>
      {tags.map((t, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 12, background: A08, border: `1px solid color-mix(in srgb, ${A} 19%, transparent)`, fontSize: 12, color: FG, flexShrink: 0 }}>
          {t}
          <button type="button" onClick={e => { e.stopPropagation(); onChange(tags.filter((_, j) => j !== i)) }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 0, display: 'flex', alignItems: 'center', lineHeight: 1 }}>
            <X size={10} />
          </button>
        </span>
      ))}
      <input id={id} list={`${id}-history`} value={input} onChange={onInput} onKeyDown={onKey}
        onBlur={() => input.trim() && add(input)} placeholder={tags.length === 0 ? placeholder : ''}
        style={{ border: 'none', background: 'transparent', outline: 'none', color: FG, fontFamily: "'Geist', sans-serif", fontSize: 13, flexGrow: 1, minWidth: 90, padding: '2px' }} />
      <datalist id={`${id}-history`}>
        {history.filter(t => !tags.includes(t)).map(t => <option key={t} value={t} />)}
      </datalist>
    </div>
  )
}

/* Wie viele der freiwilligen Angaben (alles außer Titel, Verantwortlich, fällig am)
   sind ausgefüllt? Bereich und der daraus übernommene Kunde zählen nicht mit:
   der Bereich steht schon in der Kopfzeile des Dialogs. */
function zaehleMehrAngaben(t) {
  if (!t) return 0
  const voll = v => (Array.isArray(v) ? v.length > 0 : !!v)
  let n = ['task_type', 'project_id', 'effort', 'start_date', 'location', 'description', 'summary', 'job_id',
    'assigned_users', 'material', 'tools', 'checklist'].filter(k => voll(t[k])).length
  if (t.client_id && !t.board_id && !t.project_id) n++
  if (t.priority && t.priority !== 'medium') n++
  if (['waiting', 'archive'].includes(statusKennung(t.status))) n++
  return n
}

export default function TaskModal({ initialTask, defaults, onSave, onClose }) {
  const { projects, clients, jobs, boards, people, createJob, updateTask, setTaskStatus, deleteTask, purgeTask } = useOps()
  const { user, myTeamId } = useAuth()
  const { entries, logTime } = useTime()
  const navigate = useNavigate()
  const editing = !!initialTask

  const taskEntries = editing ? (entries || []).filter(e => e.task_id === initialTask.id) : []
  const loggedHours = taskEntries.reduce((s, e) => s + Number(e.hours || 0), 0)
  const [timeForm, setTimeForm] = useState({ user_id: myTeamId || '', hours: '', date: isoToday(), description: '' })
  function addTime() {
    if (!timeForm.hours || Number(timeForm.hours) <= 0) return
    logTime({ user_id: timeForm.user_id, project_id: form.project_id || null, task_id: initialTask.id, date: timeForm.date, hours: Number(timeForm.hours), description: timeForm.description })
    setTimeForm(f => ({ ...f, hours: '', description: '' }))
  }

  const [form, setForm] = useState({
    title:          initialTask?.title || '',
    description:    initialTask?.description || '',
    board_id:       initialTask?.board_id || defaults?.board_id || '',
    status:         statusKennung(initialTask?.status || defaults?.status),
    priority:       initialTask?.priority || 'medium',
    effort:         initialTask?.effort || null,
    task_type:      initialTask?.task_type || '',
    client_id:      initialTask?.client_id || defaults?.client_id || '',
    project_id:     initialTask?.project_id || defaults?.project_id || '',
    job_id:         initialTask?.job_id || '',
    owner_id:       initialTask?.owner_id || defaults?.owner_id || '',
    assigned_users: initialTask?.assigned_users || [],
    start_date:     initialTask?.start_date || '',
    due_date:       initialTask?.due_date || '',
    location:       initialTask?.location || '',
    lat:            initialTask?.lat ?? null,
    lng:            initialTask?.lng ?? null,
    material:       initialTask?.material || [],
    tools:          initialTask?.tools || [],
    checklist:      initialTask?.checklist || [],
    summary:        initialTask?.summary || '',
  })
  const [checkInput, setCheckInput] = useState('')

  // „Mehr Angaben“: zu beim Anlegen; offen, wenn die Aufgabe dort schon etwas trägt.
  const [mehr, setMehr] = useState(() => editing && (zaehleMehrAngaben(initialTask) > 0 || taskEntries.length > 0))
  const mehrAnzahl = zaehleMehrAngaben(form)
  // Drei Zustände. Beim Anlegen ohne „Erledigt“ (das wäre eine Aufgabe, die es nie gab).
  // Eine archivierte Aufgabe zeigt zusätzlich „Archiv“, damit ihr Stand zu sehen ist.
  const statusAuswahl = [
    ...(editing ? TASK_STATUSES : TASK_STATUSES.filter(s => s.id !== 'done' || s.id === form.status)),
    ...(form.status === 'archive' ? [TASK_ARCHIV] : []),
  ]

  function addCheckItem(text) {
    const t = text.trim()
    if (!t) return
    setForm(f => ({ ...f, checklist: [...f.checklist, { id: genId(), text: t, done: false }] }))
    setCheckInput('')
  }
  function toggleCheckItem(cid) {
    setForm(f => ({ ...f, checklist: f.checklist.map(i => i.id === cid ? { ...i, done: !i.done } : i) }))
  }
  function removeCheckItem(cid) {
    setForm(f => ({ ...f, checklist: f.checklist.filter(i => i.id !== cid) }))
  }
  const checkDone = form.checklist.filter(i => i.done).length

  // Location autocomplete (Nominatim, wie bei Einsätzen)
  const [locSuggestions, setLocSuggestions] = useState([])
  const [locOpen, setLocOpen] = useState(false)
  const locRef = useRef(null)
  const locDebounce = useRef(null)
  useEffect(() => {
    if (!locOpen) return
    const h = e => { if (!locRef.current?.contains(e.target)) setLocOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [locOpen])
  function handleLocationChange(val) {
    setForm(f => ({ ...f, location: val }))
    clearTimeout(locDebounce.current)
    if (val.length < 3) { setLocSuggestions([]); setLocOpen(false); return }
    locDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(val)}&format=json&addressdetails=1&limit=5&countrycodes=de`, { headers: { 'Accept-Language': 'de' } })
        const data = await res.json()
        setLocSuggestions(data); setLocOpen(data.length > 0)
      } catch { /* offline */ }
    }, 350)
  }
  function selectLocation(item) {
    setForm(f => ({ ...f, location: item.display_name, lat: parseFloat(item.lat), lng: parseFloat(item.lon) }))
    setLocSuggestions([]); setLocOpen(false)
  }

  const typeColor = TASK_TYPES.find(t => t.id === form.task_type)?.color || A
  const board = boards.find(b => b.id === form.board_id)

  // Bereich wählen → Standard-Kunde übernehmen (falls Aufgabe noch keinen hat)
  function selectBoard(bid) {
    const b = boards.find(x => x.id === bid)
    setForm(f => ({ ...f, board_id: bid, client_id: f.client_id || b?.client_id || '' }))
  }
  // Projekt wählen → Kunde + Koordinaten übernehmen
  function selectProject(pid) {
    const proj = projects.find(p => p.id === pid)
    const clientId = proj?.client_id || clients.find(c => c.name === proj?.client)?.id || form.client_id
    setForm(f => ({
      ...f, project_id: pid, client_id: clientId || '',
      location: f.location || proj?.location || '',
      lat: f.lat ?? proj?.lat ?? null,
      lng: f.lng ?? proj?.lng ?? null,
    }))
  }

  function collectData() {
    return {
      title: form.title.trim(), description: form.description,
      board_id: form.board_id || null, status: form.status, priority: form.priority,
      effort: form.effort || null, task_type: form.task_type || null,
      client_id: form.client_id || null, project_id: form.project_id || null, job_id: form.job_id || null,
      owner_id: form.owner_id || null, assigned_users: form.assigned_users,
      start_date: form.start_date || null, due_date: form.due_date || null,
      location: form.location || null, lat: form.lat ?? null, lng: form.lng ?? null,
      material: form.material, tools: form.tools, checklist: form.checklist, summary: form.summary,
    }
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!form.title.trim()) return
    onSave(collectData())
  }

  function showOnMap() {
    if (form.lat && form.lng) navigate('/map', { state: { focusCoords: [form.lat, form.lng], focusLabel: form.title } })
    else if (form.project_id) navigate('/map', { state: { focusProjectId: form.project_id } })
  }

  // Aus ToDo einen terminierten Einsatz erzeugen und verknüpfen
  function convertToJob() {
    const workers = [form.owner_id, ...form.assigned_users].filter(Boolean)
    const date = form.start_date || form.due_date || new Date().toISOString().slice(0, 10)
    const job = createJob({
      project_id: form.project_id || null,
      title: form.title.trim() || 'Einsatz aus Aufgabe',
      job_type: form.task_type || 'sonstiges',
      date,
      date_end: form.due_date && form.due_date > date ? form.due_date : null,
      assigned_users: [...new Set(workers)],
      vehicle_ids: [], vehicle_id: null,
      tools: form.tools || [],
      location: form.location || null,
      notes: form.description || '',
      status: 'planned',
      start_time: null, end_time: null, color: null,
    })
    if (editing) updateTask(initialTask.id, { job_id: job.id })
    onClose()
    navigate('/jobs')
  }

  // Archivieren / Löschen — wirken direkt auf die gespeicherte Aufgabe
  const isArchived = initialTask?.status === 'archive'
  function handleArchiveToggle() {
    if (!editing) return
    setTaskStatus(initialTask.id, isArchived ? 'not_started' : 'archive')
    onClose()
  }
  function handleDelete() {
    if (!editing) return
    if (isArchived) {
      // Aus dem Archiv endgültig entfernen
      if (confirm(`„${initialTask.title || 'Aufgabe'}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`)) {
        purgeTask(initialTask.id)
        onClose()
      }
    } else {
      // Sonst in den Papierkorb verschieben (wiederherstellbar)
      if (confirm(`„${initialTask.title || 'Aufgabe'}“ in den Papierkorb verschieben?`)) {
        deleteTask(initialTask.id)
        onClose()
      }
    }
  }

  const linkableJobs = jobs.filter(j => !form.project_id || j.project_id === form.project_id)

  return (
    <Modal
      eyebrow={board ? `${board.emoji} ${board.name}` : undefined}
      eyebrowColor={board?.color || typeColor}
      title={form.title || (editing ? 'Aufgabe bearbeiten' : 'Neue Aufgabe')}
      onClose={onClose}
      maxWidth={640}
    >
        <form onSubmit={handleSubmit} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Title */}
          <div>
            <label style={LABEL_STYLE} htmlFor="task-title">Aufgabe</label>
            <input id="task-title" data-test="aufgabe-titel" style={INPUT_STYLE} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="z.B. Rankhilfen für Kletterpflanzen installieren" required autoFocus={!editing} />
          </div>

          {/* Verantwortlich + fällig am: mehr braucht eine Aufgabe im Alltag nicht */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={LABEL_STYLE} htmlFor="task-owner">Verantwortlich</label>
              <select id="task-owner" data-test="aufgabe-verantwortlich" style={INPUT_STYLE} value={form.owner_id || ''}
                onChange={e => { const v = e.target.value; setForm(f => ({ ...f, owner_id: v, assigned_users: f.assigned_users.filter(u => u !== v) })) }}>
                <option value="">Noch niemand</option>
                {people.filter(p => !p.freelancer).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                {people.some(p => p.freelancer) && (
                  <optgroup label="Freie Mitarbeitende">
                    {people.filter(p => p.freelancer).map(p => <option key={p.id} value={p.id}>{p.name}{p.firma ? ` (${p.firma})` : ''}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
            <div data-test="aufgabe-faellig">
              <label style={LABEL_STYLE}>Fällig am</label>
              <DateInput value={form.due_date || ''} min={form.start_date || undefined} onChange={v => setForm(f => ({ ...f, due_date: v }))} />
            </div>
          </div>

          {/* Alles Übrige ist freiwillig und klappt erst auf Wunsch auf. */}
          <button type="button" data-test="aufgabe-mehr" aria-expanded={mehr} onClick={() => setMehr(m => !m)} className="lu-btn-ghost lu-tap"
            style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 14px 0 10px', borderRadius: RADIUS.md, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: TEXT.base, fontFamily: "'Geist', sans-serif" }}>
            {mehr ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            {mehr ? 'Weniger Angaben' : 'Mehr Angaben'}
            {!mehr && mehrAnzahl > 0 && <span style={{ color: FG }}>· {mehrAnzahl} ausgefüllt</span>}
          </button>

          {mehr && (
          <div data-test="aufgabe-mehr-bereich" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Bereich + Aufgabentyp */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={LABEL_STYLE}>Bereich</label>
                <select style={{ ...INPUT_STYLE, borderColor: board ? board.color + '60' : BORDER, color: board ? board.color : FG }} value={form.board_id} onChange={e => selectBoard(e.target.value)}>
                  <option value="" style={{ color: FG }}>— kein Bereich —</option>
                  {boards.map(b => <option key={b.id} value={b.id} style={{ color: FG }}>{b.emoji} {b.name}</option>)}
                </select>
              </div>
              <div>
                <label style={LABEL_STYLE}>Aufgabentyp</label>
                <select style={{ ...INPUT_STYLE, borderColor: form.task_type ? `color-mix(in srgb, ${typeColor} 38%, transparent)` : BORDER, color: form.task_type ? typeColor : FG }} value={form.task_type} onChange={e => setForm(f => ({ ...f, task_type: e.target.value }))}>
                  <option value="" style={{ color: FG }}>— Typ wählen —</option>
                  {TASK_TYPES.map(t => <option key={t.id} value={t.id} style={{ color: FG }}>{t.label}</option>)}
                </select>
              </div>
            </div>

            {/* Kunde + Projekt */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={LABEL_STYLE}>Kunde</label>
                <select style={INPUT_STYLE} value={form.client_id} onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}>
                  <option value="">— kein Kunde —</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label style={LABEL_STYLE}>Projekt</label>
                <select style={INPUT_STYLE} value={form.project_id} onChange={e => selectProject(e.target.value)}>
                  <option value="">— kein Projekt —</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>

            <div data-test="aufgabe-status">
              <label style={LABEL_STYLE}>Status</label>
              <PillSelect options={statusAuswahl} value={form.status} onChange={v => setForm(f => ({ ...f, status: v }))} />
            </div>

            {/* Priority + Effort */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
              <div>
                <label style={LABEL_STYLE}>Priorität</label>
                <PillSelect options={TASK_PRIORITIES} value={form.priority} onChange={v => setForm(f => ({ ...f, priority: v }))} />
              </div>
              <div>
                <label style={LABEL_STYLE}>Aufwand</label>
                <PillSelect options={TASK_EFFORTS} value={form.effort} onChange={v => setForm(f => ({ ...f, effort: v }))} allowNull />
              </div>
            </div>

            {/* Mitarbeitende */}
            <div>
              <label style={LABEL_STYLE}>Mitarbeitende</label>
              <PeoplePicker multi value={form.assigned_users} exclude={form.owner_id ? [form.owner_id] : []} onChange={v => setForm(f => ({ ...f, assigned_users: v }))} />
            </div>

            {/* Beginn (das Ende steht oben als „Fällig am“) */}
            <div style={{ maxWidth: 260 }}>
              <label style={LABEL_STYLE}>Beginnt am</label>
              <DateInput value={form.start_date || ''} max={form.due_date || undefined} onChange={v => setForm(f => ({ ...f, start_date: v }))} />
            </div>

            {/* Ort + Karte */}
            <div ref={locRef}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={LABEL_STYLE}>Ort</label>
                {(form.lat && form.lng) || form.project_id ? (
                  <button type="button" onClick={showOnMap}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', color: A, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist Mono', monospace", marginBottom: 6 }}>
                    <ExternalLink size={11} /> Auf Karte zeigen
                  </button>
                ) : null}
              </div>
              <div style={{ position: 'relative' }}>
                <MapPin size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: form.lat ? A : MUTED, pointerEvents: 'none', zIndex: 1 }} />
                <input style={{ ...INPUT_STYLE, paddingLeft: 34 }} value={form.location} onChange={e => handleLocationChange(e.target.value)}
                  onFocus={() => locSuggestions.length > 0 && setLocOpen(true)} placeholder="Adresse eingeben…" autoComplete="off" />
                {locOpen && locSuggestions.length > 0 && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 500, background: CARD, border: `1px solid ${BORDER}`, borderRadius: 6, maxHeight: 220, overflowY: 'auto', boxShadow: '0 12px 32px rgba(0,0,0,0.55)' }}>
                    {locSuggestions.map((item, i) => (
                      <div key={i} onMouseDown={e => { e.preventDefault(); selectLocation(item) }}
                        className="lu-option"
                        style={{ padding: '9px 14px', borderBottom: i < locSuggestions.length - 1 ? `1px solid ${BORDER}` : 'none' }}>
                        <div style={{ fontSize: 13, color: FG, lineHeight: 1.3 }}>{item.display_name.split(',').slice(0, 2).join(',')}</div>
                        <div style={{ fontSize: 10, color: MUTED, fontFamily: "'Geist Mono', monospace", marginTop: 2 }}>{[item.address?.city || item.address?.town, item.address?.postcode].filter(Boolean).join(' · ')}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Material + Werkzeug */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={LABEL_STYLE}>Material</label>
                <TagInput id="task-material" tags={form.material} onChange={v => setForm(f => ({ ...f, material: v }))} placeholder="Draht, Substrat…" historyKey="luma_material_history" />
              </div>
              <div>
                <label style={LABEL_STYLE}>Werkzeug</label>
                <TagInput id="task-tools" tags={form.tools} onChange={v => setForm(f => ({ ...f, tools: v }))} placeholder="Leiter, Drahtschere…" historyKey="luma_tools_history" />
              </div>
            </div>

            {/* Description */}
            <div>
              <label style={LABEL_STYLE}>Beschreibung</label>
              <textarea style={{ ...INPUT_STYLE, resize: 'vertical', minHeight: 80 }} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Details zur Aufgabe…" />
            </div>

            {/* Checkliste / Teilaufgaben */}
            <div>
              <label style={LABEL_STYLE}>
                Checkliste{form.checklist.length > 0 && <span style={{ color: A, marginLeft: 6 }}>{checkDone}/{form.checklist.length}</span>}
              </label>
              {form.checklist.length > 0 && (
                <div style={{ height: 4, background: A06, borderRadius: 4, overflow: 'hidden', marginBottom: 10 }}>
                  <div style={{ width: `${Math.round((checkDone / form.checklist.length) * 100)}%`, height: '100%', background: A, transition: 'width 0.2s' }} />
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                {form.checklist.map(item => (
                  <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 2px' }}>
                    <button type="button" onClick={() => toggleCheckItem(item.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: item.done ? A : MUTED, display: 'flex', flexShrink: 0, padding: 0 }}>
                      {item.done ? <CheckSquare size={16} /> : <Square size={16} />}
                    </button>
                    <span style={{ flex: 1, fontSize: 13, color: item.done ? MUTED : FG, textDecoration: item.done ? 'line-through' : 'none' }}>{item.text}</span>
                    <button type="button" onClick={() => removeCheckItem(item.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, display: 'flex', flexShrink: 0, padding: 0 }}><X size={12} /></button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={checkInput} onChange={e => setCheckInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCheckItem(checkInput) } }}
                  placeholder="Teilaufgabe hinzufügen…"
                  style={{ ...INPUT_STYLE, padding: '8px 10px', fontSize: 13 }} />
                <button type="button" onClick={() => addCheckItem(checkInput)}
                  style={{ padding: '0 12px', borderRadius: 6, background: A06, border: `1px solid ${BORDER}`, color: A, cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0 }}><Plus size={16} /></button>
              </div>
            </div>

            {/* Summary */}
            <div>
              <label style={LABEL_STYLE}>Zusammenfassung <span style={{ color: MUTED, fontWeight: 400, fontSize: 9 }}>(kurz)</span></label>
              <input style={INPUT_STYLE} value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} placeholder="Einzeiler / Ergebnis" />
            </div>

            {/* Link to Einsatz */}
            <div>
              <label style={LABEL_STYLE}>Mit Einsatz verknüpfen <span style={{ color: MUTED, fontWeight: 400, fontSize: 9 }}>(optional)</span></label>
              <select style={INPUT_STYLE} value={form.job_id} onChange={e => setForm(f => ({ ...f, job_id: e.target.value }))}>
                <option value="">— kein Einsatz —</option>
                {linkableJobs.map(j => <option key={j.id} value={j.id}>{j.title} · {j.date}</option>)}
              </select>
            </div>

            {/* Fotos (nur im Bearbeiten-Modus, braucht Task-ID) */}
            {editing && initialTask?.id && (
              <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
                <TaskPhotos taskId={initialTask.id} uploadedBy={user?.id || 'unknown'} />
              </div>
            )}

            {/* Datei-Anhänge (nur im Bearbeiten-Modus) */}
            {editing && initialTask?.id && (
              <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
                <TaskFiles taskId={initialTask.id} uploadedBy={user?.id || 'unknown'} />
              </div>
            )}

            {/* Zeiterfassung (nur im Bearbeiten-Modus) */}
            {editing && initialTask?.id && (
              <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
                <label style={LABEL_STYLE}>
                  Zeiterfassung{loggedHours > 0 && <span style={{ color: A, marginLeft: 6 }}>{loggedHours}h erfasst</span>}
                </label>
                {taskEntries.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                    {[...taskEntries].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 6).map(e => {
                      const u = findPerson(e.user_id)
                      return (
                        <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: MUTED }}>
                          <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 64 }}>{e.date}</span>
                          {u && <span style={{ color: u.color, minWidth: 44 }}>{u.name}</span>}
                          <span style={{ color: FG, fontWeight: 600, minWidth: 34 }}>{e.hours}h</span>
                          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.description}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select value={timeForm.user_id} onChange={e => setTimeForm(f => ({ ...f, user_id: e.target.value }))}
                    style={{ ...INPUT_STYLE, width: 'auto', flex: '0 0 auto', padding: '8px 10px', fontSize: 13 }}>
                    {people.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                  <input type="number" min="0.25" step="0.25" value={timeForm.hours} onChange={e => setTimeForm(f => ({ ...f, hours: e.target.value }))}
                    placeholder="Std." style={{ ...INPUT_STYLE, width: 70, flex: '0 0 auto', padding: '8px 10px', fontSize: 13 }} />
                  <div style={{ width: 150, flex: '0 0 auto' }}>
                    <DateInput value={timeForm.date} onChange={v => setTimeForm(f => ({ ...f, date: v }))}
                      style={{ padding: '8px 10px', fontSize: 13 }} />
                  </div>
                  <input value={timeForm.description} onChange={e => setTimeForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="Tätigkeit (optional)" style={{ ...INPUT_STYLE, flex: 1, minWidth: 120, padding: '8px 10px', fontSize: 13 }} />
                  <button type="button" onClick={addTime}
                    style={{ padding: '8px 14px', borderRadius: 6, background: A06, border: `1px solid ${BORDER}`, color: A, cursor: 'pointer', fontSize: 13, flexShrink: 0 }}>+ Zeit</button>
                </div>
              </div>
            )}

            {/* Seltene Schritte: Einsatz daraus machen, archivieren, löschen */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
                  <button type="button" onClick={convertToJob} title="Aus dieser Aufgabe einen terminierten Einsatz erstellen" className="lu-btn-ghost"
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 6, background: 'transparent', border: `1px solid color-mix(in srgb, ${A} 33%, transparent)`, color: A, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
                    <CalendarPlus size={14} /> In Einsatz umwandeln
                  </button>
                  {editing && (
                    <button type="button" onClick={handleArchiveToggle} title={isArchived ? 'Aufgabe wieder aktiv setzen' : 'Aufgabe ins Archiv verschieben'} className="lu-btn-ghost"
                      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
                      {isArchived ? <><ArchiveRestore size={14} /> Aus Archiv holen</> : <><Archive size={14} /> Archivieren</>}
                    </button>
                  )}
                  {editing && (
                    <button type="button" onClick={handleDelete} title={isArchived ? 'Aufgabe endgültig löschen' : 'Aufgabe in den Papierkorb verschieben'} className="lu-btn-danger"
                      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 6, background: 'transparent', border: `1px solid color-mix(in srgb, var(--luma-danger) 35%, transparent)`, color: 'var(--luma-danger)', cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
                      <Trash2 size={14} /> {isArchived ? 'Endgültig löschen' : 'Löschen'}
                    </button>
                  )}
            </div>
          </div>
          )}

          {/* Actions */}
          <ModalActions onCancel={onClose} submitLabel={editing ? 'Speichern' : 'Aufgabe anlegen'} />
        </form>
    </Modal>
  )
}
