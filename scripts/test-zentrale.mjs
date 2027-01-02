// Prüft die reine Logik der Zentrale (ohne Browser): node scripts/test-zentrale.mjs
import assert from 'node:assert/strict'
import { stunden, grad, mm, wann, wannKurz, namen } from '../src/components/zentrale/format.js'
import { leiteEreignisseAb, letzterOrt } from '../src/components/zentrale/ereignisse.js'
import { kennzahlen, stundenJePerson, stundenJeTag, heuteImEinsatz, sensorZustand } from '../src/components/zentrale/kennzahlen.js'
import { temperaturFarbe } from '../src/components/zentrale/farben.js'
import { dashboardFixture, zentraleFixture } from '../fixtures/dashboard.js'

const jetzt = new Date(2027, 0, 6, 14, 0, 0) // ein Mittwoch
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const heute = iso(jetzt)
let n = 0
const pruefe = (name, fn) => { fn(); n += 1; console.log('ok  ' + name) }

const basis = dashboardFixture(jetzt, 'viel')
const z = zentraleFixture(jetzt, 'viel')
const daten = { jobs: basis.jobs, tasks: basis.tasks, entries: z.entries, fotos: z.fotos, sensors: z.sensors, baeume: [], kontrollen: [], mapFeatures: [], projects: [{ id: 'test-sued', name: 'Testfläche Süd' }, { id: 'test-nord', name: 'Testfläche Nord' }] }

pruefe('Zahlen deutsch', () => {
  assert.equal(stunden(4.5), '4,5 h')
  assert.equal(grad(12.3), '12,3 °C')
  assert.ok(grad(-1.3).startsWith('−1,3'))
  assert.match(mm(6.4), /6,4\smm/)
})
pruefe('Zeitangaben', () => {
  assert.equal(typeof wann(new Date(jetzt.getTime() - 20 * 60000).toISOString(), jetzt, true), 'string')
  assert.match(wann(new Date(jetzt.getTime() - 20 * 60000).toISOString(), jetzt, true), /20/)
  assert.ok(wannKurz(new Date(jetzt.getTime() - 26 * 3600000).toISOString(), jetzt, true).length > 0)
})
pruefe('Namen aufzählen', () => {
  assert.equal(namen(['A']), 'A')
  assert.equal(namen(['A', 'B']), 'A und B')
})
const ereignisse = leiteEreignisseAb(daten, jetzt)
pruefe('Ereignisse: neueste zuerst, nichts aus der Zukunft', () => {
  assert.ok(ereignisse.length >= 5)
  for (let i = 1; i < ereignisse.length; i += 1) assert.ok(new Date(ereignisse[i - 1].ts) >= new Date(ereignisse[i].ts))
  assert.ok(ereignisse.every(e => new Date(e.ts) <= jetzt))
  const arten = new Set(ereignisse.map(e => e.art))
  for (const a of ['einsatz', 'stunden', 'aufgabe', 'foto', 'sensor']) assert.ok(arten.has(a), 'fehlt: ' + a)
})
pruefe('Ereignisse: ohne fremde Stunden, wenn nur eigene Zeiten übergeben werden', () => {
  const eigene = leiteEreignisseAb({ ...daten, entries: z.entries.filter(e => e.user_id === 'test-user') }, jetzt)
  assert.ok(!eigene.some(e => e.art === 'stunden' && (e.werIds || []).some(id => id !== 'test-user')))
})
pruefe('Letzter Ort', () => {
  const l = letzterOrt(ereignisse)
  assert.ok(l && l.ort && l.ereignis)
  assert.equal(l.ereignis.id, ereignisse[0].id)
})
pruefe('Kennzahlen stimmen mit den Daten', () => {
  const k = kennzahlen({ jobs: basis.jobs, entries: z.entries, sensors: z.sensors, baeume: [] }, jetzt)
  assert.equal(k.baeume, null)
  assert.equal(k.sensoren.gesamt, 4)
  assert.equal(k.sensoren.online, 3)
  assert.ok(k.stunden.summe >= 4.5)
  const leer = kennzahlen({ jobs: [], entries: [], sensors: [], baeume: [] }, jetzt)
  assert.deepEqual([leer.einsaetze, leer.stunden, leer.baeume, leer.sensoren], [null, null, null, null])
})
pruefe('Team: Stunden je Person und Tag', () => {
  const p = stundenJePerson(z.entries, jetzt)
  assert.ok(p.length >= 2)
  assert.ok(p[0].stunden >= p[p.length - 1].stunden)
  const t = stundenJeTag(z.entries.filter(e => e.user_id === 'test-user'), jetzt)
  assert.equal(t.length, 7)
  assert.ok(heuteImEinsatz(basis.jobs, heute).length >= 1)
})
pruefe('Sensorzustand nur mit Grenzwert', () => {
  assert.equal(sensorZustand({ value: 5, status: 'ok' }), null)
  assert.equal(sensorZustand({ type: 'soil_moisture', value: 16, threshold_low: 20 }).text, 'Braucht Wasser')
  assert.equal(sensorZustand({ type: 'soil_moisture', value: 30, threshold_low: 20 }).text, 'In Ordnung')
})
pruefe('Temperaturfarbe: feste Skala', () => {
  assert.notEqual(temperaturFarbe(-5, true), temperaturFarbe(25, true))
  assert.equal(temperaturFarbe(12, true), temperaturFarbe(12, true))
})
console.log(`\n${n} Prüfungen bestanden`)
