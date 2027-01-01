// Titel, den ein Einsatz ohne eigene Angabe trägt: Einsatzart und Projekt.
// Reine Logik ohne React, geprüft mit scripts/test-einsatz-abschluss.mjs.
import { JOB_TYPES } from '../data/seed.js'

export function einsatzTitel(jobType, projekt) {
  const art = JOB_TYPES.find(t => t.id === jobType)?.label || 'Einsatz'
  return projekt?.name ? `${art} ${projekt.name}` : art
}
