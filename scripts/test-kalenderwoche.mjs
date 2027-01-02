// Regressionstest für Kalenderwoche und Wochenkopf (src/lib/kalenderwoche.js).
// Anlass: K6 in KRITIK-RUNDE2.md, falsches Jahr im Kopf des Wochenplans.
//
//   node scripts/test-kalenderwoche.mjs
import { isoWoche, wochenBereich, wochenKopf, wochenBereichLang } from '../src/lib/kalenderwoche.js'
import { weekStart, getWeekDays, addDays } from '../src/lib/storage.js'

let ok = 0, fehler = 0
function pruefe(bedingung, text) {
  if (bedingung) { ok++; console.log(`  ok  ${text}`) }
  else { fehler++; console.log(`  FEHLER  ${text}`) }
}
const woche = iso => { const w = isoWoche(iso); return `${w.jahr}-${w.kw}` }
const kopf = iso => wochenKopf(getWeekDays(weekStart(iso)))

// ── ISO-Woche um den Jahreswechsel ──────────────────────────────────────────
// 2026 hat 53 Wochen (der 1.1.2026 ist ein Donnerstag).
pruefe(woche('2026-12-27') === '2026-52', 'So 27.12.2026 → KW 52/2026')
pruefe(woche('2026-12-28') === '2026-53', 'Mo 28.12.2026 → KW 53/2026')
pruefe(woche('2026-12-31') === '2026-53', 'Do 31.12.2026 → KW 53/2026')
pruefe(woche('2027-01-01') === '2026-53', 'Fr 1.1.2027 → KW 53 des Jahres 2026')
pruefe(woche('2027-01-03') === '2026-53', 'So 3.1.2027 → KW 53 des Jahres 2026')
pruefe(woche('2027-01-04') === '2027-1', 'Mo 4.1.2027 → KW 1/2027')
// 2024 hat 52 Wochen; die KW 1/2025 beginnt schon am 30.12.2024.
pruefe(woche('2024-12-29') === '2024-52', 'So 29.12.2024 → KW 52/2024')
pruefe(woche('2024-12-30') === '2025-1', 'Mo 30.12.2024 → KW 1 des Jahres 2025')
pruefe(woche('2024-12-31') === '2025-1', 'Di 31.12.2024 → KW 1 des Jahres 2025')
pruefe(woche('2025-01-01') === '2025-1', 'Mi 1.1.2025 → KW 1/2025')
// 2020 hat 53 Wochen; der 1.1.–3.1.2021 gehört noch dazu.
pruefe(woche('2020-12-31') === '2020-53', 'Do 31.12.2020 → KW 53/2020')
pruefe(woche('2021-01-03') === '2020-53', 'So 3.1.2021 → KW 53 des Jahres 2020')
pruefe(woche('2021-01-04') === '2021-1', 'Mo 4.1.2021 → KW 1/2021')
// Jahr, das an einem Montag beginnt: keine geteilte Woche.
pruefe(woche('2023-12-31') === '2023-52', 'So 31.12.2023 → KW 52/2023')
pruefe(woche('2024-01-01') === '2024-1', 'Mo 1.1.2024 → KW 1/2024')
// Mitten im Jahr.
pruefe(woche('2027-06-17') === '2027-24', 'Do 17.6.2027 → KW 24/2027')

// Jede Woche hat genau eine Nummer: sieben Tage, ein Ergebnis. Die Nummern
// zählen lückenlos hoch und springen nur am Jahresende auf 1 (geprüft 2019–2033).
{
  let lueckenlos = true, einheitlich = true
  let montag = weekStart('2019-01-07'), vorher = isoWoche(montag)
  for (let i = 0; i < 780; i++) {
    const tage = getWeekDays(montag)
    if (new Set(tage.map(woche)).size !== 1) einheitlich = false
    montag = addDays(montag, 7)
    const jetzt = isoWoche(montag)
    const weiter = jetzt.jahr === vorher.jahr ? jetzt.kw === vorher.kw + 1 : (jetzt.kw === 1 && jetzt.jahr === vorher.jahr + 1 && vorher.kw >= 52)
    if (!weiter) lueckenlos = false
    vorher = jetzt
  }
  pruefe(einheitlich, 'Montag bis Sonntag tragen immer dieselbe Woche (780 Wochen)')
  pruefe(lueckenlos, 'Wochen zählen lückenlos, Sprung auf 1 nur nach KW 52 oder 53')
}

// ── Wochenkopf (K6) ─────────────────────────────────────────────────────────
// Der Fehler: „KW 53 · 28.12. – 3.1.2026“, gesehen am 1.1.2027.
pruefe(kopf('2027-01-01') === 'KW 53 · 28.12.2026 – 3.1.2027', `1.1.2027: beide Jahre stehen da (${kopf('2027-01-01')})`)
pruefe(!kopf('2027-01-01').includes('3.1.2026'), '1.1.2027: der 3.1. trägt nicht mehr 2026')
pruefe(kopf('2026-12-30') === kopf('2027-01-02'), 'dieselbe Woche, derselbe Kopf, egal von welchem Tag aus')
pruefe(kopf('2024-12-31') === 'KW 1 · 30.12.2024 – 5.1.2025', `31.12.2024: KW 1 mit beiden Jahren (${kopf('2024-12-31')})`)
pruefe(kopf('2026-01-01') === 'KW 1 · 29.12.2025 – 4.1.2026', `1.1.2026 (${kopf('2026-01-01')})`)
pruefe(kopf('2027-01-04') === 'KW 1 · 4.1. – 10.1.2027', `Woche in einem Jahr: Jahr nur einmal (${kopf('2027-01-04')})`)
pruefe(kopf('2027-12-31') === 'KW 52 · 27.12.2027 – 2.1.2028', `31.12.2027 (${kopf('2027-12-31')})`)
pruefe(kopf('2024-01-01') === 'KW 1 · 1.1. – 7.1.2024', `Jahr beginnt am Montag (${kopf('2024-01-01')})`)
pruefe(wochenBereich('2027-03-29', '2027-04-04') === '29.3. – 4.4.2027', 'über die Monatsgrenze')

// ── Kalender-Überschrift ────────────────────────────────────────────────────
pruefe(wochenBereichLang('2027-01-04', '2027-01-10') === '4. – 10. Januar 2027', 'Woche in einem Monat nennt Anfang und Ende')
pruefe(wochenBereichLang('2027-03-29', '2027-04-04') === '29. März – 4. April 2027', 'über die Monatsgrenze')
pruefe(wochenBereichLang('2026-12-28', '2027-01-03') === '28. Dezember 2026 – 3. Januar 2027', 'über den Jahreswechsel mit beiden Jahren')

console.log(`\n${ok} ok, ${fehler} Fehler`)
process.exit(fehler ? 1 : 0)
