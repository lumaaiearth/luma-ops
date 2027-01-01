// Testdaten für das Kundenportal im Fixture-Modus (VITE_BIOME_FIXTURE=1).
// Erfundener Kunde, erfundene Standorte, keine Kundendaten. Wird nur im
// Abnahme-Build geladen.
//
// Die Daten hängen am heutigen Tag, damit „letzter Einsatz“ und „nächster
// Termin“ nicht veralten: zwei dokumentierte Einsätze in der Vergangenheit,
// ein fester Termin und zwei Pflegegänge in der Zukunft.
//
// Varianten (localStorage `luma_abnahme_portal`):
//   (leer)   Testkunde A mit zwei Standorten
//   'neu'    ein Standort, auf dem noch nichts geschehen ist
//   'ohne'   Zugang ohne zugeordneten Standort

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (heute, tage) => { const d = new Date(heute); d.setDate(d.getDate() + tage); return d }

function isoWoche(d) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const t = x.getUTCDay() || 7
  x.setUTCDate(x.getUTCDate() + 4 - t)
  const start = new Date(Date.UTC(x.getUTCFullYear(), 0, 1))
  return { jahr: x.getUTCFullYear(), kw: Math.ceil(((x - start) / 86400000 + 1) / 7) }
}

// Erkennbar gezeichnete Testbilder, keine Fotos.
function testbild(text, von, bis) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${von}"/><stop offset="1" stop-color="${bis}"/></linearGradient></defs>
  <rect width="640" height="480" fill="url(#g)"/>
  <path d="M0 360 Q160 300 320 350 T640 330 V480 H0 Z" fill="rgba(0,0,0,0.18)"/>
  <text x="320" y="240" font-size="34" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="sans-serif">${text}</text>
</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export function portalFixture(heute = new Date(), variante = '') {
  const kunde = { id: 'test-kunde-a', name: 'Testkunde A' }
  const hof = {
    id: 'test-hof', name: 'Testhof Birkenweg', location: 'Birkenweg 1, 12345 Teststadt',
    lat: 52.5208, lng: 13.4094, status: 'active', flaeche_code: 'TH1',
    geojson: { type: 'Polygon', coordinates: [[[13.4088, 52.5205], [13.4100, 52.5205], [13.4101, 52.5211], [13.4089, 52.5212], [13.4088, 52.5205]]] },
    client_id: kunde.id, client_name: kunde.name,
  }
  const garten = {
    id: 'test-garten', name: 'Testgarten Lindenplatz', location: 'Lindenplatz 4, 12345 Teststadt',
    lat: 52.5312, lng: 13.3849, status: 'active', flaeche_code: 'TG2', geojson: null,
    client_id: kunde.id, client_name: kunde.name,
  }
  const leer = { projekte: [], leistungen: [], plaene: [], gaenge: [], einsaetze: [], fotos: [], angebote: [], wuensche: [], pflanzplaene: [] }

  if (variante === 'ohne') return { kunde, ...leer }
  if (variante === 'neu') return { kunde, ...leer, projekte: [hof] }

  const e1 = iso(plus(heute, -9)), e2 = iso(plus(heute, -37)), e3 = iso(plus(heute, -20))
  const t1 = plus(heute, 12)
  const w1 = isoWoche(plus(heute, 40)), w2 = isoWoche(plus(heute, 68)), wAlt = isoWoche(plus(heute, -37))
  const jahr = heute.getFullYear()

  return {
    kunde,
    projekte: [hof, garten],
    leistungen: [
      { project_id: hof.id, date: e1, stunden: 6.5, leistungen: 'Hecke geschnitten · Beete gemulcht · Laub entfernt' },
      { project_id: hof.id, date: e2, stunden: 4, leistungen: 'Rasen gemäht · Wege gekehrt' },
      { project_id: garten.id, date: e3, stunden: 3, leistungen: null },
    ],
    einsaetze: [
      { id: 'test-e1', project_id: hof.id, title: 'Rückschnitt und Mulchen', job_type: 'pflege', date: e1, date_end: null, status: 'done', planned_hours: 6 },
      { id: 'test-e2', project_id: hof.id, title: 'Herbstpflege', job_type: 'pflege', date: e2, date_end: null, status: 'done', planned_hours: 4 },
      { id: 'test-e3', project_id: hof.id, title: 'Winterkontrolle', job_type: 'pflege', date: iso(t1), date_end: null, status: 'planned', planned_hours: 3 },
      // Verstrichener Termin ohne Abschluss: darf nicht als erfolgt erscheinen.
      { id: 'test-e4', project_id: hof.id, title: 'Nicht erfolgter Termin', job_type: 'pflege', date: iso(plus(heute, -3)), date_end: null, status: 'planned', planned_hours: 2 },
    ],
    fotos: [
      { id: 'test-f1', url: testbild('Testbild vorher', '#6f7f5f', '#3f4f3a'), created_at: e1, project_id: hof.id, einsatz_titel: 'Rückschnitt und Mulchen', einsatz_datum: e1, phase: 'vorher' },
      { id: 'test-f2', url: testbild('Testbild nachher', '#7fa06a', '#3f6b45'), created_at: e1, project_id: hof.id, einsatz_titel: 'Rückschnitt und Mulchen', einsatz_datum: e1, phase: 'nachher' },
      { id: 'test-f3', url: testbild('Testbild', '#8a9a72', '#4c5f40'), created_at: e1, project_id: hof.id, einsatz_titel: 'Rückschnitt und Mulchen', einsatz_datum: e1, phase: null },
    ],
    plaene: [
      { id: 'test-plan', project_id: hof.id, objekt: 'Innenhof', jahr, status: 'aktiv', soll_stunden: 24, gaenge_gesamt: 3, gaenge_erledigt: 0 },
      { id: 'test-plan-alt', project_id: hof.id, objekt: 'Innenhof', jahr: wAlt.jahr, status: 'aktiv', soll_stunden: 12, gaenge_gesamt: 2, gaenge_erledigt: 2 },
    ],
    gaenge: [
      { id: 'test-g0', plan_id: 'test-plan-alt', project_id: hof.id, jahr: wAlt.jahr, kw: wAlt.kw, titel: 'Herbstpflege', aufgaben: [], soll_stunden: 4, status: 'erledigt' },
      { id: 'test-g1', plan_id: 'test-plan', project_id: hof.id, jahr: w1.jahr, kw: w1.kw, titel: 'Frühjahrsschnitt', aufgaben: [], soll_stunden: 8, status: 'geplant' },
      { id: 'test-g2', plan_id: 'test-plan', project_id: hof.id, jahr: w2.jahr, kw: w2.kw, titel: 'Beetpflege', aufgaben: [], soll_stunden: 8, status: 'geplant' },
    ],
    angebote: [
      { id: 'test-a1', titel: 'Pflege Testhof', angebotsnummer: 'T-001', zeitraum_von: `${jahr}-01-01`, zeitraum_bis: `${jahr}-12-31`, positionen: [], summe_netto: 1234.5, abrechnung: 'quartal', status: 'angenommen', created_at: `${jahr}-01-01` },
    ],
    wuensche: [],
    pflanzplaene: [
      {
        id: 'test-pp1', titel: 'Testpflanzung Innenhof', projekt_id: hof.id, status: 'wachstum', flaeche_m2: 120,
        updated_at: e2,
        positionen: [
          { name: 'Hainbuche', latin: 'Carpinus betulus', count: 12, heimisch: true, bluete_monate: [4, 5] },
          { name: 'Kornelkirsche', latin: 'Cornus mas', count: 6, heimisch: true, bluete_monate: [2, 3] },
          { name: 'Felsenbirne', latin: 'Amelanchier lamarckii', count: 4, heimisch: false, bluete_monate: [4] },
        ],
      },
    ],
  }
}
