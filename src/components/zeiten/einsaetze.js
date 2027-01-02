// Welche Einsätze auf der Startansicht von „Zeiten“ stehen.
// Reine Logik ohne React, geprüft mit scripts/test-zeiten.mjs.
import { vorschlagStunden, zeiteintrag, fehltNoch, alleBestaetigt } from '../../lib/einsatzAbschluss.js'

const plusTage = (iso, n) => {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Eigene Einsätze von heute (bestätigt oder nicht) und noch unbestätigte der
 * letzten Tage. Bestätigt heißt: Es gibt einen eigenen Zeiteintrag mit Bezug
 * auf den Einsatz. Erledigt ist der Einsatz, sobald alle Eingeteilten bestätigt
 * haben; bis dahin nennt `fehlt`, auf wen er wartet.
 *
 * @param {object} a
 * @param {object[]} a.jobs     Einsätze (assigned_users, date, status, start_time, end_time, planned_hours)
 * @param {object[]} a.entries  Zeiteinträge (job_id, user_id, hours)
 * @param {string[]} a.ich      Kennungen, unter denen die Person eingeteilt sein kann (Team-Kürzel, Konto)
 * @param {string} a.heute      ISO-Datum
 * @param {number} [a.tage=7]   so viele Tage zurück werden unbestätigte Einsätze gezeigt
 * @returns {{job: object, ich: string, geplant: number|null, gebucht: object[], summe: number, bestaetigt: boolean, istHeute: boolean, fehlt: string[], erledigt: boolean}[]}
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
      // Die anderen Eingeteilten, die noch nicht bestätigt haben (ohne mich)
      fehlt: fehltNoch(job, entries).filter(p => !ids.includes(p)),
      erledigt: job.status === 'done' || job.status === 'archived',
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
  return zeiteintrag(zeile.job, zeile.ich, stunden)
}

/**
 * Was „Stunden bestätigen“ und „Zurücknehmen“ am Einsatz selbst ändern.
 * Bestätigen schließt ihn, wenn danach niemand mehr fehlt; Zurücknehmen
 * öffnet einen erledigten Einsatz wieder.
 *
 * @param {object} job
 * @param {object[]} eintraege  Zeiteinträge NACH dem Bestätigen oder Zurücknehmen
 * @param {boolean} [zurueckgenommen=false]
 * @returns {'done'|'planned'|null} neuer Status oder null, wenn er bleibt
 */
export function statusNachBestaetigung(job, eintraege, zurueckgenommen = false) {
  const offen = !job.status || job.status === 'planned' || job.status === 'in_progress'
  if (zurueckgenommen) return job.status === 'done' && !alleBestaetigt(job, eintraege) ? 'planned' : null
  return offen && alleBestaetigt(job, eintraege) ? 'done' : null
}

/** „Jona“, „Jona und Anselm“, „Jona, Anselm und Felix“ */
export function aufzaehlung(namen) {
  const n = (namen || []).filter(Boolean)
  return n.length <= 1 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`
}
