// Meldungen an die Leiste unten (App.jsx, DbToast). Ein Ort für die
// wiederkehrenden Sätze, damit sie überall gleich klingen.
// Erfolge beginnen mit ✓ (das Zeichen wird nicht angezeigt, es wählt die Farbe).

export const SPEICHERN_ZURUECKGENOMMEN =
  'Das Speichern hat nicht geklappt. Die Änderung wurde zurückgenommen – bitte Verbindung prüfen und noch einmal versuchen.'

export function melde(text) {
  if (typeof window !== 'undefined') window.__lumaToast?.(text)
}

export function meldeErfolg(text) { melde(`✓ ${text}`) }

/** Fehler beim Speichern: Anzeige zurücknehmen und verständlich melden. */
export function speicherFehler(error, zuruecknehmen) {
  console.error('[DB] Speichern fehlgeschlagen:', error?.message || error)
  try { zuruecknehmen?.() } catch (e) { console.error(e) }
  melde(SPEICHERN_ZURUECKGENOMMEN)
}
