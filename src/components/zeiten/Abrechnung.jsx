// Abrechnung gegenüber Kunden: Abschnitt der Seite „Abrechnung“
// (src/pages/AbrechnungPage.jsx), nur für die Geschäftsführung.
import { useState } from 'react'
import { Plus, Trash2, Check, FileText, Download, Printer, FileBarChart } from 'lucide-react'
import { useTime } from '../../context/TimeContext.jsx'
import { useOps } from '../../context/OpsContext.jsx'
import { A, SURFACE, BORDER, FG, MUTED, A08, A18, A20, OK, WARN } from '../../lib/theme.js'
import { Modal, ModalActions, EmptyState, DateInput, Avatar, Tabs, isoToGerman } from '../ui.jsx'
import { findPerson, allPeople, avatarFor } from '../../lib/people.js'
import { isoToday } from '../../lib/storage.js'
import { useIsMobile } from '../../lib/useBreakpoint.js'
import { INPUT, LABEL } from './stil.js'
import { stunden, zahl, mehrzahl } from './format.js'
import { exportCSV, exportPDF, exportKundenReport } from './export.js'

// Vier Abschnitte statt fünf Blöcken untereinander: Es ist immer nur einer offen.
const BEREICHE = [['offen', 'Offen und Rechnungen'], ['material', 'Material'], ['berichte', 'Berichte'], ['saetze', 'Stundensätze']]

export default function Abrechnung() {
  const { entries, invoices, costs, rates, createInvoice, markPaid, deleteInvoice, addCost, deleteCost, markCostsBilled, setRate } = useTime()
  const { projects, clients } = useOps()
  const [filterProject, setFilterProject] = useState('')
  const [filterUser, setFilterUser] = useState('')
  const [filterFrom, setFilterFrom] = useState('')
  const [filterTo, setFilterTo] = useState('')
  const [newInvoice, setNewInvoice] = useState(null) // { project_id, entry_ids, cost_ids }
  const isMobile = useIsMobile(700)
  const [seg, setSeg] = useState('offen')
  const [invForm, setInvForm] = useState({ invoice_number: '', date_issued: isoToday(), amount: '', notes: '' })
  const [costForm, setCostForm] = useState({ project_id: '', date: isoToday(), description: '', amount_net: '', markup: '1.5' })
  // Kundenreport pro Standort/Projekt
  const [repForm, setRepForm] = useState({ project_id: '', from: `${new Date().getFullYear()}-01-01`, to: isoToday(), amounts: false, photos: true })

  const fmtEur = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
  const rateFor = p => rates[p?.client_id] ?? 50
  const saleValue = c => Number(c.amount_net) * Number(c.markup)

  function submitCost(e) {
    e.preventDefault()
    if (!costForm.amount_net) return
    addCost({
      project_id: costForm.project_id || null,
      date: costForm.date,
      description: costForm.description,
      amount_net: Number(costForm.amount_net),
      markup: Number(costForm.markup) || 1.5,
    })
    setCostForm(f => ({ ...f, description: '', amount_net: '' }))
  }

  const filteredForExport = entries.filter(e =>
    (!filterProject || e.project_id === filterProject) &&
    (!filterUser || e.user_id === filterUser) &&
    (!filterFrom || e.date >= filterFrom) &&
    (!filterTo || e.date <= filterTo)
  ).sort((a, b) => a.date.localeCompare(b.date))

  const exportLabel = [
    filterProject ? projects.find(p => p.id === filterProject)?.name : 'Alle Projekte',
    filterUser ? findPerson(filterUser)?.name : 'Alle Personen',
    filterFrom || filterTo ? `${isoToGerman(filterFrom) || '…'} – ${isoToGerman(filterTo) || '…'}` : null,
  ].filter(Boolean).join(' · ')

  // Group unbilled entries + material costs by project
  const unbilled = entries.filter(e => !e.invoice_id)
  const unbilledCosts = costs.filter(c => !c.invoice_id && c.billable !== false)
  const unbilledByProject = projects.map(p => {
    const pEntries = unbilled.filter(e => e.project_id === p.id && (!filterUser || e.user_id === filterUser))
    const pCosts = unbilledCosts.filter(c => c.project_id === p.id)
    if (!pEntries.length && !pCosts.length) return null
    const totalHours = pEntries.reduce((s, e) => s + Number(e.hours), 0)
    const materialSum = pCosts.reduce((s, c) => s + saleValue(c), 0)
    const suggestion = Math.round((totalHours * rateFor(p) + materialSum) * 100) / 100
    return { project: p, entries: pEntries, costs: pCosts, totalHours, materialSum, suggestion }
  }).filter(Boolean)

  // Einträge/Kosten ohne Projektzuordnung sichtbar machen (fallen sonst durchs Raster)
  const orphanEntries = unbilled.filter(e => !e.project_id)
  const orphanCosts = unbilledCosts.filter(c => !c.project_id)

  function openInvoiceForm(projectId, entryIds, costIds, suggestion) {
    setNewInvoice({ project_id: projectId, entry_ids: entryIds, cost_ids: costIds })
    setInvForm({ invoice_number: '', date_issued: isoToday(), amount: suggestion ? String(suggestion) : '', notes: '' })
  }

  function submitInvoice(e) {
    e.preventDefault()
    const project = projects.find(p => p.id === newInvoice.project_id)
    const inv = createInvoice({
      project_id: newInvoice.project_id,
      entry_ids: newInvoice.entry_ids,
      client: project?.client || '',
      invoice_number: invForm.invoice_number,
      date_issued: invForm.date_issued,
      amount: Number(invForm.amount),
      notes: invForm.notes,
      total_hours: entries.filter(e => newInvoice.entry_ids.includes(e.id)).reduce((s, e) => s + Number(e.hours), 0),
    })
    if (newInvoice.cost_ids?.length && inv?.id) markCostsBilled(newInvoice.cost_ids, inv.id)
    setNewInvoice(null)
  }

  const filteredInvoices = invoices.filter(inv => !filterProject || inv.project_id === filterProject)

  const wahlProjekt = (
    <select style={INPUT} value={filterProject} onChange={e => setFilterProject(e.target.value)} aria-label="Projekt">
      <option value="">Alle Projekte</option>
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
  const wahlPerson = (
    <select style={INPUT} value={filterUser} onChange={e => setFilterUser(e.target.value)} aria-label="Person">
      <option value="">Alle Personen</option>
      {allPeople().map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
    </select>
  )
  const offeneGruppen = unbilledByProject.filter(g => !filterProject || g.project.id === filterProject)

  return (
    <div data-test="zeiten-abrechnung-bereich">
      <Tabs tabs={BEREICHE} active={seg} onChange={setSeg} isMobile={isMobile} />

      {seg === 'offen' && (<>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8, marginBottom: 20, maxWidth: 520 }}>
        {wahlProjekt}
        {wahlPerson}
      </div>

      {/* Unbilled hours */}
      {offeneGruppen.length > 0 && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 10 }}>Nicht abgerechnet</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {offeneGruppen.map(({ project, entries: pEntries, costs: pCosts, totalHours, materialSum, suggestion }) => (
              <div key={project.id} style={{ padding: '14px 16px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: FG }}>{project.name}</div>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>
                      {[project.client, `${rateFor(project)} €/h`, materialSum > 0 ? `Material ${fmtEur(materialSum)}` : null].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 16, fontWeight: 700, color: WARN }}>{fmtEur(suggestion)}</div>
                      <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{stunden(totalHours)} × {rateFor(project)} € {materialSum > 0 ? '+ Material' : ''}</div>
                    </div>
                    <button
                      onClick={() => openInvoiceForm(project.id, pEntries.map(e => e.id), pCosts.map(c => c.id), suggestion)}
                      className="lu-btn-primary" style={{ padding: '6px 12px', borderRadius: 6, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                      Rechnung erstellen
                    </button>
                  </div>
                </div>
                {pCosts.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
                    {pCosts.map(c => (
                      <div key={c.id} style={{ display: 'flex', gap: 10, fontSize: 12, color: MUTED }}>
                        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 80 }}>{isoToGerman(c.date)}</span>
                        <span style={{ color: FG }}>{fmtEur(saleValue(c))}</span>
                        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10 }}>({fmtEur(c.amount_net)} × {zahl(c.markup)})</span>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.description}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {pEntries.map(entry => {
                    const user = findPerson(entry.user_id)
                    return (
                      <div key={entry.id} style={{ display: 'flex', gap: 10, fontSize: 12, color: MUTED }}>
                        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 80 }}>{isoToGerman(entry.date)}</span>
                        <Avatar initials={user?.initials} color={user?.color} size={18} src={avatarFor(user?.id)} />
                        <span style={{ color: FG, fontWeight: 500 }}>{stunden(entry.hours)}</span>
                        <span style={{ flex: 1 }}>{entry.description}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ohne Projektzuordnung — nichts darf durchs Raster fallen */}
      {(orphanEntries.length > 0 || orphanCosts.length > 0) && (
        <div style={{ marginBottom: 28, padding: '14px 16px', background: `color-mix(in srgb, ${WARN} 7%, transparent)`, border: `1px solid color-mix(in srgb, ${WARN} 30%, transparent)`, borderRadius: 14 }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: WARN, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 8 }}>
            Ohne Projekt: bitte Projekt nachtragen
          </div>
          {orphanEntries.map(e => {
            const user = findPerson(e.user_id)
            return (
              <div key={e.id} style={{ display: 'flex', gap: 10, fontSize: 12, color: MUTED, marginBottom: 3 }}>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 80 }}>{isoToGerman(e.date)}</span>
                <span style={{ color: FG, fontWeight: 500 }}>{user?.name} · {stunden(e.hours)}</span>
                <span style={{ flex: 1 }}>{e.description}</span>
              </div>
            )
          })}
          {orphanCosts.map(c => (
            <div key={c.id} style={{ display: 'flex', gap: 10, fontSize: 12, color: MUTED, marginBottom: 3 }}>
              <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 80 }}>{isoToGerman(c.date)}</span>
              <span style={{ color: FG, fontWeight: 500 }}>{fmtEur(saleValue(c))}</span>
              <span style={{ flex: 1 }}>{c.description}</span>
            </div>
          ))}
        </div>
      )}

      {/* Existing invoices */}
      <div>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 10 }}>Rechnungen</div>
        {filteredInvoices.length === 0 && (
          <EmptyState icon={FileText} title="Noch keine Rechnungen" hint="Hier stehen alle gestellten Rechnungen mit Betrag und Zahlstand. Eine Rechnung entsteht oben aus den Stunden eines Projekts, die noch nicht abgerechnet sind." />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {[...filteredInvoices].sort((a, b) => b.date_issued.localeCompare(a.date_issued)).map(inv => {
            const project = projects.find(p => p.id === inv.project_id)
            const paid = !!inv.date_paid
            return (
              <div key={inv.id} style={{ padding: '14px 16px', background: SURFACE, border: `1px solid ${paid ? `color-mix(in srgb, ${OK} 20%, transparent)` : BORDER}`, borderRadius: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 3 }}>
                    <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 12, color: FG, fontWeight: 500 }}>{inv.invoice_number}</span>
                    <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, padding: '2px 7px', borderRadius: 10, background: paid ? `color-mix(in srgb, ${OK} 12%, transparent)` : `color-mix(in srgb, ${WARN} 12%, transparent)`, color: paid ? OK : WARN, border: `1px solid ${paid ? `color-mix(in srgb, ${OK} 25%, transparent)` : `color-mix(in srgb, ${WARN} 25%, transparent)`}` }}>
                      {paid ? `bezahlt ${isoToGerman(inv.date_paid)}` : 'offen'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: MUTED }}>
                    {project?.name} · {inv.client} · {stunden(inv.total_hours)} · {isoToGerman(inv.date_issued)}
                    {inv.amount ? ` · ${fmtEur(inv.amount)}` : ''}
                  </div>
                  {inv.notes && <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>{inv.notes}</div>}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {!paid && (
                    <button onClick={() => markPaid(inv.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 6, background: `color-mix(in srgb, ${OK} 10%, transparent)`, border: `1px solid color-mix(in srgb, ${OK} 25%, transparent)`, color: OK, cursor: 'pointer', fontSize: 12 }}>
                      <Check size={11} /> Als bezahlt
                    </button>
                  )}
                  <button onClick={() => { if (window.confirm('Diese Rechnung löschen? Die Einträge gelten danach wieder als nicht abgerechnet.')) deleteInvoice(inv.id) }}
                    className="lu-btn-ghost" style={{ width: 28, height: 28, borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      </>)}

      {seg === 'material' && (<>
      {/* Materialkosten erfassen (nur Admin sichtbar — RLS) */}
      <div style={{ marginBottom: 28, padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 12 }}>
          Materialkosten (Einkauf netto × Faktor = Weitergabe an Kunde)
        </div>
        <form onSubmit={submitCost} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr 1.6fr 0.9fr 0.6fr auto', gap: 8, alignItems: 'end', marginBottom: 12 }}>
          <div>
            <label style={LABEL}>Projekt</label>
            <select style={INPUT} value={costForm.project_id} onChange={e => setCostForm(f => ({ ...f, project_id: e.target.value }))}>
              <option value="">— wählen —</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label style={LABEL}>Datum</label>
            <DateInput style={INPUT} value={costForm.date} onChange={v => setCostForm(f => ({ ...f, date: v }))} />
          </div>
          <div>
            <label style={LABEL}>Beschreibung</label>
            <input style={INPUT} value={costForm.description} onChange={e => setCostForm(f => ({ ...f, description: e.target.value }))} placeholder="z. B. Tropfschlauch" />
          </div>
          <div>
            <label style={LABEL}>Netto €</label>
            <input type="number" min="0" step="0.01" style={INPUT} value={costForm.amount_net} onChange={e => setCostForm(f => ({ ...f, amount_net: e.target.value }))} placeholder="0,00" required />
          </div>
          <div>
            <label style={LABEL}>Faktor</label>
            <input type="number" min="1" step="0.1" style={INPUT} value={costForm.markup} onChange={e => setCostForm(f => ({ ...f, markup: e.target.value }))} />
          </div>
          <button type="submit" aria-label="Materialkosten hinzufügen" className="lu-btn-primary lu-tap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 14px', borderRadius: 6, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 500 }}>
            <Plus size={13} />{isMobile && ' Hinzufügen'}
          </button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {costs.slice(0, 12).map(c => {
            const project = projects.find(p => p.id === c.project_id)
            return (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '2px 10px' : 10, flexWrap: isMobile ? 'wrap' : 'nowrap', fontSize: 12, color: MUTED, padding: '5px 0', borderBottom: `1px dashed ${BORDER}` }}>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, minWidth: 80 }}>{isoToGerman(c.date)}</span>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: A, minWidth: 90 }}>{project?.name || '— kein Projekt'}</span>
                <span style={{ color: FG, fontWeight: 500, minWidth: 90 }}>{fmtEur(saleValue(c))}</span>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10 }}>({fmtEur(c.amount_net)} × {zahl(c.markup)})</span>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.description}</span>
                {c.invoice_id
                  ? <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: OK }}>abgerechnet</span>
                  : (
                    <button onClick={() => { if (window.confirm('Diese Materialkosten löschen?')) deleteCost(c.id) }} aria-label="Materialkosten löschen" className="lu-btn-ghost lu-tap-icon" style={{ width: 24, height: 24, borderRadius: 4, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Trash2 size={10} />
                    </button>
                  )}
              </div>
            )
          })}
          {costs.length === 0 && <div style={{ fontSize: 12, color: MUTED }}>Noch keine Materialkosten. Sie erscheinen hier, sobald du oben einen Einkauf einträgst.</div>}
        </div>
      </div>

      </>)}

      {seg === 'berichte' && (<>
      {/* Filters + Export */}
      <div style={{ padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, marginBottom: 20 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 10 }}>Stundennachweis</div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr 1fr', gap: 8, marginBottom: 12 }}>
          {wahlProjekt}
          {wahlPerson}
          <DateInput style={INPUT} value={filterFrom} onChange={setFilterFrom} placeholder="Von (TT.MM.JJJJ)" title="Von Datum" />
          <DateInput style={INPUT} value={filterTo} onChange={setFilterTo} placeholder="Bis (TT.MM.JJJJ)" title="Bis Datum" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, flex: '1 1 140px' }}>
            {mehrzahl(filteredForExport.length, 'Eintrag', 'Einträge')} · {stunden(filteredForExport.reduce((s, e) => s + Number(e.hours), 0))}
          </span>
          <button
            onClick={() => exportCSV(filteredForExport, invoices, projects)}
            disabled={!filteredForExport.length} className="lu-tap"
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 6, background: filteredForExport.length ? A18 : 'transparent', border: `1px solid ${filteredForExport.length ? `color-mix(in srgb, ${A} 31%, transparent)` : BORDER}`, color: filteredForExport.length ? A : MUTED, cursor: filteredForExport.length ? 'pointer' : 'default', fontSize: 12 }}>
            <Download size={12} /> CSV
          </button>
          <button
            onClick={() => exportPDF(filteredForExport, invoices, exportLabel, projects)}
            disabled={!filteredForExport.length} className="lu-tap"
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 6, background: filteredForExport.length ? `color-mix(in srgb, ${FG} 5%, transparent)` : 'transparent', border: `1px solid ${BORDER}`, color: filteredForExport.length ? FG : MUTED, cursor: filteredForExport.length ? 'pointer' : 'default', fontSize: 12 }}>
            <Printer size={12} /> PDF / Drucken
          </button>
        </div>
      </div>

      {/* Kundenreport pro Standort */}
      <div style={{ padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <FileBarChart size={14} color={A} />
          <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: A, letterSpacing: '0.15em', textTransform: 'uppercase' }}>Kundenreport pro Standort</span>
        </div>
        <div style={{ fontSize: 11, color: MUTED, marginBottom: 12 }}>
          Zum Drucken für Kunden: alle Einsätze, Jahresverlauf, Stunden nach Tätigkeit. Beträge stehen nur darin, wenn du sie unten anhakst.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(180px, 1.6fr) 1fr 1fr auto', gap: 8, alignItems: 'end' }}>
          <div>
            <label style={LABEL}>Standort / Projekt *</label>
            <select style={INPUT} value={repForm.project_id} onChange={e => setRepForm(f => ({ ...f, project_id: e.target.value }))}>
              <option value="">— wählen —</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.client ? ` · ${p.client}` : ''}</option>)}
            </select>
          </div>
          <div>
            <label style={LABEL}>Von</label>
            <DateInput style={INPUT} value={repForm.from} onChange={v => setRepForm(f => ({ ...f, from: v }))} />
          </div>
          <div>
            <label style={LABEL}>Bis</label>
            <DateInput style={INPUT} value={repForm.to} onChange={v => setRepForm(f => ({ ...f, to: v }))} />
          </div>
          <button
            onClick={() => {
              const project = projects.find(p => p.id === repForm.project_id)
              if (!project) return
              const repEntries = entries.filter(e => e.project_id === project.id && e.date >= repForm.from && e.date <= repForm.to)
              exportKundenReport({
                project,
                entries: repEntries,
                costs: costs.filter(c => c.project_id === project.id),
                rate: rates[project.client_id] ?? 50,
                from: repForm.from, to: repForm.to,
                showAmounts: repForm.amounts,
                photoLink: repForm.photos ? (project.bilder_link || null) : null,
              })
            }}
            disabled={!repForm.project_id}
            className="lu-btn-primary lu-tap"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap', padding: '9px 16px', borderRadius: 6, background: repForm.project_id ? A : 'transparent', border: repForm.project_id ? 'none' : `1px solid ${BORDER}`, color: repForm.project_id ? 'var(--luma-on-a)' : MUTED, cursor: repForm.project_id ? 'pointer' : 'default', fontSize: 13, fontWeight: 500 }}>
            <Printer size={13} /> Report erzeugen
          </button>
        </div>
        <div style={{ display: 'flex', gap: 18, marginTop: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: MUTED, cursor: 'pointer' }}>
            <input type="checkbox" checked={repForm.amounts} onChange={e => setRepForm(f => ({ ...f, amounts: e.target.checked }))} />
            Beträge ausweisen (€)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: MUTED, cursor: 'pointer' }}>
            <input type="checkbox" checked={repForm.photos} onChange={e => setRepForm(f => ({ ...f, photos: e.target.checked }))} />
            Foto-Doku-Link mit ausgeben (falls hinterlegt)
          </label>
        </div>
      </div>

      </>)}

      {seg === 'saetze' && (<>
      {/* Stundensätze je Kunde */}
      <div style={{ marginBottom: 28, padding: '16px 20px', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 12 }}>
          Stundensätze je Kunde (Standard 50 €/h)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
          {clients.map(c => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: FG, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
              <input
                type="number" min="0" step="1" defaultValue={rates[c.id] ?? 50}
                onBlur={e => { const v = Number(e.target.value); if (v && v !== (rates[c.id] ?? 50)) setRate(c.id, v) }}
                style={{ ...INPUT, width: 70, padding: '5px 8px', textAlign: 'right' }} />
              <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>€/h</span>
            </div>
          ))}
        </div>
      </div>

      </>)}

      {/* Invoice form modal */}
      {newInvoice && (
        <Modal eyebrow="Rechnung erstellen" onClose={() => setNewInvoice(null)} maxWidth={460}>
            <form onSubmit={submitInvoice} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={LABEL}>Rechnungsnummer *</label>
                  <input style={INPUT} value={invForm.invoice_number} onChange={e => setInvForm(f => ({ ...f, invoice_number: e.target.value }))} placeholder="RE-2026-004" required />
                </div>
                <div>
                  <label style={LABEL}>Datum *</label>
                  <DateInput style={INPUT} value={invForm.date_issued} onChange={v => setInvForm(f => ({ ...f, date_issued: v }))} required />
                </div>
              </div>
              <div>
                <label style={LABEL}>Betrag (€)</label>
                <input type="number" min="0" step="0.01" style={INPUT} value={invForm.amount} onChange={e => setInvForm(f => ({ ...f, amount: e.target.value }))} placeholder="0,00" />
              </div>
              <div>
                <label style={LABEL}>Notizen</label>
                <input style={INPUT} value={invForm.notes} onChange={e => setInvForm(f => ({ ...f, notes: e.target.value }))} placeholder="z. B. Pflege KW 22" />
              </div>
              <div style={{ padding: '10px 14px', background: A08, border: `1px solid ${A20}`, borderRadius: 6, fontFamily: "'Geist Mono', monospace", fontSize: 11, color: MUTED }}>
                {stunden(entries.filter(e => newInvoice.entry_ids.includes(e.id)).reduce((s, e) => s + Number(e.hours), 0))} werden als abgerechnet markiert
              </div>
              <ModalActions onCancel={() => setNewInvoice(null)} submitLabel="Rechnung anlegen" />
            </form>
        </Modal>
      )}
    </div>
  )
}
