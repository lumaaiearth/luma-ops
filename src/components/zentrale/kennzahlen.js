// Kennzahlen und Teamauswertung der Zentrale. Reine Logik ohne React,
// geprüft mit scripts/test-zentrale.mjs. Geld und Stundensätze kommen hier
// nicht vor.
import { STALE_TAGE } from '../../lib/sensorSeries.js'

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Montag bis Sonntag der Woche, in der `jetzt` liegt, als ISO-Tage. */
export function wochentage(jetzt = new Date()) {
  const d = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => { const t = new Date(d); t.setDate(d.getDate() + i); return iso(t) })
}

/**
 * @param {object} d
 * @param {object[]} d.jobs
 * @param {object[]} d.entries   nur die Zeiteinträge, die die Person sehen darf
 * @param {object[]} d.sensors
 * @param {object[]|null} d.baeume   null = Kataster nicht geladen oder nicht erreichbar
 */
export function kennzahlen(d, jetzt = new Date()) {
  const woche = wochentage(jetzt)
  const [von, bis] = [woche[0], woche[6]]
  const inWoche = (tag) => tag >= von && tag <= bis

  const wochenJobs = (d.jobs || []).filter(j => j.date && inWoche(j.date) && j.status !== 'cancelled')
  const erledigt = wochenJobs.filter(j => j.status === 'done').length

  const wochenZeit = (d.entries || []).filter(e => e.date && inWoche(String(e.date).slice(0, 10)))
  const stunden = wochenZeit.reduce((s, e) => s + (Number(e.hours) || 0), 0)
  const bestaetigt = wochenZeit.filter(e => e.job_id).reduce((s, e) => s + (Number(e.hours) || 0), 0)

  const sensoren = d.sensors || []
  const grenze = jetzt.getTime() - STALE_TAGE * 86400000
  const online = sensoren.filter(s => s.last_updated && new Date(s.last_updated).getTime() >= grenze).length

  return {
    einsaetze: wochenJobs.length ? { offen: wochenJobs.length - erledigt, erledigt, gesamt: wochenJobs.length } : null,
    stunden: wochenZeit.length ? { summe: stunden, bestaetigt, personen: new Set(wochenZeit.map(e => e.user_id)).size } : null,
    baeume: d.baeume?.length ? { anzahl: d.baeume.length, standorte: new Set(d.baeume.map(b => b.standort_id)).size } : null,
    sensoren: sensoren.length ? { online, gesamt: sensoren.length } : null,
  }
}

/** Stunden dieser Woche je Person, meiste zuerst. */
export function stundenJePerson(entries, jetzt = new Date()) {
  const woche = wochentage(jetzt)
  const je = new Map()
  for (const e of entries || []) {
    const tag = String(e.date || '').slice(0, 10)
    if (!e.user_id || tag < woche[0] || tag > woche[6]) continue
    je.set(e.user_id, (je.get(e.user_id) || 0) + (Number(e.hours) || 0))
  }
  return [...je].map(([id, h]) => ({ id, stunden: h })).sort((a, b) => b.stunden - a.stunden || String(a.id).localeCompare(String(b.id)))
}

/** Stunden dieser Woche je Tag (Mo–So), für die eigene Woche. */
export function stundenJeTag(entries, jetzt = new Date()) {
  const woche = wochentage(jetzt)
  return woche.map(tag => ({
    tag, stunden: (entries || []).filter(e => String(e.date || '').slice(0, 10) === tag).reduce((s, e) => s + (Number(e.hours) || 0), 0),
  }))
}

/** Wer heute wo eingeteilt ist: je Person die Einsätze von heute. */
export function heuteImEinsatz(jobs, heute) {
  const je = new Map()
  for (const j of jobs || []) {
    if (j.date !== heute || j.status === 'cancelled') continue
    for (const id of j.assigned_users || []) {
      if (!je.has(id)) je.set(id, [])
      je.get(id).push(j)
    }
  }
  return [...je].map(([id, liste]) => ({
    id, jobs: liste.sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || ''))),
  }))
}

/**
 * Zustand eines Sensors in Worten – nur, wenn ein Grenzwert hinterlegt ist.
 * Ohne Grenzwert gibt es keine Aussage (null), auch kein „in Ordnung“.
 * @returns {{stufe:'ok'|'warning'|'critical', text:string, grenze:number|null}|null}
 */
export function sensorZustand(sensor) {
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  const low = num(sensor?.threshold_low), high = num(sensor?.threshold_high), wert = num(sensor?.value)
  if (low == null && high == null) return null
  if (wert == null) return null
  const stufe = sensor.status === 'critical' ? 'critical' : sensor.status === 'warning' ? 'warning' : 'ok'
  const drunter = low != null && wert < low, drueber = high != null && wert > high
  if (stufe === 'ok' && !drunter && !drueber) return { stufe, text: 'In Ordnung', grenze: null }
  if (drunter) return { stufe: stufe === 'ok' ? 'warning' : stufe, text: sensor.type === 'soil_moisture' ? 'Braucht Wasser' : 'Unter dem Mindestwert', grenze: low }
  if (drueber) return { stufe: stufe === 'ok' ? 'warning' : stufe, text: sensor.type === 'soil_moisture' ? 'Zu nass' : 'Über dem Höchstwert', grenze: high }
  // Status auffällig, Wert aber wieder im Rahmen: die Meldung steht noch, bis sie sich zurücksetzt.
  return { stufe, text: stufe === 'critical' ? 'Kritisch gemeldet' : 'Auffällig gemeldet', grenze: null }
}
