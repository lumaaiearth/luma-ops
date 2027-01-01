// Freies Formular für einen Zeiteintrag (ohne Einsatz oder zum Bearbeiten).
import { useState } from 'react'
import { useOps } from '../../context/OpsContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { A, BORDER, MUTED, WARN } from '../../lib/theme.js'
import { DateInput, isoToGerman } from '../ui.jsx'
import { allPeople } from '../../lib/people.js'
import { isoToday } from '../../lib/storage.js'
import { hoursFromTimes } from '../../lib/hourAccounts.js'
import { useIsMobile } from '../../lib/useBreakpoint.js'
import { INPUT, LABEL } from './stil.js'
import { parseStunden, zahl } from './format.js'

export default function LogForm({ onSave, prefill, onClose, submitLabel = 'Eintragen' }) {
  const { jobs, projects, chips } = useOps()
  const { myTeamId, isAdmin: darfAlle } = useAuth()
  const isMobile = useIsMobile(560)
  const [form, setForm] = useState({
    user_id: prefill?.user_id || myTeamId || (darfAlle ? 'malte' : ''),
    project_id: prefill?.project_id || '',
    job_id: prefill?.job_id || '',
    date: prefill?.date || isoToday(),
    start_time: prefill?.start_time || '',
    end_time: prefill?.end_time || '',
    hours: prefill?.hours ? zahl(prefill.hours) : '',
    description: prefill?.description || '',
  })

  const projectJobs = jobs.filter(j => j.project_id === form.project_id && j.status !== 'cancelled')
  const selectedProject = projects.find(p => p.id === form.project_id)

  // Start/Ende gesetzt → Stunden automatisch berechnen (bleiben überschreibbar)
  const [fehler, setFehler] = useState('')

  function setTime(field, value) {
    setForm(f => {
      const next = { ...f, [field]: value }
      const auto = hoursFromTimes(next.start_time, next.end_time)
      if (auto !== null) next.hours = zahl(auto)
      return next
    })
  }

  function submit(e) {
    e.preventDefault()
    const h = parseStunden(form.hours)
    if (h == null) { setFehler('Bitte die Stunden als Zahl eintragen, zum Beispiel 4,5.'); return }
    if (!form.user_id) { setFehler('Bitte oben eine Person wählen.'); return }
    if (!form.project_id) return
    setFehler('')
    onSave({ ...form, hours: h, job_id: form.job_id || null, start_time: form.start_time || null, end_time: form.end_time || null })
    if (onClose) onClose()
    else setForm(f => ({ ...f, description: '', hours: '', start_time: '', end_time: '', job_id: '' }))
  }

  function appendChip(chip) {
    setForm(f => ({ ...f, description: f.description ? `${f.description}, ${chip}` : chip }))
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
      <div>
        <label style={LABEL}>Person *</label>
        <select style={INPUT} value={form.user_id} disabled={!darfAlle && !!myTeamId} onChange={e => setForm(f => ({ ...f, user_id: e.target.value }))}>
          {allPeople().map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <div>
        <label style={LABEL}>Projekt / Auftraggeber *</label>
        <select style={INPUT} value={form.project_id} onChange={e => setForm(f => ({ ...f, project_id: e.target.value, job_id: '' }))} required>
          <option value="">Projekt wählen</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.client ? ` · ${p.client}` : ''}</option>)}
        </select>
        {selectedProject?.client && (
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginTop: 4 }}>
            Auftraggeber: {selectedProject.client}
          </div>
        )}
      </div>
      <div>
        <label style={LABEL}>Datum *</label>
        <DateInput style={INPUT} value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} required />
      </div>
      <div>
        <label style={LABEL}>Stunden *</label>
        <input type="text" inputMode="decimal" autoComplete="off" style={INPUT} value={form.hours} aria-label="Stunden"
          aria-invalid={!!fehler} onChange={e => { setFehler(''); setForm(f => ({ ...f, hours: e.target.value })) }} placeholder="z. B. 4,5" required />
        {fehler && <div role="alert" style={{ fontSize: 12, color: WARN, marginTop: 4 }}>{fehler}</div>}
      </div>
      <div>
        <label style={LABEL}>Einsatzstart</label>
        <input type="time" style={INPUT} value={form.start_time} onChange={e => setTime('start_time', e.target.value)} />
      </div>
      <div>
        <label style={LABEL}>Einsatzende
          <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0, marginLeft: 6, color: MUTED, fontSize: 9 }}>Stunden werden daraus berechnet</span>
        </label>
        <input type="time" style={INPUT} value={form.end_time} onChange={e => setTime('end_time', e.target.value)} />
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <label style={LABEL}>
          Einsatz
          <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0, marginLeft: 6, color: MUTED, fontSize: 9 }}>
            freiwillig: verbindet die Stunden mit einem geplanten Einsatz
          </span>
        </label>
        <select style={INPUT} value={form.job_id} onChange={e => setForm(f => ({ ...f, job_id: e.target.value }))}
          disabled={!form.project_id}>
          <option value="">Kein konkreter Einsatz</option>
          {projectJobs.map(j => <option key={j.id} value={j.id}>{j.title} · {isoToGerman(j.date)}</option>)}
        </select>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <label style={LABEL}>Tätigkeit</label>
        <textarea
          style={{ ...INPUT, height: 72, resize: 'vertical', lineHeight: 1.5 }}
          value={form.description}
          onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
          placeholder="Was wurde gemacht?"
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
          {chips.map(chip => (
            <button key={chip} type="button" onClick={() => appendChip(chip)} className="lu-chip"
              style={{ padding: '3px 9px', borderRadius: 12, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif" }}>
              {chip}
            </button>
          ))}
        </div>
      </div>
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        {onClose && <button type="button" onClick={onClose} className="lu-btn-ghost" style={{ padding: '8px 16px', borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13 }}>Abbrechen</button>}
        <button type="submit" className="lu-btn-primary" style={{ padding: '8px 20px', borderRadius: 6, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 500 }}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
