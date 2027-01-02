// Lokale Änderungen überleben ein spät eintreffendes Laden.
//
// Die Oberfläche zeigt eine Änderung sofort und schreibt sie danach in die
// Datenbank. Kommt in der Zwischenzeit die Antwort eines Ladens an, das VOR
// der Änderung begonnen hat, kennt sie die Änderung nicht. Früher ersetzte
// diese Antwort die Liste einfach: Ein gerade bestätigter Zeiteintrag stand
// kurz da und verschwand wieder (bei langsamem Netz auch für echte Nutzer,
// obwohl er gespeichert war).
//
// Deshalb führt der Kontext ein Protokoll seiner eigenen Änderungen und legt
// es über jede Ladeantwort. Reine Logik ohne React, geprüft mit
// scripts/test-lokale-aenderungen.mjs.

/**
 * @typedef {{nr: number, art: 'neu'|'aendern'|'weg', id: string, wert?: object, offen: boolean}} Aenderung
 * nr zählt fortlaufend; offen heißt: das Schreiben ist noch nicht bestätigt.
 */

export function neuesProtokoll() {
  return { zaehler: 0, liste: [] }
}

/** Trägt eine Änderung ein und gibt sie zurück (für bestaetigt/verworfen). */
export function merke(protokoll, art, id, wert) {
  const a = { nr: ++protokoll.zaehler, art, id, wert, offen: true }
  protokoll.liste.push(a)
  return a
}

/** Das Schreiben hat geklappt. Die Änderung bleibt stehen, bis kein früher begonnenes Laden mehr aussteht. */
export function bestaetigt(protokoll, aenderung) {
  aenderung.offen = false
}

/** Das Schreiben ist gescheitert und die Anzeige wurde zurückgenommen: Die Änderung gilt nicht mehr. */
export function verworfen(protokoll, aenderung) {
  protokoll.liste = protokoll.liste.filter(a => a !== aenderung)
}

/** Stand des Protokolls beim Beginn eines Ladens. */
export function ladeBeginn(protokoll) {
  return protokoll.zaehler
}

/**
 * Legt die eigenen Änderungen über eine Ladeantwort: alle, deren Schreiben
 * noch aussteht, und alle, die nach Beginn dieses Ladens gemacht wurden.
 *
 * @param {object[]} zeilen        Antwort der Datenbank
 * @param {object} protokoll
 * @param {number} beginn          Wert von ladeBeginn() beim Start dieses Ladens
 * @returns {object[]}
 */
export function mische(zeilen, protokoll, beginn) {
  let liste = [...(zeilen || [])]
  for (const a of protokoll.liste) {
    if (!a.offen && a.nr <= beginn) continue
    if (a.art === 'neu') {
      if (!liste.some(z => z.id === a.id)) liste = [a.wert, ...liste]
    } else if (a.art === 'aendern') {
      liste = liste.map(z => z.id === a.id ? { ...z, ...a.wert } : z)
    } else if (a.art === 'weg') {
      liste = liste.filter(z => z.id !== a.id)
    }
  }
  return liste
}

/** Nach einem Laden: Bestätigtes, das dieses Laden schon kennen musste, fällt aus dem Protokoll. */
export function raeumeAuf(protokoll, beginn) {
  protokoll.liste = protokoll.liste.filter(a => a.offen || a.nr > beginn)
}
