// Regressionstest für src/lib/portalStandort.js (Kundenportal als Standortseite)
//
//   node scripts/test-portal-standort.mjs
import {
  neuigkeiten, naechsteTermine, standInWorten, standortSeite, ersterStandort,
  datumInWorten, montagDerKW, pflegeFortschritt,
} from '../src/lib/portalStandort.js'
import { portalFixture } from '../fixtures/portal.js'

let ok = 0, fehler = 0
function pruefe(b, text) { if (b) { ok++; console.log(`  ok  ${text}`) } else { fehler++; console.log(`  FEHLER  ${text}`) } }

const heute = new Date(2027, 3, 14)   // Mittwoch, 14. April 2027, KW 15

pruefe(datumInWorten('2027-03-12', heute) === '12. März', 'Datum im laufenden Jahr ohne Jahreszahl')
pruefe(datumInWorten('2026-12-23', heute) === '23. Dezember 2026', 'Datum aus anderem Jahr mit Jahreszahl')
pruefe(datumInWorten('2027-03-12T09:30:00Z', heute) === '12. März', 'Zeitstempel wird wie ein Datum gelesen')
pruefe(montagDerKW(2027, 15) === '2027-04-12', 'Montag der KW 15/2027')
pruefe(montagDerKW(2026, 1) === '2025-12-29', 'Montag der KW 1/2026 liegt im Vorjahr')
pruefe(montagDerKW(2026, 53) === '2026-12-28', 'Montag der KW 53/2026')

const P = 'p1'
const einsaetze = [
  { id: 'a', project_id: P, title: 'Rückschnitt', date: '2027-03-12', status: 'done' },
  { id: 'b', project_id: P, title: 'Verstrichen', date: '2027-04-01', status: 'planned' },
  { id: 'c', project_id: P, title: 'Gießen', date: '2027-04-20', status: 'planned' },
  { id: 'd', project_id: 'p2', title: 'Fremd', date: '2027-04-10', status: 'done' },
  { id: 'e', project_id: P, title: 'Heute', date: '2027-04-14', status: 'planned' },
]
const leistungen = [
  { project_id: P, date: '2027-03-12', stunden: 5, leistungen: 'Hecke · Mulch' },
  { project_id: P, date: '2027-02-02', stunden: 2, leistungen: null },
]
const fotos = [
  { project_id: P, url: 'x', einsatz_datum: '2027-03-12', einsatz_titel: 'Rückschnitt', phase: 'vorher' },
  { project_id: P, url: 'y', einsatz_datum: '2027-01-20', einsatz_titel: 'Kontrolle', phase: null },
]

const neu = neuigkeiten({ projectId: P, leistungen, einsaetze, fotos, heute })
pruefe(neu.length === 3, 'drei belegte Tage (Einsatz, Stunden, Fotos)')
pruefe(neu[0].datum === '2027-03-12' && neu[0].titel === 'Rückschnitt', 'neuester Einsatz zuerst, mit Titel')
pruefe(neu[0].protokoll === 'Hecke · Mulch' && neu[0].fotos.length === 1, 'Protokoll und Fotos hängen am Tag')
pruefe(neu[1].datum === '2027-02-02' && neu[1].titel === '', 'Tag nur mit Stunden bleibt ohne erfundenen Titel')
pruefe(neu[2].titel === 'Kontrolle', 'Tag nur mit Fotos trägt den Titel des Einsatzes')
pruefe(!neu.some(e => e.titel.includes('Verstrichen')), 'verstrichener Termin ohne Abschluss gilt nicht als erfolgt')
pruefe(!neu.some(e => e.titel.includes('Fremd')), 'fremder Standort bleibt außen vor')
pruefe(!JSON.stringify(neu).includes('stunden'), 'Neuigkeiten enthalten keine Stunden')

const gaenge = [
  { id: 'g1', project_id: P, jahr: 2027, kw: 10, titel: 'Alt', status: 'geplant' },
  { id: 'g2', project_id: P, jahr: 2027, kw: 16, titel: 'Gießgang', status: 'terminiert' },   // Woche des 20.4.
  { id: 'g3', project_id: P, jahr: 2027, kw: 22, titel: 'Mahd', status: 'geplant' },
  { id: 'g4', project_id: P, jahr: 2027, kw: 30, titel: 'Fertig', status: 'erledigt' },
  { id: 'g5', project_id: P, jahr: 2027, kw: 34, titel: 'Fällt aus', status: 'entfallen' },
]
const termine = naechsteTermine({ projectId: P, einsaetze, gaenge, heute })
pruefe(termine.map(t => t.titel).join('|') === 'Heute|Gießen|Mahd', 'Termine: heute, fester Termin, dann Pflegegang; Vergangenes und Doppeltes fehlt')
pruefe(termine[2].fest === false && termine[2].datum === '2027-05-31' && termine[2].gangId === 'g3', 'Pflegegang trägt den Montag seiner Woche')
pruefe(pflegeFortschritt({ projectId: P, gaenge, jahr: 2027 }).gesamt === 4, 'entfallene Pflegegänge zählen nicht')
pruefe(pflegeFortschritt({ projectId: P, gaenge, jahr: 2027 }).erledigt === 1, 'erledigte Pflegegänge gezählt')

let stand = standInWorten({ letzte: neu, termine, heute })
pruefe(stand[0] === 'Zuletzt waren wir am 12. März bei Ihnen vor Ort: Rückschnitt.', 'Satz zum letzten Einsatz')
pruefe(stand[1] === 'Heute sind wir wieder bei Ihnen.', 'Termin am heutigen Tag')
stand = standInWorten({ letzte: neu, termine: termine.slice(1), heute })
pruefe(stand[1] === 'Der nächste Termin ist am 20. April.', 'Satz zum nächsten festen Termin')
stand = standInWorten({ letzte: [], termine: termine.slice(2), heute })
pruefe(stand[0] === 'Auf diesem Standort ist noch kein Einsatz dokumentiert.', 'ohne Einsatz wird nichts behauptet')
pruefe(stand[1] === 'Der nächste Pflegegang ist für die Woche ab 31. Mai geplant.', 'Satz zum Pflegegang ohne festen Tag')
stand = standInWorten({ letzte: [], termine: [], heute })
pruefe(stand.length === 2 && stand[1] === 'Ein nächster Termin steht noch nicht fest.', 'ohne Termin: ehrlicher Satz, kein dritter')
stand = standInWorten({ letzte: [], termine: [], wuensche: [{ status: 'offen' }], angebote: [{ status: 'versendet' }], heute })
pruefe(stand[2] === 'Ihre Rückfrage ist bei uns in Prüfung.', 'offene Rückfrage geht vor Angebot')
stand = standInWorten({ letzte: [], termine: [], angebote: [{ status: 'versendet' }, { status: 'angenommen' }], heute })
pruefe(stand[2] === 'Ein Angebot liegt Ihnen zur Prüfung vor.', 'Angebot zur Prüfung wird genannt')
pruefe(!/€|EUR|\d+,\d+ h/.test(JSON.stringify(stand)), 'Satz nennt weder Beträge noch Stunden')

// Testdaten der Abnahme: gleicher Aufbau wie die Kunden-Ansichten
const fx = portalFixture(heute)
pruefe(ersterStandort({ ...fx, heute }).id === 'test-hof', 'Standort mit der jüngsten Bewegung steht vorn')
const seite = standortSeite({ projekt: fx.projekte[0], ...fx, heute })
pruefe(seite.letzte.length === 2 && seite.letzte[0].titel === 'Rückschnitt und Mulchen', 'Testdaten: zwei Einsätze, neuester zuerst')
pruefe(seite.letzte[0].fotos.length === 3, 'Testdaten: drei Fotos am letzten Einsatz')
pruefe(seite.termine.length === 3 && seite.termine[0].fest, 'Testdaten: ein fester Termin, zwei Pflegegänge')
pruefe(seite.stand.length === 2, 'Testdaten: zwei Sätze zum Stand')
const garten = standortSeite({ projekt: fx.projekte[1], ...fx, heute })
pruefe(garten.letzte.length === 1 && garten.letzte[0].titel === '' && garten.termine.length === 0, 'zweiter Standort: ein Tag mit Stunden, kein Termin')
const neuerStandort = portalFixture(heute, 'neu')
pruefe(standortSeite({ projekt: neuerStandort.projekte[0], ...neuerStandort, heute }).letzte.length === 0, 'Variante „neu“: nichts geschehen')
pruefe(portalFixture(heute, 'ohne').projekte.length === 0, 'Variante „ohne“: kein Standort')

// Jahreswechsel: heute 1. Januar, Pflegegang in KW 53 des Vorjahres ist dieselbe Woche
const neujahr = new Date(2027, 0, 1)
const umJahr = naechsteTermine({ projectId: P, einsaetze: [], heute: neujahr, gaenge: [
  { id: 'x1', project_id: P, jahr: 2026, kw: 53, titel: 'Diese Woche', status: 'geplant' },
  { id: 'x2', project_id: P, jahr: 2026, kw: 52, titel: 'Letzte Woche', status: 'geplant' },
  { id: 'x3', project_id: P, jahr: 2027, kw: 2, titel: 'Übernächste', status: 'geplant' },
] })
pruefe(umJahr.map(t => t.titel).join('|') === 'Diese Woche|Übernächste', 'Jahreswechsel: KW 53 des Vorjahres zählt als laufende Woche')

console.log(`\n${ok} ok, ${fehler} Fehler`)
process.exit(fehler ? 1 : 0)
