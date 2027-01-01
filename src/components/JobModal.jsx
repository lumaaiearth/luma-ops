import { useState, useRef, useEffect } from 'react'
import { X, Repeat, MapPin, ChevronDown, ChevronUp } from 'lucide-react'
import { JOB_TYPES } from '../data/seed.js'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import JobPhotos from './JobPhotos.jsx'
import PeoplePicker from './PeoplePicker.jsx'
import EinsatzAbschliessen from './EinsatzAbschliessen.jsx'

import { A, SURFACE, BORDER, FG, MUTED, CARD, A08, A14, ELEV, RADIUS, TEXT, tint } from '../lib/theme.js'
import { Modal, ModalActions, Button, INPUT_STYLE, LABEL_STYLE, DateInput, MONO } from './ui.jsx'
import { isoToday } from '../lib/storage.js'
import { einsatzTitel } from '../lib/einsatzTitel.js'

const TIME_SLOTS = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4), m = (i % 4) * 15
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
})

function TimePicker({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const handler = e => { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    if (!open || !listRef.current || !value) return
    const idx = TIME_SLOTS.indexOf(value)
    if (idx >= 0) listRef.current.scrollTop = Math.max(0, idx * 36 - 90)
  }, [open, value])

  return (
    <div ref={wrapRef} style={{ position: 'relative', flex: 1 }}>
      <input
        type="time"
        value={value}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        style={{ ...INPUT_STYLE, cursor: 'pointer' }}
      />
      {open && (
        <div ref={listRef} style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 400,
          background: CARD, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md,
          maxHeight: 220, overflowY: 'auto',
          boxShadow: ELEV[2],
        }}>
          {TIME_SLOTS.map(slot => {
            const sel = slot === value
            return (
              <div key={slot}
                onMouseDown={e => { e.preventDefault(); onChange(slot); setOpen(false) }}
                className={sel ? undefined : 'lu-option'}
                style={{
                  padding: '8px 14px', cursor: 'pointer',
                  fontFamily: "'Geist Mono', monospace", fontSize: 12,
                  color: sel ? A : FG,
                  background: sel ? A14 : 'transparent',
                  borderLeft: sel ? `2px solid ${A}` : '2px solid transparent',
                }}
              >
                {slot}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function QuickProjectModal({ clients, onSave, onClose }) {
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [location, setLocation] = useState('')
  const { createProject } = useOps()

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) return
    const selectedClient = clients.find(c => c.id === clientId)
    const project = await createProject({
      name: name.trim(),
      location: location.trim(),
      client_id: clientId || null,
      client: selectedClient?.name || '',
      status: 'active',
    })
    onSave(project)
  }

  return (
    <Modal eyebrow="Neues Projekt" onClose={onClose} maxWidth={380} zIndex={1200}>
      <form onSubmit={handleSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input style={INPUT_STYLE} value={name} onChange={e => setName(e.target.value)} placeholder="Projektname *" required autoFocus />
        <select style={INPUT_STYLE} value={clientId} onChange={e => setClientId(e.target.value)}>
          <option value="">Kein Auftraggeber</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input style={INPUT_STYLE} value={location} onChange={e => setLocation(e.target.value)} placeholder="Adresse" />
        <ModalActions onCancel={onClose} submitLabel="Anlegen" />
      </form>
    </Modal>
  )
}

const CHECK_STYLE = { width: 16, height: 16, accentColor: A, cursor: 'pointer' }
const HINWEIS = { fontSize: TEXT.xs, color: MUTED, marginTop: 4 }

/**
 * Einsatz anlegen und bearbeiten.
 * Im Ruhezustand drei Angaben: Projekt, Tag, Team. Titel und Adresse kommen
 * aus dem Projekt, die Farbe aus der Einsatzart. Alles Übrige steht hinter
 * „Mehr Angaben“ und ist beim Bearbeiten offen, wenn dort etwas eingetragen ist.
 */
export default function JobModal({ initialDate, initialJob, initialStartTime, initialEndTime, initialAssignedUsers, onSave, onClose, mehrAngabenOffen = false }) {
  const { projects, clients, vehicles: VEHICLES } = useOps()
  const { user } = useAuth()
  const editing = !!initialJob
  const [showQuickProject, setShowQuickProject] = useState(false)
  const [abschluss, setAbschluss] = useState(false)
  // Abschließen nur für gespeicherte Einsätze, die noch offen sind.
  const abschliessbar = editing && initialJob?.id && !['done', 'archived', 'cancelled'].includes(initialJob.status)
  const [locationSuggestions, setLocationSuggestions] = useState([])
  const [locationOpen, setLocationOpen] = useState(false)
  const locationRef = useRef(null)
  const locationDebounce = useRef(null)
  const [toolInput, setToolInput] = useState('')
  const [toolsHistory, setToolsHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('luma_tools_history') || '[]') } catch { return [] }
  })

  const [form, setForm] = useState(() => {
    const art = initialJob?.job_type || 'pflege'
    const p = projects.find(x => x.id === initialJob?.project_id)
    // Was dem Projekt entspricht, gilt als „aus dem Projekt“: das Feld bleibt
    // leer und folgt dem Projekt weiter.
    const titel = initialJob?.title || ''
    const ort = initialJob?.location || ''
    return {
      project_id: initialJob?.project_id || '',
      title: titel === einsatzTitel(art, p) ? '' : titel,
      job_type: art,
      date: initialJob?.date || initialDate || isoToday(),
      date_end: initialJob?.date_end || '',
      start_time: initialJob?.start_time || initialStartTime || '',
      end_time: initialJob?.end_time || initialEndTime || '',
      assigned_users: initialJob?.assigned_users || initialAssignedUsers || [],
      vehicle_ids: initialJob?.vehicle_ids || (initialJob?.vehicle_id ? [initialJob.vehicle_id] : []),
      location: ort && ort === (p?.location || '') ? '' : ort,
      color: initialJob?.color || '',
      tools: initialJob?.tools || [],
      notes: initialJob?.notes || '',
      interval_days: 14,
      make_recurring: false,
    }
  })

  // Was hinter „Mehr Angaben“ eingetragen ist, in Alltagsworten.
  const gesetzt = [
    form.title && 'eigener Titel',
    form.job_type !== 'pflege' && JOB_TYPES.find(t => t.id === form.job_type)?.label,
    form.location && 'eigene Adresse',
    form.date_end && 'mehrtägig',
    (form.start_time || form.end_time) && [form.start_time, form.end_time].filter(Boolean).map(t => t.slice(0, 5)).join('–'),
    form.vehicle_ids.length > 0 && (form.vehicle_ids.length === 1 ? '1 Fahrzeug' : `${form.vehicle_ids.length} Fahrzeuge`),
    form.tools.length > 0 && 'Werkzeug',
    form.notes && 'Notiz',
    form.color && 'eigene Farbe',
    form.make_recurring && 'wiederkehrend',
  ].filter(Boolean)
  // Beim Bearbeiten offen, wenn dort Werte stehen (die Einsatzart allein zählt
  // nicht, sie steht schon im Kopf). Beim Anlegen zu.
  const [mehr, setMehr] = useState(() => mehrAngabenOffen || (editing && gesetzt.some(g => g !== JOB_TYPES.find(t => t.id === form.job_type)?.label)))

  useEffect(() => {
    if (!locationOpen) return
    const handler = e => { if (!locationRef.current?.contains(e.target)) setLocationOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [locationOpen])

  function handleLocationChange(val) {
    setForm(f => ({ ...f, location: val }))
    clearTimeout(locationDebounce.current)
    if (val.length < 3) { setLocationSuggestions([]); setLocationOpen(false); return }
    locationDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(val)}&format=json&addressdetails=1&limit=5&countrycodes=de`, { headers: { 'Accept-Language': 'de' } })
        const data = await res.json()
        setLocationSuggestions(data)
        setLocationOpen(data.length > 0)
      } catch { /* offline or rate limited */ }
    }, 350)
  }

  function selectLocation(item) {
    setForm(f => ({ ...f, location: item.display_name }))
    setLocationSuggestions([])
    setLocationOpen(false)
  }

  const art = JOB_TYPES.find(t => t.id === form.job_type)
  const typeColor = art?.color || A

  function toggleVehicle(id) {
    setForm(f => ({
      ...f,
      vehicle_ids: f.vehicle_ids.includes(id)
        ? f.vehicle_ids.filter(v => v !== id)
        : [...f.vehicle_ids, id],
    }))
  }

  function addTool(val) {
    const t = val.trim()
    if (!t || form.tools.includes(t)) { setToolInput(''); return }
    setForm(f => ({ ...f, tools: [...f.tools, t] }))
    const next = [t, ...toolsHistory.filter(x => x !== t)].slice(0, 60)
    setToolsHistory(next)
    localStorage.setItem('luma_tools_history', JSON.stringify(next))
    setToolInput('')
  }

  function handleToolChange(e) {
    const val = e.target.value
    if (val.includes(',')) {
      val.split(',').forEach(part => { if (part.trim()) addTool(part.trim()) })
    } else {
      setToolInput(val)
    }
  }

  function handleToolKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      addTool(toolInput)
    } else if (e.key === 'Backspace' && !toolInput && form.tools.length) {
      setForm(f => ({ ...f, tools: f.tools.slice(0, -1) }))
    }
  }

  function removeTool(i) {
    setForm(f => ({ ...f, tools: f.tools.filter((_, j) => j !== i) }))
  }

  const proj = projects.find(p => p.id === form.project_id)
  const clientOfProj = proj?.client_id ? clients.find(c => c.id === proj.client_id) : null
  const clientName = clientOfProj?.name || proj?.client
  const autoTitel = einsatzTitel(form.job_type, proj)
  const titel = form.title.trim() || autoTitel
  const projektAdresse = (proj?.location || '').trim()

  function handleSubmit(e) {
    e.preventDefault()
    if (!form.project_id || !form.date) return
    const offen = toolInput.trim()
    const tools = offen && !form.tools.includes(offen) ? [...form.tools, offen] : form.tools
    if (offen) addTool(offen)
    const jobData = {
      project_id: form.project_id,
      title: titel,
      job_type: form.job_type,
      date: form.date,
      date_end: form.date_end && form.date_end > form.date ? form.date_end : null,
      start_time: form.start_time || null,
      end_time: form.end_time || null,
      assigned_users: form.assigned_users,
      vehicle_ids: form.vehicle_ids,
      vehicle_id: form.vehicle_ids[0] || null,
      location: form.location.trim() || projektAdresse || null,
      color: form.color || null,
      tools,
      notes: form.notes,
      // Beim Bearbeiten den Status behalten. Früher stand hier fest 'planned':
      // wer an einem erledigten Einsatz nur eine Notiz änderte, setzte ihn
      // zurück — und per Trigger sync_pflege_gang_status den Pflegegang gleich mit.
      status: initialJob?.status || 'planned',
    }
    if (form.make_recurring) {
      onSave({ type: 'recurring', data: { ...jobData, interval_days: Number(form.interval_days), next_date: form.date, active: true } })
    } else {
      onSave({ type: 'job', data: jobData })
    }
  }

  const unterProjekt = [clientName, form.location.trim() || projektAdresse].filter(Boolean).join(' · ')

  return (
    <>
    <Modal
      eyebrow={editing ? 'Einsatz bearbeiten' : 'Neuer Einsatz'}
      title={proj ? titel : undefined}
      onClose={onClose}
      maxWidth={520}
    >
        <form onSubmit={handleSubmit} data-test="einsatz-formular" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* 1 · Projekt */}
          <div>
            <label htmlFor="einsatz-projekt" style={LABEL_STYLE}>Projekt</label>
            <select id="einsatz-projekt" style={INPUT_STYLE} value={form.project_id} autoFocus={!editing}
              onChange={e => {
                if (e.target.value === '__new__') { setShowQuickProject(true); return }
                setForm(f => ({ ...f, project_id: e.target.value }))
              }} required>
              <option value="">Projekt wählen</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="__new__">+ Neues Projekt anlegen</option>
            </select>
            {unterProjekt && (
              <div data-test="einsatz-aus-projekt" style={{ ...HINWEIS, display: 'flex', alignItems: 'center', gap: 5 }}>
                {(form.location.trim() || projektAdresse) && <MapPin size={12} style={{ flexShrink: 0 }} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{unterProjekt}</span>
              </div>
            )}
          </div>

          {/* 2 · Tag */}
          <div>
            <label style={LABEL_STYLE}>Tag</label>
            <DateInput value={form.date}
              onChange={v => setForm(f => ({ ...f, date: v, date_end: f.date_end && f.date_end < v ? '' : f.date_end }))}
              required />
          </div>

          {/* 3 · Team */}
          <div>
            <label style={LABEL_STYLE}>Team</label>
            <PeoplePicker multi value={form.assigned_users}
              onChange={ids => setForm(f => ({ ...f, assigned_users: ids }))} />
          </div>

          {/* Mehr Angaben */}
          <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 10 }}>
            <button type="button" onClick={() => setMehr(m => !m)} aria-expanded={mehr} className="lu-tap" data-test="einsatz-mehr"
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '6px 0', background: 'transparent', border: 'none', cursor: 'pointer', color: FG, fontSize: TEXT.base, fontWeight: 500, textAlign: 'left' }}>
              {mehr ? <ChevronUp size={15} color={MUTED} /> : <ChevronDown size={15} color={MUTED} />}
              <span style={{ flexShrink: 0 }}>Mehr Angaben</span>
              {!mehr && (
                <span style={{ color: MUTED, fontWeight: 400, fontSize: TEXT.sm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                  {gesetzt.length ? gesetzt.join(', ') : 'Uhrzeit, Fahrzeug, Notiz, Wiederholung'}
                </span>
              )}
            </button>
          </div>

          {mehr && (
            <div data-test="einsatz-mehr-bereich" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

              {/* Titel */}
              <div>
                <label htmlFor="einsatz-titel" style={LABEL_STYLE}>Titel</label>
                <input id="einsatz-titel" style={INPUT_STYLE} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={autoTitel} />
                <div style={HINWEIS}>Leer lassen, dann heißt der Einsatz „{autoTitel}“.</div>
              </div>

              {/* Einsatzart: bestimmt die Farbe */}
              <div>
                <label htmlFor="einsatz-art" style={LABEL_STYLE}>Einsatzart</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: RADIUS.pill, background: form.color || typeColor, flexShrink: 0 }} />
                  <select id="einsatz-art" style={{ ...INPUT_STYLE, flex: 1 }} value={form.job_type} onChange={e => setForm(f => ({ ...f, job_type: e.target.value }))}>
                    {JOB_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </div>
                {form.color && (
                  <div style={{ ...HINWEIS, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span>Dieser Einsatz hat eine eigene Farbe.</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setForm(f => ({ ...f, color: '' }))}>Farbe der Einsatzart nehmen</Button>
                  </div>
                )}
              </div>

              {/* Adresse */}
              <div ref={locationRef}>
                <label htmlFor="einsatz-adresse" style={LABEL_STYLE}>Adresse</label>
                <div style={{ position: 'relative' }}>
                  <MapPin size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: MUTED, pointerEvents: 'none', zIndex: 1 }} />
                  <input
                    id="einsatz-adresse"
                    style={{ ...INPUT_STYLE, paddingLeft: 34 }}
                    value={form.location}
                    onChange={e => handleLocationChange(e.target.value)}
                    onFocus={() => locationSuggestions.length > 0 && setLocationOpen(true)}
                    placeholder={projektAdresse || 'Adresse eingeben'}
                    autoComplete="off"
                  />
                  {locationOpen && locationSuggestions.length > 0 && (
                    <div style={{
                      position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 500,
                      background: CARD, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md,
                      maxHeight: 220, overflowY: 'auto', boxShadow: ELEV[2],
                    }}>
                      {locationSuggestions.map((item, i) => (
                        <div key={i}
                          onMouseDown={e => { e.preventDefault(); selectLocation(item) }}
                          className="lu-option"
                          style={{ padding: '9px 14px', borderBottom: i < locationSuggestions.length - 1 ? `1px solid ${BORDER}` : 'none' }}
                        >
                          <div style={{ fontSize: 13, color: FG, lineHeight: 1.3 }}>
                            {item.address?.road ? `${item.address.road}${item.address.house_number ? ' ' + item.address.house_number : ''}` : item.display_name.split(',')[0]}
                          </div>
                          <div style={{ fontSize: 10, color: MUTED, fontFamily: MONO, marginTop: 2 }}>
                            {[item.address?.suburb, item.address?.city || item.address?.town, item.address?.postcode].filter(Boolean).join(', ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {projektAdresse && <div style={HINWEIS}>Leer lassen, dann gilt die Adresse des Projekts.</div>}
              </div>

              {/* Mehrtägig */}
              <div>
                <label style={LABEL_STYLE}>Letzter Tag, wenn der Einsatz mehrere Tage dauert</label>
                <DateInput value={form.date_end} min={form.date}
                  onChange={v => setForm(f => ({ ...f, date_end: v }))} />
              </div>

              {/* Uhrzeit */}
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', width: 'fit-content' }}>
                  <input
                    type="checkbox" data-test="einsatz-uhrzeit"
                    checked={!!(form.start_time || form.end_time)}
                    onChange={e => {
                      if (e.target.checked) setForm(f => ({ ...f, start_time: '09:00', end_time: '10:00' }))
                      else setForm(f => ({ ...f, start_time: '', end_time: '' }))
                    }}
                    style={CHECK_STYLE}
                  />
                  <span style={{ fontSize: TEXT.base, color: FG }}>Feste Uhrzeit</span>
                </label>
                {(form.start_time || form.end_time) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                    <div>
                      <label style={LABEL_STYLE}>Von</label>
                      <TimePicker value={form.start_time} onChange={v => setForm(f => ({ ...f, start_time: v }))} />
                    </div>
                    <div>
                      <label style={LABEL_STYLE}>Bis</label>
                      <TimePicker value={form.end_time} onChange={v => setForm(f => ({ ...f, end_time: v }))} />
                    </div>
                  </div>
                )}
              </div>

              {/* Fahrzeuge */}
              {VEHICLES.length > 0 && (
                <div>
                  <label style={LABEL_STYLE}>Fahrzeuge</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {VEHICLES.map(v => {
                      const active = form.vehicle_ids.includes(v.id)
                      return (
                        <button key={v.id} type="button" onClick={() => toggleVehicle(v.id)} aria-pressed={active} className="lu-tap"
                          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: RADIUS.pill, background: active ? tint(A, 9) : SURFACE, border: `1px solid ${active ? tint(A, 44) : BORDER}`, cursor: 'pointer' }}>
                          <span style={{ fontSize: 13, color: active ? A : MUTED }}>{v.name}</span>
                          {v.plate && <span style={{ fontFamily: MONO, fontSize: 10, color: active ? tint(A, 60) : MUTED }}>{v.plate}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Werkzeug */}
              <div>
                <label htmlFor="luma-tool-input" style={LABEL_STYLE}>Werkzeug und Material</label>
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '7px 10px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md, cursor: 'text', minHeight: 42 }}
                  onClick={() => document.getElementById('luma-tool-input').focus()}
                >
                  {form.tools.map((t, i) => (
                    <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: RADIUS.pill, background: A08, border: `1px solid ${tint(A, 19)}`, fontSize: 12, color: FG, flexShrink: 0 }}>
                      {t}
                      <button type="button" aria-label={`${t} entfernen`} onClick={e => { e.stopPropagation(); removeTool(i) }}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: MUTED, padding: 0, display: 'flex', alignItems: 'center', lineHeight: 1 }}>
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                  <input
                    id="luma-tool-input"
                    list="luma-tools-history"
                    value={toolInput}
                    onChange={handleToolChange}
                    onKeyDown={handleToolKey}
                    onBlur={() => { if (toolInput.trim()) addTool(toolInput) }}
                    placeholder={form.tools.length === 0 ? 'Sense, Schubkarre, Mulch' : ''}
                    style={{ border: 'none', background: 'transparent', outline: 'none', color: FG, fontSize: 13, flexGrow: 1, minWidth: 100, padding: '2px 2px' }}
                  />
                  <datalist id="luma-tools-history">
                    {toolsHistory.filter(t => !form.tools.includes(t)).map(t => <option key={t} value={t} />)}
                  </datalist>
                </div>
                <div style={HINWEIS}>Mehrere mit Komma oder Eingabetaste trennen.</div>
              </div>

              {/* Notiz */}
              <div>
                <label htmlFor="einsatz-notiz" style={LABEL_STYLE}>Notiz</label>
                <textarea id="einsatz-notiz" style={{ ...INPUT_STYLE, resize: 'vertical', minHeight: 72 }} value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>

              {/* Wiederholung */}
              {!initialJob?.recurring_template_id && (
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', width: 'fit-content' }}>
                    <input type="checkbox" checked={form.make_recurring} data-test="einsatz-wiederkehrend"
                      onChange={e => setForm(f => ({ ...f, make_recurring: e.target.checked }))} style={CHECK_STYLE} />
                    <span style={{ fontSize: TEXT.base, color: FG, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Repeat size={13} color={MUTED} /> Wiederholt sich
                    </span>
                  </label>
                  {form.make_recurring && (
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{ fontSize: 13, color: MUTED }}>alle</span>
                      <input type="number" min="1" max="365" aria-label="Abstand in Tagen"
                        style={{ ...INPUT_STYLE, width: 80 }}
                        value={form.interval_days}
                        onChange={e => setForm(f => ({ ...f, interval_days: e.target.value }))} />
                      <span style={{ fontSize: 13, color: MUTED }}>Tage</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Fotos (nur am gespeicherten Einsatz) */}
          {editing && initialJob?.id && (
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
              <JobPhotos jobId={initialJob.id} uploadedBy={user?.id || 'unknown'} />
            </div>
          )}

          <ModalActions onCancel={onClose} submitLabel={editing ? 'Speichern' : form.make_recurring ? 'Wiederholung anlegen' : 'Einsatz anlegen'}
            left={abschliessbar ? (
              <Button type="button" variant="subtle" onClick={() => setAbschluss(true)}
                title="Stunden je Person auf diesen Einsatz buchen und ihn als erledigt markieren">
                Abschließen
              </Button>
            ) : null} />
        </form>
    </Modal>

    {abschluss && (
      // Vorschlag aus dem Formularstand (Personen, Uhrzeiten), gebucht wird auf
      // den gespeicherten Einsatz. Nicht gespeicherte Formularänderungen
      // bleiben dabei unberücksichtigt — der Dialog schließt beide Fenster.
      <EinsatzAbschliessen
        job={{ ...initialJob, date: form.date, assigned_users: form.assigned_users, start_time: form.start_time || null, end_time: form.end_time || null }}
        onClose={() => { setAbschluss(false); onClose() }} />
    )}

    {showQuickProject && (
      <QuickProjectModal
        clients={clients}
        onSave={project => {
          setForm(f => ({ ...f, project_id: project.id }))
          setShowQuickProject(false)
        }}
        onClose={() => setShowQuickProject(false)}
      />
    )}
    </>
  )
}
