// Testdaten für das Dashboard im Fixture-Modus (VITE_BIOME_FIXTURE=1).
// Erfundene Einsätze und Aufgaben, keine Kundendaten. Wird nur im
// Abnahme-Build geladen und ändert die gemeinsamen Daten in karte.json nicht.
//
// Die Daten hängen am heutigen Tag, damit „heute“ und „überfällig“ stimmen.
//
// Varianten (localStorage `luma_abnahme_dashboard`):
//   (leer)   keine Einsätze, keine Aufgaben (wie bisher)
//   'eins'   ein Einsatz heute, eine eigene Aufgabe heute fällig
//   'viel'   zwei Einsätze heute, einer morgen, einer nächste Woche;
//            drei Aufgaben (eine überfällig, eine heute, eine später)

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (heute, tage) => { const d = new Date(heute); d.setDate(d.getDate() + tage); return iso(d) }

// Der Testnutzer aus AuthContext (Fixture-Zweig).
const ICH = '00000000-0000-4000-8000-0000000000ff'

export function dashboardVariante() {
  try { return localStorage.getItem('luma_abnahme_dashboard') || '' } catch { return '' }
}

export function dashboardFixture(heute = new Date(), variante = dashboardVariante()) {
  if (variante !== 'eins' && variante !== 'viel') return null
  const einsatz = (id, title, tage, mehr = {}) => ({
    id, title, date: plus(heute, tage), status: 'planned', job_type: 'pflege',
    project_id: 'test-nord', assigned_users: [ICH], start_time: '08:00', end_time: '12:00',
    created_at: '2026-10-01T08:00:00Z', ...mehr,
  })
  const aufgabe = (id, title, tage, mehr = {}) => ({
    id, title, status: 'not_started', priority: 'medium', due_date: plus(heute, tage),
    owner_id: ICH, assigned_users: [ICH], project_id: 'test-nord', sort_order: 0,
    created_at: '2026-10-01T08:00:00Z', ...mehr,
  })

  if (variante === 'eins') {
    return {
      jobs: [einsatz('test-einsatz-1', 'Testeinsatz Pflegegang Nord', 0)],
      tasks: [aufgabe('test-aufgabe-1', 'Testaufgabe Gießplan prüfen', 0)],
    }
  }
  return {
    jobs: [
      einsatz('test-einsatz-1', 'Testeinsatz Pflegegang Nord', 0),
      einsatz('test-einsatz-2', 'Testeinsatz Gießen Süd', 0, { job_type: 'giessen', project_id: 'test-sued', start_time: '13:00', end_time: '15:00' }),
      einsatz('test-einsatz-3', 'Testeinsatz Mähen Nord', 1, { job_type: 'maehen' }),
      einsatz('test-einsatz-4', 'Testeinsatz Baumkontrolle Süd', 6, { job_type: 'baumpflege', project_id: 'test-sued' }),
    ],
    tasks: [
      aufgabe('test-aufgabe-1', 'Testaufgabe Gießplan prüfen', 0),
      aufgabe('test-aufgabe-2', 'Testaufgabe Angebot nachfassen', -3, { priority: 'high' }),
      aufgabe('test-aufgabe-3', 'Testaufgabe Werkzeug bestellen', 9, { priority: 'low' }),
    ],
  }
}
