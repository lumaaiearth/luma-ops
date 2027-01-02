// ─────────────────────────────────────────────────────────────────────────────
// Einsatz abschließen: Vorschlag der Stunden je Person, der Zeiteintrag und
// die Frage, wer noch fehlt.
//
// Reine Logik ohne React, geprüft mit scripts/test-einsatz-abschluss.mjs.
// Es gibt einen Weg, einen Einsatz zu schließen: Stunden mit Bezug auf den
// Einsatz buchen (time_entries.job_id) und ihn auf „erledigt“ setzen. Ihn
// gehen der Dialog (src/components/EinsatzAbschliessen.jsx, für alle auf
// einmal) und „Stunden bestätigen“ auf der Zeiten-Seite (jede Person für
// sich; erledigt ist der Einsatz, sobald niemand mehr fehlt).
// ─────────────────────────────────────────────────────────────────────────────

const viertel = (h) => Math.round(h * 4) / 4

/** Dauer zwischen zwei Uhrzeiten "HH:MM" in Stunden; null, wenn nicht bestimmbar. */
export function dauerStunden(start, ende) {
  const m = (t) => {
    const r = /^(\d{1,2}):(\d{2})/.exec(t || '')
    return r ? Number(r[1]) * 60 + Number(r[2]) : null
  }
  const a = m(start), b = m(ende)
  if (a == null || b == null || b <= a) return null
  return viertel((b - a) / 60)
}

/**
 * Vorschlag: Stunden je eingeteilter Person.
 *   1. Start- und Endzeit am Einsatz → diese Dauer für jede Person
 *   2. sonst Soll-Stunden des Einsatzes, gleich auf die Personen verteilt
 *   3. sonst leer — dann trägt man selbst ein, statt eine Zahl zu raten
 * Bereits gebuchte Stunden einer Person werden abgezogen, damit ein zweites
 * Abschließen nichts doppelt bucht.
 *
 * @param {object} job       Einsatz (start_time, end_time, planned_hours, assigned_users)
 * @param {object[]} gebucht time_entries mit job_id dieses Einsatzes
 * @returns {Record<string, number|''>}
 */
export function vorschlagStunden(job, gebucht = []) {
  const personen = job?.assigned_users || []
  if (!personen.length) return {}
  const dauer = dauerStunden(job.start_time, job.end_time)
  const soll = Number(job.planned_hours) || 0
  const jePerson = dauer != null ? dauer : soll > 0 ? viertel(soll / personen.length) : null

  const schon = {}
  for (const e of gebucht) schon[e.user_id] = (schon[e.user_id] || 0) + Number(e.hours || 0)

  const v = {}
  for (const p of personen) {
    if (jePerson == null) { v[p] = ''; continue }
    const rest = viertel(jePerson - (schon[p] || 0))
    v[p] = rest > 0 ? rest : ''
  }
  return v
}

/**
 * Der Zeiteintrag einer Person auf einen Einsatz. Die Uhrzeiten des Einsatzes
 * gehen nur mit, wenn die gebuchten Stunden zu ihnen passen.
 *
 * @param {object} job
 * @param {string} person            Kennung, unter der die Person eingeteilt ist
 * @param {number|string} stunden
 * @param {{datum?: string, taetigkeit?: string}} [angaben]
 */
export function zeiteintrag(job, person, stunden, { datum, taetigkeit } = {}) {
  const h = Number(stunden)
  const passt = dauerStunden(job.start_time, job.end_time) === h
  return {
    user_id: person, project_id: job.project_id || null, job_id: job.id,
    date: datum || job.date, hours: h,
    description: (taetigkeit || '').trim() || job.title || 'Einsatz',
    start_time: passt ? job.start_time : null, end_time: passt ? job.end_time : null,
  }
}

/**
 * Wer von den Eingeteilten hat noch keine Stunden auf den Einsatz gebucht?
 *
 * @param {object} job          Einsatz (id, assigned_users)
 * @param {object[]} eintraege  Zeiteinträge (job_id, user_id, hours)
 * @returns {string[]} Kennungen in der Reihenfolge der Einteilung
 */
export function fehltNoch(job, eintraege = []) {
  const hat = new Set((eintraege || []).filter((e) => e.job_id === job?.id && Number(e.hours) > 0).map((e) => e.user_id))
  return (job?.assigned_users || []).filter((p) => !hat.has(p))
}

/** Erledigt ist ein Einsatz, wenn jemand eingeteilt ist und alle Eingeteilten Stunden gebucht haben. */
export function alleBestaetigt(job, eintraege = []) {
  return (job?.assigned_users || []).length > 0 && fehltNoch(job, eintraege).length === 0
}
