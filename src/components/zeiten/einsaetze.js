// Welche Einsätze auf der Startansicht von „Zeiten“ stehen.
// Reine Logik ohne React, geprüft mit scripts/test-zeiten.mjs.
import { vorschlagStunden, dauerStunden } from '../../lib/einsatzAbschluss.js'

const plusTage = (iso, n) => {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Eigene Einsätze von heute (bestätigt oder nicht) und noch unbestätigte der
 * letzten Tage. Bestätigt heißt: Es gibt einen eigenen Zeiteintrag mit Bezug
 * auf den Einsatz.
 *
 * @param {object} a
 * @param {object[]} a.jobs     Einsätze (assigned_users, date, status, start_time, end_time, planned_hours)
 * @param {object[]} a.entries  Zeiteinträge (job_id, user_id, hours)
 * @param {string[]} a.ich      Kennungen, unter denen die Person eingeteilt sein kann (Team-Kürzel, Konto)
 * @param {string} a.heute      ISO-Datum
 * @param {number} [a.tage=7]   so viele Tage zurück werden unbestätigte Einsätze gezeigt
 * @returns {{job: object, ich: string, geplant: number|null, gebucht: object[], summe: number, bestaetigt: boolean, istHeute: boolean}[]}
 */
export function meineEinsaetze({ jobs, entries, ich, heute, tage = 7 }) {
  const ids = (ich || []).filter(Boolean)
  if (!ids.length) return []
  const ab = plusTage(heute, -tage)
  const liste = []
  for (const job of jobs || []) {
    if (!job?.date || job.status === 'cancelled') continue
    if (job.date > heute || job.date < ab) continue
    const wer = ids.find(id => (job.assigned_users || []).includes(id))
    if (!wer) continue
    const gebucht = (entries || []).filter(e => e.job_id === job.id && ids.includes(e.user_id))
    const istHeute = job.date === heute
    if (gebucht.length && !istHeute) continue
    const v = vorschlagStunden(job)[wer]
    liste.push({
      job, ich: wer, istHeute, gebucht,
      geplant: typeof v === 'number' && v > 0 ? v : null,
      summe: gebucht.reduce((s, e) => s + Number(e.hours || 0), 0),
      bestaetigt: gebucht.length > 0,
    })
  }
  return liste.sort((a, b) =>
    b.job.date.localeCompare(a.job.date) || String(a.job.start_time || '').localeCompare(String(b.job.start_time || '')))
}

/**
 * Der Zeiteintrag, den „Stunden bestätigen“ bucht. Uhrzeiten des Einsatzes
 * gehen nur mit, wenn die bestätigten Stunden zu ihnen passen.
 */
export function eintragFuer(zeile, stunden) {
  const { job, ich } = zeile
  const passt = dauerStunden(job.start_time, job.end_time) === stunden
  return {
    user_id: ich, project_id: job.project_id || null, job_id: job.id,
    date: job.date, hours: stunden, description: job.title || 'Einsatz',
    start_time: passt ? job.start_time : null, end_time: passt ? job.end_time : null,
  }
}
