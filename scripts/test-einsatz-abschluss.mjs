// Regressionstest für src/lib/einsatzAbschluss.js
//
//   node scripts/test-einsatz-abschluss.mjs
import { dauerStunden, vorschlagStunden, zeiteintrag, fehltNoch, alleBestaetigt } from '../src/lib/einsatzAbschluss.js'
import { einsatzTitel } from '../src/lib/einsatzTitel.js'

let ok = 0, fehler = 0
function pruefe(bedingung, text) {
  if (bedingung) { ok++; console.log(`  ok  ${text}`) }
  else { fehler++; console.log(`  FEHLER  ${text}`) }
}
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b)

pruefe(dauerStunden('08:00', '14:30') === 6.5, 'Dauer 08:00–14:30 = 6,5 h')
pruefe(dauerStunden('08:00:00', '09:10:00') === 1.25, 'Sekunden-Format, auf Viertelstunden gerundet')
pruefe(dauerStunden('14:00', '08:00') === null, 'Ende vor Beginn → nicht bestimmbar')
pruefe(dauerStunden('08:00', null) === null, 'fehlendes Ende → nicht bestimmbar')

const job = { assigned_users: ['jona', 'anselm'], start_time: '08:00', end_time: '14:00', planned_hours: 20 }
pruefe(gleich(vorschlagStunden(job), { jona: 6, anselm: 6 }), 'Uhrzeiten vorhanden → Dauer je Person (Soll wird ignoriert)')

const ohneZeit = { assigned_users: ['jona', 'anselm'], start_time: '08:00', end_time: null, planned_hours: 9 }
pruefe(gleich(vorschlagStunden(ohneZeit), { jona: 4.5, anselm: 4.5 }), 'ohne Ende → Soll gleich verteilt')

const nichts = { assigned_users: ['jona'], start_time: null, end_time: null, planned_hours: null }
pruefe(gleich(vorschlagStunden(nichts), { jona: '' }), 'ohne Zeit und Soll → leer statt geraten')

const gebucht = [{ user_id: 'jona', hours: 4 }, { user_id: 'anselm', hours: 6 }]
pruefe(gleich(vorschlagStunden(job, gebucht), { jona: 2, anselm: '' }), 'bereits Gebuchtes wird abgezogen, nichts doppelt')

pruefe(gleich(vorschlagStunden({ assigned_users: [] }), {}), 'niemand eingeteilt → kein Vorschlag')

// Titel ohne eigene Angabe: Einsatzart und Projekt
pruefe(einsatzTitel('pflege', { name: 'Hof Birkenweg' }) === 'Pflege Hof Birkenweg', 'Titel aus Einsatzart und Projekt')
pruefe(einsatzTitel('giessen', null) === 'Gießen', 'ohne Projekt nur die Einsatzart')
pruefe(einsatzTitel('gibtsnicht', { name: 'X' }) === 'Einsatz X', 'unbekannte Einsatzart → „Einsatz“')
pruefe(gleich(vorschlagStunden(null), {}), 'kein Einsatz → kein Vorschlag')

// Ein Weg zum Abschluss: derselbe Zeiteintrag aus dem Dialog und aus „Stunden bestätigen“
const einsatz = { id: 'j1', project_id: 'p1', date: '2027-01-01', title: 'Pflegegang', assigned_users: ['jona', 'anselm'], start_time: '08:00', end_time: '14:00' }
const ze = zeiteintrag(einsatz, 'jona', '6')
pruefe(ze.user_id === 'jona' && ze.job_id === 'j1' && ze.project_id === 'p1' && ze.date === '2027-01-01' && ze.hours === 6 && ze.description === 'Pflegegang', 'Zeiteintrag trägt Person, Einsatz, Projekt, Tag, Stunden, Tätigkeit')
pruefe(ze.start_time === '08:00' && ze.end_time === '14:00', 'passen die Stunden zur Dauer, gehen die Uhrzeiten mit')
pruefe(zeiteintrag(einsatz, 'jona', 5).start_time === null, 'abweichende Stunden → keine Uhrzeiten')
const ze2 = zeiteintrag(einsatz, 'anselm', 6, { datum: '2027-01-02', taetigkeit: ' Rasenmahd ' })
pruefe(ze2.date === '2027-01-02' && ze2.description === 'Rasenmahd', 'Tag und Tätigkeit aus dem Dialog')

pruefe(gleich(fehltNoch(einsatz, []), ['jona', 'anselm']), 'ohne Buchung fehlen alle Eingeteilten')
pruefe(gleich(fehltNoch(einsatz, [{ job_id: 'j1', user_id: 'jona', hours: 6 }]), ['anselm']), 'nach einer Buchung fehlt die andere Person')
pruefe(gleich(fehltNoch(einsatz, [{ job_id: 'anderer', user_id: 'anselm', hours: 6 }, { job_id: 'j1', user_id: 'anselm', hours: 0 }]), ['jona', 'anselm']), 'Buchungen auf andere Einsätze und ohne Stunden zählen nicht')
pruefe(alleBestaetigt(einsatz, [{ job_id: 'j1', user_id: 'jona', hours: 6 }, { job_id: 'j1', user_id: 'anselm', hours: 5 }]), 'alle gebucht → bestätigt')
pruefe(!alleBestaetigt({ id: 'j2', assigned_users: [] }, []), 'niemand eingeteilt → nicht von selbst erledigt')

console.log(`\n═══ Einsatz-Abschluss: ${ok} bestanden, ${fehler} fehlgeschlagen ═══`)
process.exit(fehler ? 1 : 0)
