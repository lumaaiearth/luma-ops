// Regressionstest für src/lib/lokaleAenderungen.js
//
//   node scripts/test-lokale-aenderungen.mjs
import { neuesProtokoll, merke, bestaetigt, verworfen, ladeBeginn, mische, raeumeAuf } from '../src/lib/lokaleAenderungen.js'

let ok = 0, fehler = 0
function pruefe(bedingung, text) {
  if (bedingung) { ok++; console.log(`  ok  ${text}`) }
  else { fehler++; console.log(`  FEHLER  ${text}`) }
}
const ids = l => l.map(z => z.id).join()

// Der Fall aus dem Deploy-Tor: Laden beginnt, Eintrag wird angelegt, Ladeantwort (ohne ihn) kommt an.
{
  const p = neuesProtokoll()
  const beginn = ladeBeginn(p)
  const a = merke(p, 'neu', 'e1', { id: 'e1', hours: 4.5 })
  pruefe(ids(mische([], p, beginn)) === 'e1', 'spätes Laden verliert den gerade angelegten Eintrag nicht (Schreiben steht aus)')
  bestaetigt(p, a)
  pruefe(ids(mische([], p, beginn)) === 'e1', 'auch nicht, wenn das Schreiben vor der Ladeantwort bestätigt wurde')
  pruefe(ids(mische([{ id: 'x' }], p, beginn)) === 'e1,x', 'Zeilen der Datenbank bleiben, der eigene Eintrag steht vorn')
  pruefe(ids(mische([{ id: 'e1', hours: 4.5 }], p, beginn)) === 'e1', 'kennt die Antwort den Eintrag schon, steht er nicht doppelt da')
  raeumeAuf(p, beginn)
  pruefe(p.liste.length === 1, 'nach diesem Laden bleibt die Änderung im Protokoll (sie ist jünger als sein Beginn)')
  const spaeter = ladeBeginn(p)
  pruefe(ids(mische([], p, spaeter)) === '', 'ein Laden, das NACH dem bestätigten Schreiben beginnt, gilt: fehlt der Eintrag dort, ist er weg')
  raeumeAuf(p, spaeter)
  pruefe(p.liste.length === 0, 'danach ist das Protokoll leer')
}

// Gescheitertes Schreiben: Die Änderung darf nicht wieder auftauchen.
{
  const p = neuesProtokoll()
  const beginn = ladeBeginn(p)
  const a = merke(p, 'neu', 'e2', { id: 'e2' })
  verworfen(p, a)
  pruefe(ids(mische([], p, beginn)) === '', 'gescheitertes Anlegen taucht nach dem Laden nicht wieder auf')
}

// Löschen und Ändern während des Ladens
{
  const p = neuesProtokoll()
  const beginn = ladeBeginn(p)
  merke(p, 'weg', 'alt')
  merke(p, 'aendern', 'b', { hours: 3 })
  const l = mische([{ id: 'alt' }, { id: 'b', hours: 2, date: '2027-01-01' }], p, beginn)
  pruefe(ids(l) === 'b', 'zurückgenommener Eintrag kommt mit der Ladeantwort nicht zurück')
  pruefe(l[0].hours === 3 && l[0].date === '2027-01-01', 'geänderte Felder bleiben, der Rest kommt aus der Datenbank')
}

// Bestätigen und gleich zurücknehmen, dann kommt die Antwort
{
  const p = neuesProtokoll()
  const beginn = ladeBeginn(p)
  merke(p, 'neu', 'e3', { id: 'e3' })
  merke(p, 'weg', 'e3')
  pruefe(ids(mische([], p, beginn)) === '', 'angelegt und zurückgenommen: bleibt weg')
}

// Ohne eigene Änderungen gilt die Antwort unverändert
pruefe(ids(mische([{ id: 'a' }, { id: 'b' }], neuesProtokoll(), 0)) === 'a,b' && mische(null, neuesProtokoll(), 0).length === 0, 'ohne eigene Änderungen gilt die Ladeantwort')

console.log(`\n═══ Lokale Änderungen: ${ok} bestanden, ${fehler} fehlgeschlagen ═══`)
process.exit(fehler ? 1 : 0)
