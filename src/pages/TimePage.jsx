import { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Trash2, Pencil, Clock, UserX, TrendingUp, ChevronDown, ChevronUp, ChevronLeft, Download, Receipt } from 'lucide-react'
import { useTime } from '../context/TimeContext.jsx'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { A, SURFACE, BORDER, FG, MUTED, A18, OK, WARN } from '../lib/theme.js'
import { Modal, EmptyState, DateInput, Avatar, Seite, PageHeader, Button, Tabs, isoToGerman } from '../components/ui.jsx'
import { TEAM } from '../data/seed.js'
import { findPerson, allPeople, avatarFor } from '../lib/people.js'
import { isoToday, addDays, weekStart, getWeekDays } from '../lib/storage.js'
import { normalizeRule, hasKonto, kontostand, kontoMonthData, yearTargetTotal as ruleYearTarget } from '../lib/hourAccounts.js'
import { useIsMobile } from '../lib/useBreakpoint.js'
import { INPUT } from '../components/zeiten/stil.js'
import { zahl, stunden, mehrzahl } from '../components/zeiten/format.js'
import { exportCSV } from '../components/zeiten/export.js'
import LogForm from '../components/zeiten/LogForm.jsx'
import Heute from '../components/zeiten/Heute.jsx'
import Abrechnung from '../components/zeiten/Abrechnung.jsx'

function hoursThisWeek(entries, userId, weekDays) {
  return entries.filter(e => e.user_id === userId && weekDays.includes(e.date))
    .reduce((s, e) => s + Number(e.hours), 0)
}

function hoursThisYear(entries, userId) {
  const year = new Date().getFullYear().toString()
  return entries.filter(e => e.user_id === userId && e.date?.startsWith(year))
    .reduce((s, e) => s + Number(e.hours), 0)
}

function hoursForProject(entries, userId, projectId) {
  return entries.filter(e => e.user_id === userId && e.project_id === projectId)
    .reduce((s, e) => s + Number(e.hours), 0)
}

const MONTHS = ['Jan','Feb','Mrz','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez']

const RANGE_OPTS = [
  { id: 'woche', label: 'Woche' },
  { id: 'monat', label: 'Monat' },
  { id: 'quartal', label: 'Quartal' },
  { id: 'jahr', label: 'Jahr' },
]

function getRangeBounds(range) {
  const today = isoToday()
  const now = new Date(today + 'T00:00:00')
  if (range === 'woche') {
    const ws = weekStart(today)
    return { from: ws, to: addDays(ws, 6) }
  }
  if (range === 'monat') {
    const y = now.getFullYear(), m = now.getMonth() + 1
    return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: today }
  }
  if (range === 'quartal') {
    const y = now.getFullYear(), q = Math.floor(now.getMonth() / 3)
    const qStart = new Date(y, q * 3, 1)
    return { from: qStart.toISOString().slice(0, 10), to: today }
  }
  return { from: `${now.getFullYear()}-01-01`, to: today }
}

function hoursInRange(entries, userId, from, to) {
  return entries.filter(e => e.user_id === userId && e.date >= from && e.date <= to)
    .reduce((s, e) => s + Number(e.hours), 0)
}

function projectHoursInRange(entries, projectId, from, to) {
  return entries.filter(e => e.project_id === projectId && e.date >= from && e.date <= to)
    .reduce((s, e) => s + Number(e.hours), 0)
}

// SOLL-Regeln kommen aus Supabase (hour_rules) mit seed.js-Fallback —
// die Rechenlogik liegt in ../lib/hourAccounts.js.
function ruleFor(hourRules, uid) {
  return normalizeRule(hourRules?.[uid], uid)
}

// ── Tab 2: Einträge — sortier- und filterbare Gesamttabelle ──────────────────
const ENTRY_COLS = [
  { id: 'date', label: 'Datum' },
  { id: 'user', label: 'Person' },
  { id: 'project', label: 'Projekt' },
  { id: 'start_time', label: 'Start' },
  { id: 'end_time', label: 'Ende' },
  { id: 'hours', label: 'Std.' },
  { id: 'description', label: 'Tätigkeit' },
]

function TabEintraege({ onErfassen }) {
  const { entries, invoices, deleteEntry, updateEntry } = useTime()
  const [bearbeite, setBearbeite] = useState(null)   // Zeiteintrag im Bearbeiten-Dialog
  const { projects } = useOps()
  const isMobile = useIsMobile(700)
  const [fUser, setFUser] = useState('')
  const [fProject, setFProject] = useState('')
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')
  const [fText, setFText] = useState('')
  const [sort, setSort] = useState({ col: 'date', dir: 'desc' })

  const projName = id => projects.find(p => p.id === id)?.name || ''
  const { user, displayName } = useAuth()
  // Einträge des eigenen Kontos ohne Team-Zuordnung: Name statt Kennung
  const userName = id => findPerson(id)?.name || (id === user?.id ? displayName : id)

  const filtered = useMemo(() => {
    const txt = fText.trim().toLowerCase()
    const rows = entries.filter(e =>
      (!fUser || e.user_id === fUser) &&
      (!fProject || e.project_id === fProject) &&
      (!fFrom || e.date >= fFrom) &&
      (!fTo || e.date <= fTo) &&
      (!txt || (e.description || '').toLowerCase().includes(txt) || projName(e.project_id).toLowerCase().includes(txt))
    )
    const dir = sort.dir === 'asc' ? 1 : -1
    const val = e => {
      if (sort.col === 'user') return userName(e.user_id)
      if (sort.col === 'project') return projName(e.project_id)
      if (sort.col === 'hours') return Number(e.hours)
      return e[sort.col] || ''
    }
    return [...rows].sort((a, b) => {
      const va = val(a), vb = val(b)
      if (typeof va === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb)) * dir || a.date.localeCompare(b.date) * dir
    })
  }, [entries, fUser, fProject, fFrom, fTo, fText, sort, projects])

  const totalH = filtered.reduce((s, e) => s + Number(e.hours), 0)

  function toggleSort(col) {
    setSort(s => s.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: col === 'date' ? 'desc' : 'asc' })
  }

  return (
    <div>
      {/* Filter */}
      <div style={{ padding: '14px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, marginBottom: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 1fr 1fr 1fr 1.4fr', gap: 8 }}>
          <select style={INPUT} value={fUser} onChange={e => setFUser(e.target.value)}>
            <option value="">Alle Personen</option>
            {allPeople().map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select style={INPUT} value={fProject} onChange={e => setFProject(e.target.value)}>
            <option value="">Alle Projekte</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <DateInput style={INPUT} value={fFrom} onChange={setFFrom} title="Von" placeholder="Von (TT.MM.JJJJ)" />
          <DateInput style={INPUT} value={fTo} onChange={setFTo} title="Bis" placeholder="Bis (TT.MM.JJJJ)" />
          <input style={{ ...INPUT, gridColumn: isMobile ? '1 / -1' : 'auto' }} value={fText} onChange={e => setFText(e.target.value)} placeholder="Suche in Tätigkeit/Projekt…" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, flex: 1 }}>
            {mehrzahl(filtered.length, 'Eintrag', 'Einträge')} · {stunden(totalH)}
          </span>
          <button onClick={() => exportCSV(filtered, invoices, projects)} disabled={!filtered.length} className="lu-tap"
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 6, background: filtered.length ? A18 : 'transparent', border: `1px solid ${filtered.length ? `color-mix(in srgb, ${A} 31%, transparent)` : BORDER}`, color: filtered.length ? A : MUTED, cursor: filtered.length ? 'pointer' : 'default', fontSize: 12 }}>
            <Download size={12} /> CSV
          </button>
        </div>
      </div>

      {/* Tabelle */}
      {filtered.length === 0 ? (
        entries.length === 0 ? (
          <EmptyState icon={Clock} title="Noch keine Zeiten"
            hint="Hier stehen alle erfassten Stunden, sortierbar und zum Herunterladen. Der erste Eintrag entsteht, wenn du Stunden einträgst oder einen Einsatz abschließt."
            action={<Button icon={Plus} onClick={onErfassen}>Stunden eintragen</Button>} />
        ) : (
          <EmptyState icon={Clock} title="Nichts in dieser Auswahl"
            hint="Mit diesen Filtern gibt es keinen Eintrag."
            action={<Button variant="ghost" onClick={() => { setFUser(''); setFProject(''); setFFrom(''); setFTo(''); setFText('') }}>Filter zurücksetzen</Button>} />
        )
      ) : (
        <div style={{ overflowX: 'auto', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 680 }}>
            <thead>
              <tr>
                {ENTRY_COLS.map(c => (
                  <th key={c.id} onClick={() => toggleSort(c.id)}
                    style={{ textAlign: 'left', padding: '10px 12px', borderBottom: `1px solid ${BORDER}`, fontFamily: "'Geist Mono', monospace", fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', color: sort.col === c.id ? A : MUTED, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                    {c.label}{sort.col === c.id && (sort.dir === 'asc' ? <ChevronUp size={10} style={{ verticalAlign: -1 }} /> : <ChevronDown size={10} style={{ verticalAlign: -1 }} />)}
                  </th>
                ))}
                <th style={{ borderBottom: `1px solid ${BORDER}` }} />
              </tr>
            </thead>
            <tbody>
              {filtered.map(e => {
                const u = findPerson(e.user_id)
                return (
                  <tr key={e.id}>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontFamily: "'Geist Mono', monospace", fontSize: 11, color: MUTED, whiteSpace: 'nowrap' }}>{isoToGerman(e.date)}</td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontSize: 12, color: FG, whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Avatar initials={u?.initials} color={u?.color} size={16} src={avatarFor(u?.id)} />
                        {userName(e.user_id)}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontFamily: "'Geist Mono', monospace", fontSize: 10, color: A, whiteSpace: 'nowrap' }}>{projName(e.project_id) || '—'}</td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontFamily: "'Geist Mono', monospace", fontSize: 11, color: MUTED }}>{e.start_time || '—'}</td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontFamily: "'Geist Mono', monospace", fontSize: 11, color: MUTED }}>{e.end_time || '—'}</td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontSize: 12, color: FG, fontWeight: 600 }}>{stunden(e.hours)}</td>
                    <td style={{ padding: '8px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontSize: 12, color: MUTED, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.description}>
                      {e.description || '—'}
                      {e.invoice_id && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: OK, marginLeft: 6 }}>abgerechnet</span>}
                    </td>
                    <td style={{ padding: '8px 8px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)` }}>
                      {!e.invoice_id && (
                        <span style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => setBearbeite(e)} className="lu-btn-ghost lu-tap-icon" title="Bearbeiten" aria-label="Zeiteintrag bearbeiten"
                          style={{ width: 24, height: 24, borderRadius: 4, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Pencil size={10} />
                        </button>
                        <button onClick={() => { if (window.confirm('Diesen Zeiteintrag löschen?')) deleteEntry(e.id) }} className="lu-btn-ghost lu-tap-icon" title="Löschen" aria-label="Zeiteintrag löschen"
                          style={{ width: 24, height: 24, borderRadius: 4, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Trash2 size={10} />
                        </button>
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {bearbeite && (
        <Modal title="Zeiteintrag bearbeiten" onClose={() => setBearbeite(null)} maxWidth={620}>
          <div style={{ padding: 20 }}>
            <LogForm prefill={bearbeite} submitLabel="Speichern"
              onSave={data => updateEntry(bearbeite.id, data)} onClose={() => setBearbeite(null)} />
          </div>
        </Modal>
      )}
    </div>
  )
}

// ── PersonCard ────────────────────────────────────────────────────────────────
function PersonCard({ uid, entries, projects, range, rule }) {
  const u = TEAM.find(t => t.id === uid)
  const t = rule
  const { from, to } = getRangeBounds(range)
  const year = new Date().getFullYear().toString()

  const rangeH = hoursInRange(entries, uid, from, to)
  const yearH = hoursThisYear(entries, uid)
  const weekDays = getWeekDays(weekStart(isoToday()))
  const weekH = hoursThisWeek(entries, uid, weekDays)

  const konto = hasKonto(t) ? kontostand(t, entries, uid) : null
  const annualTarget = ruleYearTarget(t, new Date().getFullYear())
  const kColor = konto === null ? MUTED : konto > 0 ? OK : konto < 0 ? WARN : MUTED

  // Top projects in selected range
  const topProjects = projects
    .map(p => ({ ...p, h: projectHoursInRange(entries, p.id, from, to) }))
    .filter(p => {
      const pEntries = entries.filter(e => e.project_id === p.id && e.user_id === uid && e.date >= from && e.date <= to)
      return pEntries.reduce((s, e) => s + Number(e.hours), 0) > 0
    })
    .map(p => ({
      ...p,
      h: entries.filter(e => e.project_id === p.id && e.user_id === uid && e.date >= from && e.date <= to).reduce((s, e) => s + Number(e.hours), 0)
    }))
    .filter(p => p.h > 0)
    .sort((a, b) => b.h - a.h)
    .slice(0, 5)

  const maxPH = Math.max(...topProjects.map(p => p.h), 1)
  const annualPct = annualTarget ? Math.min(100, (yearH / annualTarget) * 100) : null

  const ROLE_LABELS = { admin: 'Geschäftsführung', manager: 'Management', field: 'Mitarbeiter' }

  return (
    <div style={{ padding: '18px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar initials={u.initials} color={u.color} size={38} src={avatarFor(u.id)} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 500, color: FG }}>{u.name}</div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{ROLE_LABELS[u.role] || u.role}</div>
        </div>
        {konto !== null && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 20, fontWeight: 700, color: kColor, lineHeight: 1 }}>
              {konto > 0 ? '+' : ''}{stunden(konto)}
            </div>
            <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 2 }}>Kontostand {new Date().getFullYear()}</div>
          </div>
        )}
        {t?.type === 'balance' && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 20, fontWeight: 700, color: u.color, lineHeight: 1 }}>{stunden(yearH)}</div>
            <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 2 }}>Jahrestotal</div>
          </div>
        )}
      </div>

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        <div style={{ background: `color-mix(in srgb, ${FG} 3%, transparent)`, borderRadius: 6, padding: '8px 10px' }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 16, fontWeight: 700, color: u.color }}>{stunden(rangeH)}</div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 2 }}>
            {range === 'woche' ? 'Diese Woche' : range === 'monat' ? 'Dieser Monat' : range === 'quartal' ? 'Dieses Quartal' : 'Dieses Jahr'}
          </div>
        </div>
        <div style={{ background: `color-mix(in srgb, ${FG} 3%, transparent)`, borderRadius: 6, padding: '8px 10px' }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 16, fontWeight: 700, color: FG }}>{stunden(weekH)}</div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 2 }}>
            {t?.type === 'weekly' ? `Ziel: ${stunden(t.weekly)} je Woche` : t?.type === 'monthly' ? `Soll: ${stunden(t.monthly)} je bezahltem Monat` : 'Diese Woche'}
          </div>
        </div>
        <div style={{ background: `color-mix(in srgb, ${FG} 3%, transparent)`, borderRadius: 6, padding: '8px 10px' }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 16, fontWeight: 700, color: FG }}>{stunden(yearH)}</div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 2 }}>
            {annualTarget ? `Soll: ${stunden(annualTarget)}` : 'Jahrestotal'}
          </div>
        </div>
      </div>

      {/* Annual progress bar */}
      {annualPct !== null && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
            <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>Jahresfortschritt</span>
            <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: annualPct >= 100 ? OK : u.color }}>{annualPct.toFixed(0)} %</span>
          </div>
          <div style={{ background: `color-mix(in srgb, ${FG} 6%, transparent)`, borderRadius: 4, height: 7, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${annualPct}%`, background: annualPct >= 100 ? OK : u.color, borderRadius: 4, transition: 'width 0.4s' }} />
          </div>
          {konto !== null && (
            <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: kColor, marginTop: 4 }}>
              {konto === 0 ? 'Ausgeglichen' : konto > 0 ? `+${stunden(konto)} Guthaben` : `${stunden(konto)} Rückstand`}
            </div>
          )}
        </div>
      )}

      {/* Top projects */}
      {topProjects.length > 0 && (
        <div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 8 }}>Top Projekte</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {topProjects.map(p => (
              <div key={p.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                  <span style={{ fontSize: 11, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>{p.name}</span>
                  <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: u.color, flexShrink: 0 }}>{stunden(p.h)}</span>
                </div>
                <div style={{ background: `color-mix(in srgb, ${FG} 6%, transparent)`, borderRadius: 2, height: 3 }}>
                  <div style={{ width: `${(p.h / maxPH) * 100}%`, height: '100%', background: u.color, borderRadius: 2, opacity: 0.7 }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {topProjects.length === 0 && (
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>Keine Einträge im gewählten Zeitraum</div>
      )}
    </div>
  )
}

// ── Tab 2: Übersicht ──────────────────────────────────────────────────────────
function KontostandCard({ uid, entries, rule }) {
  const u = TEAM.find(t => t.id === uid)
  const year = new Date().getFullYear()
  const nowMonth = new Date().getMonth() + 1

  const monthDataWithCum = kontoMonthData(rule, entries, uid)
  const konto = monthDataWithCum[nowMonth - 1]?.kum ?? 0
  const kColor = konto > 0 ? OK : konto < 0 ? WARN : MUTED
  const carryover = rule?.carryover || 0

  const ROWSTYLE = { fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, paddingRight: 12, textTransform: 'uppercase', whiteSpace: 'nowrap', verticalAlign: 'middle', paddingBottom: 3 }
  const CELLSTYLE = (i) => ({ fontFamily: "'Geist Mono', monospace", fontSize: 10, textAlign: 'center', padding: '2px 5px', background: i + 1 === nowMonth ? `color-mix(in srgb, ${A} 7%, transparent)` : 'transparent', verticalAlign: 'middle' })

  return (
    <div style={{ padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Avatar initials={u.initials} color={u.color} size={28} src={avatarFor(u.id)} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: FG }}>{u.name}</div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>
            Jahres-Kontostand {year}
            {rule?.type === 'monthly' && ` · Soll ${stunden(rule.monthly)} je bezahltem Monat (${rule.paid_months.length} Monate)`}
            {carryover !== 0 && ` · Übertrag ${new Date().getFullYear() - 1}: −${stunden(carryover)}`}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 24, fontWeight: 700, color: kColor, lineHeight: 1 }}>
            {konto > 0 ? '+' : ''}{stunden(konto)}
          </div>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginTop: 2 }}>{konto >= 0 ? 'Guthaben' : 'Rückstand'}</div>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
          <thead>
            <tr>
              <td style={ROWSTYLE}></td>
              {MONTHS.map((label, i) => (
                <td key={i} style={{ ...CELLSTYLE(i), fontFamily: "'Geist Mono', monospace", fontSize: 9, color: i + 1 === nowMonth ? A : MUTED, fontWeight: i + 1 === nowMonth ? 700 : 400, paddingBottom: 6 }}>{label}</td>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={ROWSTYLE}>Soll (h)</td>
              {monthDataWithCum.map((d, i) => (
                <td key={i} style={{ ...CELLSTYLE(i), color: MUTED }}>{zahl(d.soll)}</td>
              ))}
            </tr>
            <tr>
              <td style={ROWSTYLE}>Ist (h)</td>
              {monthDataWithCum.map((d, i) => (
                <td key={i} style={{ ...CELLSTYLE(i), color: d.ist !== null ? FG : `color-mix(in srgb, ${FG} 20%, transparent)` }}>
                  {d.ist !== null ? zahl(d.ist) : '—'}
                </td>
              ))}
            </tr>
            <tr>
              <td style={ROWSTYLE}>Saldo</td>
              {monthDataWithCum.map((d, i) => (
                <td key={i} style={{ ...CELLSTYLE(i), color: d.saldo === null ? `color-mix(in srgb, ${FG} 20%, transparent)` : d.saldo >= 0 ? OK : WARN, fontWeight: d.saldo !== null ? 500 : 400 }}>
                  {d.saldo === null ? '—' : (d.saldo >= 0 ? `+${zahl(d.saldo)}` : zahl(d.saldo))}
                </td>
              ))}
            </tr>
            <tr>
              <td style={{ ...ROWSTYLE, paddingTop: 6, borderTop: `1px solid ${BORDER}` }}>Konto</td>
              {monthDataWithCum.map((d, i) => (
                <td key={i} style={{ ...CELLSTYLE(i), color: d.kum === null ? `color-mix(in srgb, ${FG} 20%, transparent)` : d.kum > 0 ? OK : d.kum < 0 ? WARN : MUTED, borderTop: `1px solid ${BORDER}` }}>
                  {d.kum === null ? '—' : (d.kum > 0 ? `+${zahl(d.kum)}` : zahl(d.kum))}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PersonenStats() {
  const { entries, hourRules } = useTime()
  const { projects } = useOps()
  const { profile, isAdmin } = useAuth()
  const today = isoToday()
  const [range, setRange] = useState('jahr')

  // Sichtbare Personen: Admins sehen alle, andere sich selbst (über die
  // Profil-Verknüpfung team_id — user.id ist die Auth-UUID, keine TEAM-id)
  const myTeamId = profile?.team_id
  const visibleUids = isAdmin ? TEAM.map(t => t.id) : [myTeamId].filter(Boolean)
  const visibleTeam = TEAM.filter(t => visibleUids.includes(t.id))

  // GF balance (admins only)
  const maltH = hoursThisYear(entries, 'malte')
  const lukasH = hoursThisYear(entries, 'lukas')
  const balanceDiff = maltH - lukasH

  // Kontostand-Detailkarten: alle mit weekly/monthly-Regel (Jona, Anselm, Felix)
  const fieldUids = TEAM.map(t => t.id)
    .filter(uid => hasKonto(ruleFor(hourRules, uid)))
    .filter(uid => isAdmin || myTeamId === uid)

  // Verlaufs-Chart (aus dem früheren Statistiken-Tab): Buckets je Zeitraum
  const chartBuckets = useMemo(() => {
    if (range === 'woche') {
      const ws = weekStart(today)
      const days = getWeekDays(ws)
      const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
      return days.map((d, i) => {
        const hours = {}
        visibleTeam.forEach(p => {
          hours[p.id] = entries.filter(e => e.user_id === p.id && e.date === d).reduce((s, e) => s + Number(e.hours), 0)
        })
        return { label: DAY_LABELS[i], hours }
      })
    }
    if (range === 'monat' || range === 'quartal') {
      const n = range === 'monat' ? 4 : 8
      return Array.from({ length: n }, (_, i) => {
        const ws = weekStart(addDays(today, -(n - 1 - i) * 7))
        const days = getWeekDays(ws)
        const kw = getISOWeek(new Date(ws + 'T00:00:00'))
        const hours = {}
        visibleTeam.forEach(p => {
          hours[p.id] = entries.filter(e => e.user_id === p.id && days.includes(e.date)).reduce((s, e) => s + Number(e.hours), 0)
        })
        return { label: `KW${kw}`, hours }
      })
    }
    const year = new Date().getFullYear()
    return MONTHS.map((label, mi) => {
      const prefix = `${year}-${String(mi + 1).padStart(2, '0')}`
      const hours = {}
      visibleTeam.forEach(p => {
        hours[p.id] = entries.filter(e => e.user_id === p.id && e.date?.startsWith(prefix)).reduce((s, e) => s + Number(e.hours), 0)
      })
      return { label, hours }
    })
  }, [range, entries, visibleUids.join(',')])

  if (!isAdmin && !myTeamId) {
    return (
      <EmptyState icon={UserX} title="Dein Konto ist noch keiner Person im Team zugeordnet"
        hint="Hier stehen deine Stunden je Woche, Monat und Jahr und dein Stundenkonto. Damit sie erscheinen, muss ein Admin dein Konto einmal mit deinem Namen im Team verbinden. Bitte sag dort Bescheid." />
    )
  }

  const RANGE_CHART_LABELS = { woche: 'Diese Woche', monat: 'Letzte 4 Wochen', quartal: 'Letzte 8 Wochen', jahr: `Monatlich ${new Date().getFullYear()}` }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Range selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.12em' }}>Zeitraum:</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {RANGE_OPTS.map(opt => (
            <button key={opt.id} onClick={() => setRange(opt.id)} className={range === opt.id ? 'lu-tap' : 'lu-chip lu-tap'}
              style={{ padding: '5px 13px', borderRadius: 20, border: `1px solid ${range === opt.id ? 'var(--luma-border-strong)' : BORDER}`, background: range === opt.id ? 'var(--luma-surface-2)' : 'transparent', color: range === opt.id ? FG : MUTED, cursor: 'pointer', fontSize: 12, fontWeight: range === opt.id ? 500 : 400, fontFamily: "'Geist', sans-serif" }}>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* GF balance — admin only */}
      {isAdmin && (
        <div style={{ padding: '12px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.12em' }}>GF Balance {new Date().getFullYear()}</div>
          {['malte', 'lukas'].map(uid => {
            const u = TEAM.find(t => t.id === uid)
            const h = uid === 'malte' ? maltH : lukasH
            return (
              <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Avatar initials={u.initials} color={u.color} size={22} src={avatarFor(u.id)} />
                <span style={{ fontSize: 13, color: FG }}>{u.name}</span>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 16, fontWeight: 700, color: u.color }}>{stunden(h)}</span>
              </div>
            )
          })}
          <div style={{ marginLeft: 'auto', fontFamily: "'Geist Mono', monospace", fontSize: 11, color: Math.abs(balanceDiff) < 5 ? OK : WARN }}>
            {Math.abs(balanceDiff) < 2 ? 'Ausgeglichen' : balanceDiff > 0 ? `Malte +${stunden(balanceDiff, 1)}` : `Lukas +${stunden(Math.abs(balanceDiff), 1)}`}
          </div>
        </div>
      )}

      {/* Person cards grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 12 }}>
        {visibleUids.map(uid => (
          <PersonCard key={uid} uid={uid} entries={entries} projects={projects} range={range} rule={ruleFor(hourRules, uid)} />
        ))}
      </div>

      {/* Verlaufs-Chart */}
      {visibleTeam.length > 0 && (
        <div style={{ padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 16 }}>
            {RANGE_CHART_LABELS[range]}
          </div>
          <StackedBarChart weeks={chartBuckets} persons={visibleTeam} />
          <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
            {visibleTeam.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <div style={{ width: 10, height: 10, borderRadius: 2, background: p.color, opacity: 0.85 }} />
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{p.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Kontostand monthly detail tables for field workers */}
      {fieldUids.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Monatliche Soll / Ist / Saldo</div>
          {fieldUids.map(uid => <KontostandCard key={uid} uid={uid} entries={entries} rule={ruleFor(hourRules, uid)} />)}
        </div>
      )}
    </div>
  )
}

// ── ISO week helper ───────────────────────────────────────────────────────────
function getISOWeek(d) {
  const date = new Date(d)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7)
  const week1 = new Date(date.getFullYear(), 0, 4)
  return 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7)
}

// ── Tab 4: Statistiken ────────────────────────────────────────────────────────
function StackedBarChart({ weeks, persons }) {
  const totals = weeks.map(w => persons.reduce((s, p) => s + (w.hours[p.id] || 0), 0))
  const maxH = Math.max(...totals, 1)
  const svgH = 160
  const labelH = 22
  const chartH = svgH - labelH
  const barCount = weeks.length
  const barW = 36
  const gap = 10
  const totalW = barCount * (barW + gap) - gap

  return (
    <svg viewBox={`0 0 ${totalW} ${svgH}`} style={{ width: '100%', height: svgH, overflow: 'visible' }}>
      {weeks.map((week, wi) => {
        const x = wi * (barW + gap)
        let yBottom = chartH
        return (
          <g key={wi}>
            {persons.map(p => {
              const h = week.hours[p.id] || 0
              if (!h) return null
              const barH = Math.max(2, (h / maxH) * chartH)
              yBottom -= barH
              return (
                <rect key={p.id} x={x} y={yBottom} width={barW} height={barH}
                  fill={p.color} opacity={0.85} rx={2} />
              )
            })}
            {totals[wi] > 0 && (
              <text x={x + barW / 2} y={yBottom - 4} textAnchor="middle"
                fontSize={8} style={{ fill: MUTED }} fontFamily="'Geist Mono', monospace">
                {stunden(totals[wi])}
              </text>
            )}
            <text x={x + barW / 2} y={svgH - 4} textAnchor="middle"
              fontSize={8} style={{ fill: MUTED, opacity: 0.7 }} fontFamily="'Geist Mono', monospace">
              {week.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// ── Statistiken · Teil „Projekte" (nur Admin): Umsatz & Gewinn je Projekt ────
// Umsatz  = Stunden × Kundensatz (billing_rates) + Materialkosten-Verkaufswert
// Gewinn  = Umsatz − Materialeinkauf (netto) − Personalkosten
// Personalkosten = Σ Stunden je Person × interner Kostensatz (person_cost_rates)
function TabProjekte() {
  const { entries, costs, rates, costRates, setCostRate } = useTime()
  const { projects } = useOps()
  const isMobile = useIsMobile(700)
  const [range, setRange] = useState('jahr')
  const { from, to } = getRangeBounds(range)

  const fmtEur = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' €'
  const rateFor = p => rates[p?.client_id] ?? 50
  const costRateFor = uid => Number(costRates[uid] ?? 0)

  const rows = projects.map(p => {
    const pEntries = entries.filter(e => e.project_id === p.id && e.date >= from && e.date <= to)
    const pCosts = costs.filter(c => c.project_id === p.id && c.date >= from && c.date <= to)
    const hours = pEntries.reduce((s, e) => s + Number(e.hours), 0)
    if (!hours && !pCosts.length) return null
    const materialBuy = pCosts.reduce((s, c) => s + Number(c.amount_net), 0)
    const materialSale = pCosts.filter(c => c.billable !== false).reduce((s, c) => s + Number(c.amount_net) * Number(c.markup), 0)
    const umsatz = hours * rateFor(p) + materialSale
    const personal = pEntries.reduce((s, e) => s + Number(e.hours) * costRateFor(e.user_id), 0)
    const gewinn = umsatz - materialBuy - personal
    return { p, hours: Math.round(hours * 10) / 10, umsatz, materialBuy, materialSale, personal, gewinn }
  }).filter(Boolean).sort((a, b) => b.umsatz - a.umsatz)

  const sum = rows.reduce((acc, r) => ({
    umsatz: acc.umsatz + r.umsatz, materialBuy: acc.materialBuy + r.materialBuy,
    personal: acc.personal + r.personal, gewinn: acc.gewinn + r.gewinn, hours: acc.hours + r.hours,
  }), { umsatz: 0, materialBuy: 0, personal: 0, gewinn: 0, hours: 0 })

  const missingRates = TEAM.filter(u => !costRates[u.id] && entries.some(e => e.user_id === u.id && e.date >= from && e.date <= to))

  const TH = { textAlign: 'right', padding: '10px 12px', borderBottom: `1px solid ${BORDER}`, fontFamily: "'Geist Mono', monospace", fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', color: MUTED, whiteSpace: 'nowrap' }
  const TD = { textAlign: 'right', padding: '9px 12px', borderBottom: `1px solid color-mix(in srgb, ${BORDER} 55%, transparent)`, fontFamily: "'Geist Mono', monospace", fontSize: 11, whiteSpace: 'nowrap' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Range selector */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.12em' }}>Zeitraum:</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {RANGE_OPTS.map(opt => (
            <button key={opt.id} onClick={() => setRange(opt.id)} className={range === opt.id ? 'lu-tap' : 'lu-chip lu-tap'}
              style={{ padding: '5px 13px', borderRadius: 20, border: `1px solid ${range === opt.id ? 'var(--luma-border-strong)' : BORDER}`, background: range === opt.id ? 'var(--luma-surface-2)' : 'transparent', color: range === opt.id ? FG : MUTED, cursor: 'pointer', fontSize: 12, fontWeight: range === opt.id ? 500 : 400, fontFamily: "'Geist', sans-serif" }}>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {missingRates.length > 0 && (
        <div style={{ padding: '10px 14px', background: `color-mix(in srgb, ${WARN} 8%, transparent)`, border: `1px solid color-mix(in srgb, ${WARN} 30%, transparent)`, borderRadius: 10, fontSize: 12, color: WARN }}>
          Ohne internen Stundenkostensatz (Personalkosten = 0 €): {missingRates.map(u => u.name).join(', ')} — unten pflegen.
        </div>
      )}

      {/* Projekt-Tabelle */}
      {rows.length === 0 ? (
        <EmptyState icon={TrendingUp} title="Keine Daten im Zeitraum" hint="Es gibt weder Stunden noch Materialkosten in diesem Zeitraum." />
      ) : (
        <div style={{ overflowX: 'auto', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 640 }}>
            <thead>
              <tr>
                <th style={{ ...TH, textAlign: 'left' }}>Projekt</th>
                <th style={TH}>Std.</th>
                <th style={TH}>Umsatz</th>
                <th style={TH}>Material (EK)</th>
                <th style={TH}>Personal</th>
                <th style={TH}>Gewinn</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.p.id}>
                  <td style={{ ...TD, textAlign: 'left', fontFamily: "'Geist', sans-serif", fontSize: 12.5, color: FG }}>
                    {r.p.name}
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{r.p.client} · {rateFor(r.p)} €/h</div>
                  </td>
                  <td style={{ ...TD, color: MUTED }}>{stunden(r.hours, 1)}</td>
                  <td style={{ ...TD, color: FG, fontWeight: 600 }}>{fmtEur(r.umsatz)}</td>
                  <td style={{ ...TD, color: MUTED }}>−{fmtEur(r.materialBuy)}</td>
                  <td style={{ ...TD, color: MUTED }}>−{fmtEur(r.personal)}</td>
                  <td style={{ ...TD, color: r.gewinn >= 0 ? OK : WARN, fontWeight: 700 }}>{fmtEur(r.gewinn)}</td>
                </tr>
              ))}
              <tr>
                <td style={{ ...TD, textAlign: 'left', borderBottom: 'none', fontFamily: "'Geist', sans-serif", fontSize: 12.5, color: FG, fontWeight: 600, borderTop: `1px solid ${BORDER}` }}>Gesamt</td>
                <td style={{ ...TD, borderBottom: 'none', color: MUTED, borderTop: `1px solid ${BORDER}` }}>{stunden(sum.hours, 1)}</td>
                <td style={{ ...TD, borderBottom: 'none', color: FG, fontWeight: 700, borderTop: `1px solid ${BORDER}` }}>{fmtEur(sum.umsatz)}</td>
                <td style={{ ...TD, borderBottom: 'none', color: MUTED, borderTop: `1px solid ${BORDER}` }}>−{fmtEur(sum.materialBuy)}</td>
                <td style={{ ...TD, borderBottom: 'none', color: MUTED, borderTop: `1px solid ${BORDER}` }}>−{fmtEur(sum.personal)}</td>
                <td style={{ ...TD, borderBottom: 'none', color: sum.gewinn >= 0 ? OK : WARN, fontWeight: 700, borderTop: `1px solid ${BORDER}` }}>{fmtEur(sum.gewinn)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>
        Umsatz = Stunden × Kundensatz + Material-Verkaufswert · Gewinn = Umsatz − Materialeinkauf − Personalkosten. Einträge ohne Projekt fließen nicht ein.
      </div>

      {/* Interne Stundenkosten je Person (Admin-Einstellung, admin-only RLS) */}
      <div style={{ padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 4 }}>
          Interne Stundenkosten je Person
        </div>
        <div style={{ fontSize: 11, color: MUTED, marginBottom: 12 }}>
          Vollkosten je Arbeitsstunde (Lohn + Nebenkosten). Nur für Admins sichtbar; Basis der Personalkosten oben.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
          {TEAM.map(u => (
            <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Avatar initials={u.initials} color={u.color} size={18} src={avatarFor(u.id)} />
              <span style={{ fontSize: 12, color: FG, flex: 1 }}>{u.name}</span>
              <input type="number" min="0" step="0.5" defaultValue={costRates[u.id] ?? ''}
                placeholder="0"
                onBlur={e => { const v = Number(e.target.value); if (!Number.isNaN(v) && v !== Number(costRates[u.id] ?? 0)) setCostRate(u.id, v) }}
                style={{ ...INPUT, width: 74, padding: '5px 8px', textAlign: 'right' }} />
              <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>€/h</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Tab 3: Statistiken = Personen (alle) + Projekte (nur Admin) ──────────────
function TabStatistiken() {
  const { isAdmin } = useAuth()
  const [seg, setSeg] = useState('personen')
  const activeSeg = seg === 'projekte' && !isAdmin ? 'personen' : seg
  return (
    <div>
      {isAdmin && (
        <div style={{ display: 'flex', gap: 3, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 999, padding: 4, marginBottom: 18, width: 'fit-content' }}>
          {[['personen', 'Personen'], ['projekte', 'Projekte (€)']].map(([id, label]) => (
            <button key={id} onClick={() => setSeg(id)} className={activeSeg === id ? 'lu-tap' : 'lu-tab lu-tap'}
              style={{ padding: '7px 16px', border: 'none', borderRadius: 999, background: activeSeg === id ? 'var(--luma-surface-2)' : 'transparent', color: activeSeg === id ? FG : MUTED, fontFamily: "'Geist', sans-serif", fontSize: 13, fontWeight: activeSeg === id ? 600 : 400, cursor: 'pointer' }}>
              {label}
            </button>
          ))}
        </div>
      )}
      {activeSeg === 'personen' ? <PersonenStats /> : <TabProjekte />}
    </div>
  )
}


// ── Seite ─────────────────────────────────────────────────────────────────────
// Drei Reiter für alle: Heute (bestätigen), Einträge, Statistiken.
// Die Abrechnung ist ein eigener Bereich (/time?bereich=abrechnung), den nur
// die Geschäftsführung sieht und erreicht.
const REITER = [['heute', 'Heute'], ['eintraege', 'Einträge'], ['statistiken', 'Statistiken']]

export default function TimePage() {
  const [params, setParams] = useSearchParams()
  const { entries } = useTime()
  const { isAdmin } = useAuth()
  const isMobile = useIsMobile(700)

  const inAbrechnung = isAdmin && params.get('bereich') === 'abrechnung'
  const tab = REITER.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'heute'
  const setTab = id => setParams(id === 'heute' ? {} : { tab: id })
  const offen = entries.filter(e => !e.invoice_id).length

  if (inAbrechnung) {
    return (
      <Seite isMobile={isMobile}>
        <PageHeader title="Abrechnung" isMobile={isMobile}
          eyebrow={
            <button type="button" onClick={() => setParams({})} className="lu-tap"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: 0, background: 'transparent', border: 'none', color: MUTED, cursor: 'pointer', font: 'inherit' }}>
              <ChevronLeft size={14} /> Zeiten
            </button>
          } />
        <Abrechnung />
      </Seite>
    )
  }

  return (
    <Seite isMobile={isMobile}>
      <PageHeader title="Zeiten" isMobile={isMobile}
        actions={isAdmin && (
          <Button variant="ghost" icon={Receipt} onClick={() => setParams({ bereich: 'abrechnung' })} data-test="zeiten-abrechnung">
            Abrechnung{offen > 0 ? ` · ${zahl(offen)} offen` : ''}
          </Button>
        )} />

      <Tabs tabs={REITER} active={tab} onChange={setTab} isMobile={isMobile} style={{ marginBottom: isMobile ? 16 : 24 }} />

      {tab === 'heute' && <Heute isMobile={isMobile} onEintraege={() => setTab('eintraege')} />}
      {tab === 'eintraege' && <TabEintraege onErfassen={() => setTab('heute')} />}
      {tab === 'statistiken' && <TabStatistiken />}
    </Seite>
  )
}
