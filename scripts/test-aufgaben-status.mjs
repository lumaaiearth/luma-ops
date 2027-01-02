// Regressionstest für src/lib/aufgabenStatus.js: sechs alte Werte, drei Zustände.
//
//   node scripts/test-aufgaben-status.mjs
import { TASK_STATUSES, TASK_ARCHIV } from '../src/data/seed.js'
import { statusKennung, aufgabenStatus, liesAufgabe, liesAufgaben, istOffen, naechsterStatus } from '../src/lib/aufgabenStatus.js'

let ok = 0, fehler = 0
function pruefe(bedingung, text) {
  if (bedingung) { ok++; console.log(`  ok  ${text}`) }
  else { fehler++; console.log(`  FEHLER  ${text}`) }
}

pruefe(TASK_STATUSES.map(s => s.label).join() === 'Offen,Wartet,Erledigt', 'genau drei Zustände: Offen, Wartet, Erledigt')
pruefe(!TASK_STATUSES.some(s => s.id === 'archive') && TASK_ARCHIV.id === 'archive', 'Archiv steht außerhalb der drei')

pruefe(statusKennung('not_started') === 'not_started', '„Nicht begonnen“ → offen')
pruefe(statusKennung('in_progress') === 'not_started', '„In Arbeit“ → offen')
pruefe(statusKennung('decision') === 'not_started', '„Entscheidung“ → offen')
pruefe(statusKennung('waiting') === 'waiting', '„Wartet auf“ → wartet')
pruefe(statusKennung('done') === 'done', '„Erledigt“ → erledigt')
pruefe(statusKennung('archive') === 'archive', 'Archiv bleibt Archiv')
pruefe(statusKennung(undefined) === 'not_started' && statusKennung('gibtsnicht') === 'not_started', 'leer oder unbekannt → offen')

pruefe(aufgabenStatus('in_progress').label === 'Offen' && aufgabenStatus('waiting').label === 'Wartet' && aufgabenStatus('archive').label === 'Archiv', 'Beschriftung auch für alte Werte')

const alt = { id: 'a', title: 'Angebot', status: 'decision', priority: 'high' }
const neu = liesAufgabe(alt)
pruefe(neu.status === 'not_started' && neu.title === 'Angebot' && neu.priority === 'high', 'Aufgabe wird abgebildet, alles andere bleibt')
pruefe(alt.status === 'decision', 'das Original wird nicht verändert')
const passt = { id: 'b', status: 'waiting' }
pruefe(liesAufgabe(passt) === passt, 'ohne Abbildung dasselbe Objekt')
pruefe(liesAufgaben([alt, passt, { id: 'c', status: 'in_progress' }]).map(t => t.status).join() === 'not_started,waiting,not_started', 'Liste abbilden')
pruefe(liesAufgaben(null).length === 0, 'keine Liste → leer')

pruefe(istOffen({ status: 'in_progress' }) && istOffen({ status: 'waiting' }) && !istOffen({ status: 'done' }) && !istOffen({ status: 'archive' }), 'offen zählt alles außer erledigt und Archiv')

pruefe(naechsterStatus('not_started') === 'waiting' && naechsterStatus('waiting') === 'done' && naechsterStatus('done') === 'not_started', 'Weiterschalten läuft durch die drei')
pruefe(naechsterStatus('in_progress') === 'waiting' && naechsterStatus('archive') === 'not_started', 'Weiterschalten aus altem Wert und aus dem Archiv')

console.log(`\n═══ Aufgaben-Status: ${ok} bestanden, ${fehler} fehlgeschlagen ═══`)
process.exit(fehler ? 1 : 0)
