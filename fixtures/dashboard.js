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
//            drei Aufgaben (eine überfällig, eine heute, eine später);
//            dazu Vergangenes für die Zentrale: zwei erledigte Einsätze,
//            eine erledigte Aufgabe
//
// Für die Zentrale (src/components/zentrale/) liefert zentraleFixture()
// zusätzlich erfundene Wetter-, Sensor-, Stunden- und Fotodaten. Im
// Fixture-Modus holt die Zentrale nichts aus dem Netz.
//   (leer)   kein Wetter, keine Sensoren, keine Stunden (Leerzustände)
//   'eins'   nur Wetter
//   'viel'   Wetter, vier Testsensoren mit Verlauf (einer braucht Wasser,
//            einer liefert seit Tagen nichts), Stunden von drei Personen, ein Foto

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (heute, tage) => { const d = new Date(heute); d.setDate(d.getDate() + tage); return iso(d) }
// Zeitpunkt vor so vielen Stunden, als ISO-Zeitstempel
const vor = (heute, stunden) => new Date(new Date(heute).getTime() - stunden * 3600 * 1000).toISOString()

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
      // Vergangenes, nur für die Zentrale: steht in keiner der Listen zu heute und später.
      einsatz('test-einsatz-e1', 'Testeinsatz Heckenschnitt Süd', -1, { status: 'done', project_id: 'test-sued', assigned_users: [ICH, 'jona'], start_time: '08:00', end_time: '12:30' }),
      einsatz('test-einsatz-e2', 'Testeinsatz Laub räumen Nord', -3, { status: 'done', assigned_users: ['anselm'], start_time: '09:00', end_time: '12:00' }),
    ],
    tasks: [
      aufgabe('test-aufgabe-1', 'Testaufgabe Gießplan prüfen', 0),
      aufgabe('test-aufgabe-2', 'Testaufgabe Angebot nachfassen', -3, { priority: 'high' }),
      aufgabe('test-aufgabe-3', 'Testaufgabe Werkzeug bestellen', 9, { priority: 'low' }),
      aufgabe('test-aufgabe-4', 'Testaufgabe Mulch nachbestellen', -2, { status: 'done', updated_at: vor(heute, 2 * 24 + 3) }),
    ],
  }
}

// ── Zentrale: Wetter, Sensoren, Stunden, Foto (alles erfunden) ────────────────

// Gleichmäßige Pseudo-Schwankung ohne Zufall: gleiche Eingabe, gleiche Kurve.
const welle = (i, a, b) => Math.sin(i * a) * 0.6 + Math.sin(i * b + 1.3) * 0.4

// Ein gezeichnetes Bild mit der Aufschrift „Testbild“, damit kein echtes Foto im Repo liegt.
const TESTBILD = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" fill="#D9CDB8"/>'
  + '<path d="M0 300 L160 210 L290 270 L430 160 L640 280 L640 400 L0 400Z" fill="#6B8E4A"/>'
  + '<text x="320" y="120" font-family="monospace" font-size="28" text-anchor="middle" fill="#1F3D2E">TESTBILD · KEIN FOTO</text></svg>')

/** 14 Tage Testwetter: sieben zurück, heute, sechs voraus. Wintertage mit Frost und einem Regentag. */
function testWetter(heute) {
  const REGEN = { '-6': 1.2, '-5': 6.4, '-4': 0.3, '-2': 2.1, '1': 0.8, '2': 11.5, '3': 4.2, '5': 0.4 }
  return Array.from({ length: 14 }, (_, k) => {
    const tage = k - 7
    const mitte = 2.5 + welle(k, 0.55, 0.23) * 4 + welle(k, 2.3, 1.7) * 1.8
    const precip = REGEN[String(tage)] || 0
    return {
      date: plus(heute, tage),
      tempMax: Math.round((mitte + 2.8) * 10) / 10, tempMin: Math.round((mitte - 2.6) * 10) / 10,
      precip, precipProb: tage >= 0 ? (precip > 5 ? 85 : precip > 0 ? 45 : 10) : null,
      humidity: 78, uvMax: 1, wmoCode: precip > 5 ? 63 : precip > 0 ? 61 : 3,
      label: precip > 5 ? 'Regen' : precip > 0 ? 'Leichter Regen' : 'Bedeckt',
      status: precip >= 10 ? 'warn' : 'mixed', warnings: precip >= 10 ? [`Regen ${String(precip).replace('.', ',')} mm`] : [],
    }
  })
}

/** Messreihe: alle sechs Stunden ein Wert, `tage` zurück bis `bisVorStunden` vor jetzt. */
function testReihe(heute, { tage = 14, bisVorStunden = 1, start, ende, unruhe = 1 }) {
  const n = Math.floor((tage * 24 - bisVorStunden) / 6)
  return Array.from({ length: n + 1 }, (_, i) => ({
    ts: new Date(heute).getTime() - (bisVorStunden + (n - i) * 6) * 3600 * 1000,
    value: Math.round((start + (ende - start) * (i / n) + welle(i, 0.9, 0.31) * unruhe) * 10) / 10,
  }))
}

export function zentraleFixture(heute = new Date(), variante = dashboardVariante()) {
  if (variante !== 'eins' && variante !== 'viel') return { wetter: [], sensors: [], reihen: {}, entries: [], fotos: [] }
  const wetter = testWetter(heute)
  if (variante === 'eins') return { wetter, sensors: [], reihen: {}, entries: [], fotos: [] }

  const sensor = (id, name, type, unit, project_id, mehr) => ({
    id, name, type, unit, project_id, status: 'ok', threshold_low: null, threshold_high: null,
    last_updated: vor(heute, 1), ...mehr,
  })
  const reihen = {
    'test-sensor-1': testReihe(heute, { start: 31, ende: 16.5, unruhe: 1.2 }),
    'test-sensor-2': testReihe(heute, { start: 4.5, ende: 2.8, unruhe: 0.8 }),
    'test-sensor-3': testReihe(heute, { start: 27, ende: 29.5, unruhe: 1.5 }),
    'test-sensor-4': testReihe(heute, { tage: 14, bisVorStunden: 9 * 24, start: 6, ende: 3, unruhe: 1.5 }),
  }
  const letzter = (id) => reihen[id][reihen[id].length - 1].value
  const sensors = [
    sensor('test-sensor-1', 'Testsensor Bodenfeuchte Nord', 'soil_moisture', '%', 'test-nord', { threshold_low: 20, value: letzter('test-sensor-1'), status: 'warning' }),
    sensor('test-sensor-2', 'Testsensor Bodentemperatur Nord', 'soil_temp', '°C', 'test-nord', { value: letzter('test-sensor-2') }),
    sensor('test-sensor-3', 'Testsensor Bodenfeuchte Süd', 'soil_moisture', '%', 'test-sued', { threshold_low: 20, value: letzter('test-sensor-3') }),
    sensor('test-sensor-4', 'Testsensor Lufttemperatur Süd', 'air_temp', '°C', 'test-sued', { value: letzter('test-sensor-4'), last_updated: vor(heute, 9 * 24) }),
  ]

  const zeit = (id, user_id, tage, hours, mehr = {}) => ({
    id, user_id, date: plus(heute, tage), hours, project_id: 'test-sued', job_id: null, description: '',
    created_at: vor(heute, -tage * 24 + 0.5), invoice_id: null, ...mehr,
  })
  const entries = [
    // Heute gebucht, ohne Einsatz: zählt in jeder Woche, auch montags.
    zeit('test-zeit-1', 'jona', 0, 1.5, { description: 'Testbuchung Lager aufräumen', created_at: vor(heute, 0.4) }),
    zeit('test-zeit-2', 'anselm', 0, 2.25, { description: 'Testbuchung Fahrzeugpflege', project_id: 'test-nord', created_at: vor(heute, 0.8) }),
    zeit('test-zeit-3', ICH, 0, 0.75, { description: 'Testbuchung Büro', project_id: null, created_at: vor(heute, 1.2) }),
    // Gestern: Stunden auf den erledigten Einsatz bestätigt, zwei Personen.
    zeit('test-zeit-4', ICH, -1, 4.5, { job_id: 'test-einsatz-e1', created_at: vor(heute, 19) }),
    zeit('test-zeit-5', 'jona', -1, 4.5, { job_id: 'test-einsatz-e1', created_at: vor(heute, 18.5) }),
    zeit('test-zeit-6', 'anselm', -3, 3, { job_id: 'test-einsatz-e2', project_id: 'test-nord', created_at: vor(heute, 3 * 24 - 2) }),
  ]
  const fotos = [
    { id: 'test-foto-1', job_id: 'test-einsatz-e1', uploaded_by: 'jona', phase: 'nachher', created_at: vor(heute, 20), url: TESTBILD },
  ]
  return { wetter, sensors, reihen, entries, fotos }
}
