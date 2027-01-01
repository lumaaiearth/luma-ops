// Ausgaben der Zeiten-Seite: CSV, Stundennachweis und Kundenreport zum Drucken.
import { TASK_TYPES } from '../../data/seed.js'
import { findPerson } from '../../lib/people.js'
import { isoToGerman } from '../ui.jsx'
import { stunden, zahl } from './format.js'

// ── Kundenreport: Tätigkeiten aus Freitext-Beschreibungen ableiten ───────────
// Stichwort-Mapping auf die TASK_TYPES-Kategorien; ein Eintrag kann mehrere
// Tätigkeiten nennen → Stunden werden anteilig verteilt (im Report als „ca.").
const ACTIVITY_KEYWORDS = [
  { id: 'maehen',       words: ['mäh', 'maeh', 'rasen'] },
  { id: 'beikraut',     words: ['beikraut', 'beikräut', 'unkraut', 'jäten', 'jaeten', 'wildkraut'] },
  { id: 'giessen',      words: ['gieß', 'giess', 'wässer', 'waesser', 'bewässer', 'bewaesser'] },
  { id: 'pflanzung',    words: ['pflanzung', 'gepflanzt', 'pflanzen', 'stauden', 'gehölz', 'gehoelz'] },
  { id: 'reinigung',    words: ['reinig', 'müll', 'muell', 'laub', 'sauber'] },
  { id: 'monitoring',   words: ['monitoring', 'kontrolle', 'rundgang', 'bonitur', 'doku'] },
  { id: 'installation', words: ['install', 'montage', 'aufbau', 'einbau'] },
  { id: 'beratung',     words: ['beratung', 'meeting', 'termin', 'abstimmung', 'besprechung'] },
  { id: 'pflege',       words: ['pflege', 'schnitt', 'rückschnitt', 'rueckschnitt', 'hecke', 'baum'] },
  { id: 'bestellung',   words: ['bestell', 'einkauf', 'besorg'] },
]

function activityBreakdown(entries) {
  const byType = {}
  for (const e of entries) {
    const text = (e.description || '').toLowerCase()
    const matched = ACTIVITY_KEYWORDS.filter(k => k.words.some(w => text.includes(w))).map(k => k.id)
    const ids = matched.length ? matched : ['sonstiges']
    const share = Number(e.hours) / ids.length
    ids.forEach(id => { byType[id] = (byType[id] || 0) + share })
  }
  return Object.entries(byType)
    .map(([id, h]) => ({ id, label: TASK_TYPES.find(t => t.id === id)?.label || 'Sonstiges', hours: Math.round(h * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours)
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Druckbarer, kundentauglicher Standort-Report (ersetzt den Rechnungsfokus):
// alle Einsätze des Zeitraums, Jahresverlauf, Stunden nach Tätigkeit,
// optional Drive-Fotolink. €-Beträge nur bei explizitem Opt-in (Admin).
export function exportKundenReport({ project, entries, costs, rate, from, to, showAmounts, photoLink }) {
  const fmtDe = iso => new Date(iso + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const totalHours = Math.round(entries.reduce((s, e) => s + Number(e.hours), 0) * 10) / 10
  const visitDates = [...new Set(entries.map(e => e.date))].sort()
  const acts = activityBreakdown(entries)
  const maxAct = Math.max(...acts.map(a => a.hours), 1)

  // Jahresverlauf: Stunden je Monat über den gewählten Zeitraum
  const months = []
  {
    let cur = from.slice(0, 7)
    const last = to.slice(0, 7)
    while (cur <= last && months.length < 24) {
      months.push(cur)
      const [y, m] = cur.split('-').map(Number)
      cur = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
    }
  }
  const monthHours = months.map(m => ({
    m,
    label: new Date(m + '-01T00:00:00').toLocaleDateString('de-DE', { month: 'short' }) + (m.endsWith('-01') || m === months[0] ? ` ${m.slice(2, 4)}` : ''),
    h: Math.round(entries.filter(e => e.date?.startsWith(m)).reduce((s, e) => s + Number(e.hours), 0) * 10) / 10,
  }))
  const maxMonth = Math.max(...monthHours.map(x => x.h), 1)

  // Einsatz-Liste: nach Datum gruppiert, Beschreibungen zusammengeführt
  const byDate = visitDates.map(d => {
    const dayEntries = entries.filter(e => e.date === d)
    const h = Math.round(dayEntries.reduce((s, e) => s + Number(e.hours), 0) * 10) / 10
    const descs = [...new Set(dayEntries.map(e => (e.description || '').trim()).filter(Boolean))]
    return { d, h, desc: descs.join(' · ') || 'Pflegeeinsatz' }
  })

  const materialSale = (costs || []).filter(c => c.billable !== false && c.date >= from && c.date <= to)
    .reduce((s, c) => s + Number(c.amount_net) * Number(c.markup), 0)
  const workValue = totalHours * rate
  const fmtEur = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
    <title>LUMA — Pflegereport ${esc(project.name)}</title>
    <style>
      body { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 12px; color: #111111; margin: 36px; }
      h1 { font-size: 20px; font-weight: 600; margin: 0 0 2px; }
      h2 { font-size: 13px; font-weight: 600; margin: 26px 0 8px; text-transform: uppercase; letter-spacing: 0.06em; color: #567F4A; }
      .brand { color: #567F4A; font-size: 11px; letter-spacing: 0.2em; text-transform: uppercase; margin-bottom: 14px; }
      .meta { color: #7B766D; font-size: 11px; margin-bottom: 4px; }
      .kpis { display: flex; gap: 28px; margin: 16px 0 4px; }
      .kpi b { display: block; font-size: 20px; font-weight: 600; }
      .kpi span { font-size: 10px; color: #7B766D; text-transform: uppercase; letter-spacing: 0.05em; }
      table { width: 100%; border-collapse: collapse; }
      th { text-align: left; padding: 5px 8px; border-bottom: 2px solid #EEF3F6; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #7B766D; }
      td { padding: 6px 8px; border-bottom: 1px solid #EEF3F6; vertical-align: top; }
      .bars { display: flex; align-items: flex-end; gap: 6px; height: 110px; margin-top: 8px; }
      .bar { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; }
      .bar i { display: block; width: 100%; background: #67A469; border-radius: 3px 3px 0 0; min-height: 2px; }
      .bar em { font-style: normal; font-size: 8.5px; color: #7B766D; margin-top: 3px; white-space: nowrap; }
      .bar b { font-size: 9px; font-weight: 600; color: #567F4A; margin-bottom: 2px; }
      .act { margin-bottom: 6px; }
      .act .lbl { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 2px; }
      .act .track { background: #EEF3F6; border-radius: 3px; height: 7px; }
      .act .fill { background: #67A469; height: 100%; border-radius: 3px; }
      .note { color: #7B766D; font-size: 10px; margin-top: 6px; }
      .photo { margin-top: 8px; padding: 10px 12px; background: #EEF3F6; border: 1px solid #BBE2D8; border-radius: 6px; font-size: 11px; }
      a { color: #567F4A; }
      @media print { body { margin: 18px; } }
    </style></head><body>
    <div class="brand">LUMA</div>
    <h1>Pflegereport — ${esc(project.name)}</h1>
    <div class="meta">${esc(project.location || '')}${project.client ? ` · ${esc(project.client)}` : ''}</div>
    <div class="meta">Zeitraum: ${fmtDe(from)} – ${fmtDe(to)} · Erstellt am ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })}</div>

    <div class="kpis">
      <div class="kpi"><b>${visitDates.length}</b><span>Einsatztage</span></div>
      <div class="kpi"><b>${stunden(totalHours)}</b><span>Arbeitsstunden</span></div>
      ${showAmounts ? `<div class="kpi"><b>${fmtEur(workValue + materialSale)}</b><span>Leistungswert</span></div>` : ''}
    </div>

    ${photoLink ? `<div class="photo">Foto-Dokumentation der Fläche: <a href="${esc(photoLink)}">${esc(photoLink)}</a></div>` : ''}

    <h2>Stunden nach Tätigkeit (ca.)</h2>
    ${acts.map(a => `
      <div class="act">
        <div class="lbl"><span>${esc(a.label)}</span><span>ca. ${stunden(a.hours)}</span></div>
        <div class="track"><div class="fill" style="width:${Math.round((a.hours / maxAct) * 100)}%"></div></div>
      </div>`).join('')}
    <div class="note">Zuordnung automatisch aus den Einsatzbeschreibungen abgeleitet; Einsätze mit mehreren Tätigkeiten anteilig verteilt.</div>

    <h2>Verlauf — Stunden je Monat</h2>
    <div class="bars">
      ${monthHours.map(x => `<div class="bar">${x.h ? `<b>${zahl(x.h)}</b>` : ''}<i style="height:${Math.round((x.h / maxMonth) * 82)}px"></i><em>${esc(x.label)}</em></div>`).join('')}
    </div>

    <h2>Alle Arbeitseinsätze</h2>
    <table>
      <thead><tr><th style="width:90px">Datum</th><th>Tätigkeit</th><th style="width:60px;text-align:right">Std.</th></tr></thead>
      <tbody>
        ${byDate.map(r => `<tr><td>${fmtDe(r.d)}</td><td>${esc(r.desc)}</td><td style="text-align:right">${stunden(r.h)}</td></tr>`).join('')}
      </tbody>
    </table>

    ${showAmounts ? `
    <h2>Beträge</h2>
    <table>
      <tbody>
        <tr><td>Arbeitsleistung (${stunden(totalHours)} × ${fmtEur(rate)})</td><td style="text-align:right">${fmtEur(workValue)}</td></tr>
        ${materialSale > 0 ? `<tr><td>Material (Weitergabe)</td><td style="text-align:right">${fmtEur(materialSale)}</td></tr>` : ''}
        <tr><td><b>Summe netto</b></td><td style="text-align:right"><b>${fmtEur(workValue + materialSale)}</b></td></tr>
      </tbody>
    </table>` : ''}

    <div class="note" style="margin-top:22px">LUMA — naturnahe Grünflächen · luma-biome.de</div>
    <script>window.onload = () => window.print()</script>
  </body></html>`
  const w = window.open('', '_blank')
  w.document.write(html)
  w.document.close()
}

export function exportCSV(filteredEntries, allInvoices, projects) {
  const invMap = Object.fromEntries(allInvoices.map(inv => [inv.id, inv.invoice_number]))
  const rows = [
    ['Datum', 'Person', 'Projekt', 'Kunde', 'Stunden', 'Tätigkeit', 'Abgerechnet', 'Rechnung-Nr', 'Bezahlt'],
    ...filteredEntries.map(e => {
      const user = findPerson(e.user_id)
      const project = projects.find(p => p.id === e.project_id)
      const inv = e.invoice_id ? allInvoices.find(i => i.id === e.invoice_id) : null
      return [
        e.date, user?.name || e.user_id, project?.name || e.project_id,
        project?.client || '', e.hours, e.description || '',
        e.invoice_id ? 'Ja' : 'Nein',
        inv?.invoice_number || '',
        inv?.date_paid ? inv.date_paid : (e.invoice_id ? 'Offen' : ''),
      ]
    })
  ]
  const csv = '﻿' + rows.map(r =>
    r.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';')
  ).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `luma-zeiten-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function exportPDF(filteredEntries, allInvoices, filterLabel, projects) {
  const invMap = Object.fromEntries(allInvoices.map(inv => [inv.id, inv]))
  const totalHours = filteredEntries.reduce((s, e) => s + Number(e.hours), 0)
  const rows = filteredEntries.map(e => {
    const user = findPerson(e.user_id)
    const project = projects.find(p => p.id === e.project_id)
    const inv = e.invoice_id ? invMap[e.invoice_id] : null
    return `<tr>
      <td>${isoToGerman(e.date)}</td>
      <td>${user?.name || e.user_id}</td>
      <td>${project?.name || e.project_id}</td>
      <td>${stunden(e.hours)}</td>
      <td>${e.description || '—'}</td>
      <td>${inv?.invoice_number || (e.invoice_id ? '…' : '—')}</td>
      <td style="color:${inv?.date_paid ? '#67A469' : (e.invoice_id ? '#DC7D2A' : '#7B766D')}">${inv?.date_paid ? `Bezahlt ${isoToGerman(inv.date_paid)}` : (e.invoice_id ? 'Offen' : '—')}</td>
    </tr>`
  }).join('')
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
    <title>LUMA Stundennachweis</title>
    <style>
      body { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 12px; color: #111111; margin: 32px; }
      h1 { font-size: 18px; font-weight: 600; margin-bottom: 4px; }
      .meta { color: #7B766D; font-size: 11px; margin-bottom: 20px; }
      table { width: 100%; border-collapse: collapse; }
      th { text-align: left; padding: 6px 10px; border-bottom: 2px solid #EEF3F6; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #7B766D; }
      td { padding: 7px 10px; border-bottom: 1px solid #EEF3F6; vertical-align: top; }
      tr:last-child td { border-bottom: none; }
      .total { margin-top: 16px; font-weight: 600; font-size: 13px; }
      @media print { body { margin: 16px; } }
    </style></head><body>
    <h1>LUMA Ops — Stundennachweis</h1>
    <div class="meta">${filterLabel} · Erstellt: ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
    <table>
      <thead><tr><th>Datum</th><th>Person</th><th>Projekt</th><th>Std.</th><th>Tätigkeit</th><th>Rechnung</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="total">Gesamt: ${stunden(totalHours)}</div>
    <script>window.onload = () => window.print()</script>
  </body></html>`
  const w = window.open('', '_blank')
  w.document.write(html)
  w.document.close()
}
