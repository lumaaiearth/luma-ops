// Regressionstest für die Zeiten-Seite (src/components/zeiten/format.js, einsaetze.js)
//
//   node scripts/test-zeiten.mjs
import { zahl, stunden, parseZahl, parseStunden, schritt, mehrzahl, tagName } from '../src/components/zeiten/format.js'
import { meineEinsaetze, eintragFuer, statusNachBestaetigung, aufzaehlung } from '../src/components/zeiten/einsaetze.js'

let ok = 0, fehler = 0
function pruefe(bedingung, text) {
  if (bedingung) { ok++; console.log(`  ok  ${text}`) }
  else { fehler++; console.log(`  FEHLER  ${text}`) }
}

pruefe(zahl(4.5) === '4,5', '4.5 → „4,5“')
pruefe(stunden(4.5) === '4,5\u00a0h', '4.5 → „4,5 h“')
pruefe(stunden(6) === '6\u00a0h', 'ganze Stunden ohne Nachkommastelle')
pruefe(parseZahl('4,5') === 4.5 && parseZahl('4.5') === 4.5, 'Eingabe mit Komma und mit Punkt')
pruefe(parseZahl(' 4,50 h') === 4.5 && parseZahl(',5') === 0.5, 'Einheit und fehlende Null stören nicht')
pruefe(parseZahl('vier') === null && parseZahl('') === null && parseZahl('1,2,3') === null, 'kein Text, nichts Leeres, keine zwei Kommas')
pruefe(parseStunden('0') === null && parseStunden('25') === null && parseStunden('24') === 24, 'Stunden nur über 0 bis 24')
pruefe(schritt(4.5, 1) === 4.75 && schritt(4.5, -1) === 4.25, 'Schritt von 0,25 h')
pruefe(schritt(4.6, 1) === 4.75 && schritt(4.6, -1) === 4.5, 'krumme Werte rasten aufs Viertel ein')
pruefe(schritt(0, -1) === 0 && schritt(24, 1) === 24, 'Grenzen 0 und 24')
pruefe(mehrzahl(1, 'Eintrag', 'Einträge') === '1 Eintrag' && mehrzahl(2, 'Eintrag', 'Einträge') === '2 Einträge', 'Mehrzahl: 1 Eintrag, 2 Einträge')
pruefe(tagName('2027-01-01', '2027-01-01') === 'Heute' && tagName('2026-12-31', '2027-01-01') === 'Gestern', 'Heute und Gestern')
pruefe(/28\.12\.2026/.test(tagName('2026-12-28', '2027-01-01')), 'älteres Datum deutsch')

const heute = '2027-01-01'
const jobs = [
  { id: 'a', date: heute, assigned_users: ['jona', 'anselm'], start_time: '08:00', end_time: '12:30', status: 'planned', title: 'Pflegegang', project_id: 'p1' },
  { id: 'b', date: '2026-12-31', assigned_users: ['jona'], planned_hours: 3, status: 'done' },
  { id: 'c', date: '2026-12-30', assigned_users: ['jona'], planned_hours: 2 },
  { id: 'd', date: heute, assigned_users: ['anselm'], planned_hours: 2 },
  { id: 'e', date: heute, assigned_users: ['jona'], status: 'cancelled' },
  { id: 'f', date: '2027-01-02', assigned_users: ['jona'] },
  { id: 'g', date: '2026-12-01', assigned_users: ['jona'] },
  { id: 'h', date: heute, assigned_users: ['jona'], start_time: '14:00' },
]
const entries = [{ id: 'e1', job_id: 'c', user_id: 'jona', hours: 2 }]
const z = meineEinsaetze({ jobs, entries, ich: ['jona'], heute })
pruefe(z.map(x => x.job.id).join() === 'a,h,b', 'heute zuerst (nach Uhrzeit), dann offene der letzten Tage; fremde, abgesagte, künftige, alte und bestätigte fehlen')
pruefe(z[0].geplant === 4.5 && z[2].geplant === 3 && z[1].geplant === null, 'geplante Dauer aus Uhrzeiten oder Soll, sonst leer')
pruefe(meineEinsaetze({ jobs, entries, ich: [], heute }).length === 0, 'ohne Zuordnung keine Einsätze')

const bestaetigt = meineEinsaetze({ jobs, entries: [{ id: 'e2', job_id: 'a', user_id: 'jona', hours: 4.5 }], ich: ['jona'], heute })
pruefe(bestaetigt[0].bestaetigt && bestaetigt[0].summe === 4.5, 'heutiger Einsatz bleibt nach dem Bestätigen stehen')
pruefe(!meineEinsaetze({ jobs, entries: [{ id: 'e3', job_id: 'a', user_id: 'anselm', hours: 4.5 }], ich: ['jona'], heute })[0].bestaetigt, 'Stunden einer anderen Person bestätigen nicht für mich')

const e = eintragFuer(z[0], 4.5)
pruefe(e.user_id === 'jona' && e.job_id === 'a' && e.project_id === 'p1' && e.date === heute && e.hours === 4.5 && e.start_time === '08:00', 'Eintrag trägt Person, Einsatz, Projekt, Tag und Uhrzeiten')
pruefe(eintragFuer(z[0], 5).start_time === null, 'abweichende Stunden → Uhrzeiten des Plans gehen nicht mit')

// „Stunden bestätigen“ schließt den Einsatz ab, sobald alle Eingeteilten bestätigt haben
const allein = { id: 's', date: heute, assigned_users: ['jona'], status: 'planned' }
const zuZweit = { id: 't', date: heute, assigned_users: ['jona', 'anselm'], status: 'planned' }
const vonJona = { id: 'b1', job_id: 't', user_id: 'jona', hours: 4 }
const vonAnselm = { id: 'b2', job_id: 't', user_id: 'anselm', hours: 4 }
pruefe(statusNachBestaetigung(allein, [{ job_id: 's', user_id: 'jona', hours: 3 }]) === 'done', 'allein eingeteilt: bestätigen schließt sofort ab')
pruefe(statusNachBestaetigung(zuZweit, [vonJona]) === null, 'zu zweit: nach der ersten Bestätigung bleibt der Einsatz offen')
pruefe(statusNachBestaetigung(zuZweit, [vonJona, vonAnselm]) === 'done', 'zu zweit: nach der zweiten Bestätigung ist er erledigt')
pruefe(statusNachBestaetigung({ ...zuZweit, status: 'in_progress' }, [vonJona, vonAnselm]) === 'done', 'auch ein laufender Einsatz wird abgeschlossen')
pruefe(statusNachBestaetigung({ ...zuZweit, status: 'done' }, [vonJona]) === null, 'schon über den Dialog geschlossen: eine einzelne Bestätigung öffnet ihn nicht wieder')
pruefe(statusNachBestaetigung({ ...zuZweit, status: 'cancelled' }, [vonJona, vonAnselm]) === null && statusNachBestaetigung({ ...zuZweit, status: 'archived' }, [vonJona, vonAnselm]) === null, 'abgesagt oder im Archiv: bleibt')
pruefe(statusNachBestaetigung({ ...zuZweit, status: 'done' }, [vonAnselm], true) === 'planned', 'Zurücknehmen öffnet einen erledigten Einsatz wieder')
pruefe(statusNachBestaetigung(zuZweit, [vonAnselm], true) === null, 'Zurücknehmen an einem offenen Einsatz ändert den Status nicht')
pruefe(statusNachBestaetigung({ ...allein, status: 'done' }, [], true) === 'planned', 'allein: Zurücknehmen macht auch das Erledigt rückgängig')

const wartet = meineEinsaetze({ jobs: [zuZweit], entries: [vonJona], ich: ['jona'], heute })[0]
pruefe(wartet.bestaetigt && wartet.fehlt.join() === 'anselm' && !wartet.erledigt, 'nach meiner Bestätigung: wartet auf Anselm')
const vorher = meineEinsaetze({ jobs: [zuZweit], entries: [], ich: ['jona'], heute })[0]
pruefe(vorher.fehlt.join() === 'anselm', 'ich selbst stehe nie in „wartet auf“')
const fertig = meineEinsaetze({ jobs: [{ ...zuZweit, status: 'done' }], entries: [vonJona, vonAnselm], ich: ['jona'], heute })[0]
pruefe(fertig.erledigt && fertig.fehlt.length === 0, 'alle bestätigt und geschlossen: erledigt, niemand fehlt')
pruefe(aufzaehlung(['Jona']) === 'Jona' && aufzaehlung(['Jona', 'Anselm']) === 'Jona und Anselm' && aufzaehlung(['Jona', 'Anselm', 'Felix']) === 'Jona, Anselm und Felix', 'Namen als Aufzählung')

console.log(`\n═══ Zeiten: ${ok} bestanden, ${fehler} fehlgeschlagen ═══`)
process.exit(fehler ? 1 : 0)
