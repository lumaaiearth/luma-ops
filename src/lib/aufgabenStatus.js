// Aufgaben kennen drei Zustände: offen, wartet, erledigt (Entscheidung
// 1.1.2027). In der Datenbank stehen noch die sechs alten Werte, und der
// Pflegeplan schreibt weiter „in_progress“ für terminierte Gänge. Deshalb
// wird beim Lesen abgebildet, nicht in der Datenbank umgeschrieben.
//
// Reine Logik ohne React, geprüft mit scripts/test-aufgaben-status.mjs.
import { TASK_STATUSES, TASK_ARCHIV } from '../data/seed.js'

const ABBILDUNG = {
  not_started: 'not_started', // „Nicht begonnen“ → offen
  in_progress: 'not_started', // „In Arbeit“      → offen
  decision:    'not_started', // „Entscheidung“   → offen
  waiting:     'waiting',     // „Wartet auf …“   → wartet
  done:        'done',        // „Erledigt“       → erledigt
  archive:     'archive',     // Archiv bleibt die Ablage außerhalb der drei
}

/** Kennung eines der drei Zustände (oder „archive“). Unbekanntes und Leeres gilt als offen. */
export function statusKennung(roh) {
  return ABBILDUNG[roh] || 'not_started'
}

const NACH_ID = Object.fromEntries([...TASK_STATUSES, TASK_ARCHIV].map(s => [s.id, s]))

/** Der Zustand mit Beschriftung und Farbe, auch für alte Werte. */
export function aufgabenStatus(roh) {
  return NACH_ID[statusKennung(roh)]
}

/** Eine Aufgabe so, wie die Oberfläche sie zeigt. Gibt dasselbe Objekt zurück, wenn nichts abzubilden ist. */
export function liesAufgabe(aufgabe) {
  if (!aufgabe) return aufgabe
  const status = statusKennung(aufgabe.status)
  return aufgabe.status === status ? aufgabe : { ...aufgabe, status }
}

export const liesAufgaben = (liste) => (liste || []).map(liesAufgabe)

/** Offen heißt: weder erledigt noch im Archiv (also auch „wartet“). */
export const istOffen = (aufgabe) => !['done', 'archive'].includes(statusKennung(aufgabe?.status))

/** Der nächste der drei Zustände (für den Knopf, der weiterschaltet). Aus dem Archiv geht es zurück auf offen. */
export function naechsterStatus(roh) {
  const reihe = TASK_STATUSES.map(s => s.id)
  const i = reihe.indexOf(statusKennung(roh))
  return reihe[(i + 1) % reihe.length]
}
