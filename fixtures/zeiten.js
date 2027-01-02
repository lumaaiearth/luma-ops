// Testdaten für „Zeiten“ im Fixture-Modus (VITE_BIOME_FIXTURE=1).
// Erfundene Einsätze auf den Testflächen aus karte.json, keine Kundendaten.
// Wird nur im Abnahme-Build geladen und nur von der Zeiten-Seite gelesen;
// die Einsatzliste und das Dashboard bleiben davon unberührt.
//
// Die Daten hängen am heutigen Tag: ein Einsatz heute mit Uhrzeiten und einer
// von gestern, der noch nicht bestätigt ist (nur Soll-Stunden, zwei Personen).
//
// Varianten (localStorage `luma_abnahme_zeiten`):
//   (leer)   das Testkonto hat heute einen Einsatz und einen offenen von gestern
//   'ohne'   keine Einsätze
//   'team'   der Einsatz von heute ist mit Jona zusammen (wartet nach dem Bestätigen auf Jona)

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (heute, tage) => { const d = new Date(heute); d.setDate(d.getDate() + tage); return d }

// Kennung des Testkontos aus AuthContext (Fixture-Zweig)
const TESTKONTO = '00000000-0000-4000-8000-0000000000ff'

export function zeitenFixture(heute = new Date(), variante = '') {
  if (variante === 'ohne') return { jobs: [] }
  return {
    jobs: [
      {
        id: 'test-einsatz-heute', title: 'Pflegegang', job_type: 'pflege', project_id: 'test-nord',
        date: iso(heute), start_time: '08:00', end_time: '12:30', planned_hours: null,
        assigned_users: variante === 'team' ? [TESTKONTO, 'jona'] : [TESTKONTO], status: 'planned',
      },
      {
        id: 'test-einsatz-gestern', title: 'Rückschnitt Hecke', job_type: 'pflege', project_id: 'test-sued',
        date: iso(plus(heute, -1)), start_time: null, end_time: null, planned_hours: 6,
        assigned_users: [TESTKONTO, 'jona'], status: 'planned',
      },
    ],
  }
}
