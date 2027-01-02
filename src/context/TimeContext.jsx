import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { sb, sbUpsert, sbDelete, sbUpdate } from '../lib/supabase.js'
import { genId } from '../lib/storage.js'
import { useAuth } from './AuthContext.jsx'
import { neuesProtokoll, merke, bestaetigt, verworfen, ladeBeginn, mische, raeumeAuf } from '../lib/lokaleAenderungen.js'

// `zuruecknehmen` (optional) stellt die Anzeige auf den Stand vor der Änderung
// zurück, damit kein nie gespeicherter Eintrag stehen bleibt.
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

const nimmRaus  = (setzen, id)  => () => setzen(prev => prev.filter(x => x.id !== id))
const stelleHer = (setzen, alt) => () => { if (alt) setzen(prev => prev.map(x => x.id === alt.id ? alt : x)) }
const legeZurueck = (setzen, alt) => () => { if (alt) setzen(prev => prev.some(x => x.id === alt.id) ? prev : [alt, ...prev]) }

const TimeContext = createContext(null)

export function TimeProvider({ children }) {
  const [entries, setEntries] = useState([])
  const [invoices, setInvoices] = useState([])
  // hour_rules aus Supabase ({team_id: row}); Fallback auf seed.js siehe hourAccounts.js
  const [hourRules, setHourRules] = useState({})
  // Nur für Admins gefüllt — RLS liefert anderen Rollen schlicht 0 Zeilen.
  const [costs, setCosts] = useState([])
  const [rates, setRates] = useState({})
  // Interne Stundenkosten je Person ({team_id: €/h}) — admin-only (RLS)
  const [costRates, setCostRates] = useState({})

  const { user } = useAuth()

  // Eigene Änderungen an Zeiteinträgen, die ein spät eintreffendes Laden nicht
  // verlieren darf (siehe src/lib/lokaleAenderungen.js). Ohne das verschwand ein
  // gerade bestätigter Eintrag wieder, wenn die Antwort auf das Laden vom
  // Seitenstart erst nach dem Tipp ankam.
  const eigene = useRef(neuesProtokoll())
  // Schreibt und hält die Änderung im Protokoll, bis klar ist, ob sie gespeichert wurde.
  // Scheitert das Schreiben, wird die Anzeige zurückgenommen und eine Meldung gezeigt (dbErr).
  function schreibe(aenderung, vorgang, zuruecknehmen) {
    vorgang.then(
      () => bestaetigt(eigene.current, aenderung),
      (err) => { verworfen(eigene.current, aenderung); dbErr('time', 'write', zuruecknehmen)(err) },
    )
  }

  // Lädt bei jedem Wechsel der Anmeldung neu. Früher lief das nur einmal beim
  // Start — vor dem Login kamen 0 Zeilen zurück, und bis zum Neuladen standen
  // dann die Demodaten aus seed.js da.
  useEffect(() => {
    if (!user?.id) { setEntries([]); setInvoices([]); return }
    let abgeloest = false
    async function load() {
      const beginn = ladeBeginn(eigene.current)
      try {
        const [eRows, iRows, rRows, cRows, brRows, pcRows] = await Promise.all([
          sb.from('time_entries').select('*').order('date', { ascending: false }),
          sb.from('invoices').select('*').order('date_issued', { ascending: false }),
          sb.from('hour_rules').select('*'),
          sb.from('project_costs').select('*').order('date', { ascending: false }),
          sb.from('billing_rates').select('*'),
          sb.from('person_cost_rates').select('*'),
        ])
        // Leer heißt leer. Früher standen bei 0 Zeilen die Demo-Einträge und
        // Demo-Rechnungen aus seed.js da — als wären es echte.
        if (eRows.error) dbErr('time_entries', 'read')(eRows.error)
        if (iRows.error) dbErr('invoices', 'read')(iRows.error)
        // Ein inzwischen abgelöstes Laden (anderes Konto) zählt nicht mehr.
        if (abgeloest) return
        // Die Antwort ersetzt die Liste nicht blind: Was seit Beginn dieses Ladens
        // hier angelegt, geändert oder zurückgenommen wurde, bleibt bestehen.
        setEntries(mische(eRows.data || [], eigene.current, beginn))
        raeumeAuf(eigene.current, beginn)
        setInvoices(iRows.data || [])
        setHourRules(Object.fromEntries((rRows.data || []).map(r => [r.team_id, r])))
        setCosts(cRows.data || [])
        setRates(Object.fromEntries((brRows.data || []).map(r => [r.client_id, Number(r.hourly_rate)])))
        setCostRates(Object.fromEntries((pcRows.data || []).map(r => [r.team_id, Number(r.hourly_cost)])))
      } catch (e) {
        dbErr('Zeiterfassung', 'read')(e)
      }
    }
    load()
    return () => { abgeloest = true }
  }, [user?.id])

  // Realtime
  useEffect(() => {
    const channel = sb.channel('time-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, payload => {
        setEntries(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(e => e.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [payload.new, ...prev.filter(e => e.id !== payload.new.id)]
          return prev.map(e => e.id === payload.new.id ? payload.new : e)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, payload => {
        setInvoices(prev => {
          if (payload.eventType === 'DELETE') return prev.filter(i => i.id !== payload.old.id)
          if (payload.eventType === 'INSERT') return [payload.new, ...prev.filter(i => i.id !== payload.new.id)]
          return prev.map(i => i.id === payload.new.id ? payload.new : i)
        })
      })
      .subscribe()
    return () => sb.removeChannel(channel)
  }, [])

  function logTime(data) {
    const entry = { ...data, id: genId(), created_at: new Date().toISOString(), invoice_id: null }
    setEntries(prev => [entry, ...prev])
    schreibe(merke(eigene.current, 'neu', entry.id, entry), sbUpsert('time_entries', [entry]), nimmRaus(setEntries, entry.id))
    return entry
  }

  function updateEntry(id, changes) {
    const alt = entries.find(e => e.id === id)
    setEntries(prev => prev.map(e => e.id === id ? { ...e, ...changes } : e))
    schreibe(merke(eigene.current, 'aendern', id, changes), sbUpdate('time_entries', id, changes), stelleHer(setEntries, alt))
  }

  function deleteEntry(id) {
    const alt = entries.find(e => e.id === id)
    setEntries(prev => prev.filter(e => e.id !== id))
    schreibe(merke(eigene.current, 'weg', id), sbDelete('time_entries', id), legeZurueck(setEntries, alt))
  }

  function createInvoice(data) {
    const inv = { ...data, id: genId(), date_paid: null, created_at: new Date().toISOString() }
    setInvoices(prev => [inv, ...prev])
    sbUpsert('invoices', [inv]).catch(dbErr('time','write'))
    setEntries(prev => prev.map(e => data.entry_ids.includes(e.id) ? { ...e, invoice_id: inv.id } : e))
    data.entry_ids.forEach(eid => sbUpdate('time_entries', eid, { invoice_id: inv.id }).catch(dbErr('time','write')))
    return inv
  }

  function markPaid(invoiceId) {
    const date_paid = new Date().toISOString().slice(0, 10)
    const alt = invoices.find(inv => inv.id === invoiceId)
    setInvoices(prev => prev.map(inv => inv.id === invoiceId ? { ...inv, date_paid } : inv))
    sbUpdate('invoices', invoiceId, { date_paid }).catch(dbErr('time','write', stelleHer(setInvoices, alt)))
  }

  function deleteInvoice(invoiceId) {
    setEntries(prev => prev.map(e => e.invoice_id === invoiceId ? { ...e, invoice_id: null } : e))
    setInvoices(prev => prev.filter(inv => inv.id !== invoiceId))
    sbDelete('invoices', invoiceId).catch(dbErr('time','write'))
    entries.filter(e => e.invoice_id === invoiceId).forEach(e =>
      sbUpdate('time_entries', e.id, { invoice_id: null }).catch(dbErr('time','write'))
    )
    setCosts(prev => prev.map(c => c.invoice_id === invoiceId ? { ...c, invoice_id: null } : c))
    costs.filter(c => c.invoice_id === invoiceId).forEach(c =>
      sbUpdate('project_costs', c.id, { invoice_id: null }).catch(dbErr('time','write'))
    )
  }

  // ── Materialkosten (admin-only, RLS) ──
  function addCost(data) {
    const cost = { markup: 1.5, billable: true, ...data, id: genId(), invoice_id: null, created_at: new Date().toISOString() }
    setCosts(prev => [cost, ...prev])
    sbUpsert('project_costs', [cost]).catch(dbErr('time','write', nimmRaus(setCosts, cost.id)))
    return cost
  }

  function deleteCost(id) {
    const alt = costs.find(c => c.id === id)
    setCosts(prev => prev.filter(c => c.id !== id))
    sbDelete('project_costs', id).catch(dbErr('time','write', legeZurueck(setCosts, alt)))
  }

  function markCostsBilled(costIds, invoiceId) {
    setCosts(prev => prev.map(c => costIds.includes(c.id) ? { ...c, invoice_id: invoiceId } : c))
    costIds.forEach(cid => sbUpdate('project_costs', cid, { invoice_id: invoiceId }).catch(dbErr('time','write')))
  }

  // ── Stundensatz je Kunde (admin-only, RLS) ──
  function setRate(clientId, hourlyRate) {
    setRates(prev => ({ ...prev, [clientId]: hourlyRate }))
    sb.from('billing_rates')
      .upsert({ client_id: clientId, hourly_rate: hourlyRate, updated_at: new Date().toISOString() }, { onConflict: 'client_id' })
      .then(({ error }) => { if (error) dbErr('billing_rates','write')(error) })
  }

  // ── Interner Stundenkostensatz je Person (admin-only, RLS) ──
  function setCostRate(teamId, hourlyCost) {
    setCostRates(prev => ({ ...prev, [teamId]: hourlyCost }))
    sb.from('person_cost_rates')
      .upsert({ team_id: teamId, hourly_cost: hourlyCost, updated_at: new Date().toISOString() }, { onConflict: 'team_id' })
      .then(({ error }) => { if (error) dbErr('person_cost_rates','write')(error) })
  }

  // ── SOLL-Stunden-Regel je Person aktualisieren (intern) ──
  function saveHourRule(teamId, changes) {
    setHourRules(prev => ({ ...prev, [teamId]: { ...(prev[teamId] || { team_id: teamId }), ...changes } }))
    sb.from('hour_rules')
      .upsert({ team_id: teamId, ...changes, updated_at: new Date().toISOString() }, { onConflict: 'team_id' })
      .then(({ error }) => { if (error) dbErr('hour_rules','write')(error) })
  }

  return (
    <TimeContext.Provider value={{ entries, invoices, hourRules, costs, rates, costRates, logTime, updateEntry, deleteEntry, createInvoice, markPaid, deleteInvoice, addCost, deleteCost, markCostsBilled, setRate, setCostRate, saveHourRule }}>
      {children}
    </TimeContext.Provider>
  )
}

export const useTime = () => useContext(TimeContext)
