// Datenquellen des Kundenportals an einer Stelle: die Kunden-Ansichten
// (v_kunde_*), die Rückfragen (kunde_wuensche) und die Pflanzpläne.
//
// Im Fixture-Modus (Abnahme) kommen erfundene Testdaten aus fixtures/portal.js
// und Rückfragen bleiben im Browser. Vite ersetzt die Bedingung beim
// Produktionsbau durch false, der Zweig samt Import fällt aus dist/ heraus.
import { sb } from './supabase.js'
import { isNetworkError } from './outbox.js'

// Ohne „?.“: nur die direkte Schreibweise ersetzt Vite beim Bauen.
const FIXTURE = !!import.meta.env.VITE_BIOME_FIXTURE
let fixtureWuensche = []

/** Select, das bei fehlender Ansicht nicht abstürzt, sondern leer zurückkommt.
 *  `netz` unterscheidet „keine Verbindung“ von „Ansicht gibt es noch nicht“:
 *  sonst bekäme ein Kunde ohne Netz gesagt, sein Portal werde eingerichtet. */
async function safeRows(query) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  try {
    const { data, error } = await query
    if (error) return { rows: [], fehlt: true, netz: offline || isNetworkError(error) }
    return { rows: data || [], fehlt: false, netz: false }
  } catch (e) {
    return { rows: [], fehlt: true, netz: offline || isNetworkError(e) }
  }
}

const wuenscheLaden = () => sb.from('kunde_wuensche').select('*').order('created_at', { ascending: false })

/**
 * Lädt alles, was das Portal zeigt.
 * @returns {Promise<{netzFehler: boolean, portalFehlt: boolean, kunde, projekte,
 *   leistungen, plaene, gaenge, einsaetze, fotos, angebote, wuensche, pflanzplaene}>}
 */
export async function ladePortalDaten(orgId) {
  if (FIXTURE) {
    const { portalFixture } = await import('../../fixtures/portal.js')
    let variante = ''
    try { variante = localStorage.getItem('luma_abnahme_portal') || '' } catch { /* ohne Speicher: Standard */ }
    const fx = portalFixture(new Date(), variante)
    return { netzFehler: false, portalFehlt: false, ...fx, wuensche: [...fixtureWuensche, ...fx.wuensche] }
  }

  const [k, pr, le, pl, ga, ei, fo, an, wu, pp] = await Promise.all([
    safeRows(sb.from('v_kunde_auftraggeber').select('id, name')),
    safeRows(sb.from('v_kunde_projekte').select('*')),
    safeRows(sb.from('v_kunde_leistungen').select('*')),
    safeRows(sb.from('v_kunde_pflegeplan').select('*')),
    safeRows(sb.from('v_kunde_gaenge').select('*')),
    safeRows(sb.from('v_kunde_einsaetze').select('*')),
    safeRows(sb.from('v_kunde_fotos').select('*')),
    safeRows(sb.from('v_kunde_angebote').select('*')),
    safeRows(wuenscheLaden()),
    orgId
      ? safeRows(sb.from('pflanzplaene').select('*').eq('org_id', orgId).order('updated_at', { ascending: false }))
      : Promise.resolve({ rows: [], fehlt: false }),
  ])

  return {
    netzFehler: [k, pr, le].some(r => r.netz),
    // Fehlen die Kunden-Ansichten, sagen wir das deutlich, statt eine leere
    // Seite zu zeigen.
    portalFehlt: pr.fehlt && le.fehlt,
    // Die Ansicht liefert ausschließlich den eigenen Auftraggeber (oder nichts).
    kunde: k.rows[0] || null,
    projekte: pr.rows, leistungen: le.rows, plaene: pl.rows, gaenge: ga.rows,
    einsaetze: ei.rows, fotos: fo.rows, angebote: an.rows, wuensche: wu.rows,
    pflanzplaene: pp.rows,
  }
}

/**
 * Schickt eine Rückfrage ab. Sie landet beim Team als Aufgabe.
 * @returns {Promise<{fehler?: string, wuensche?: Array}>}
 */
export async function sendeRueckfrage(eintrag) {
  if (FIXTURE) {
    fixtureWuensche = [{ id: `test-w${fixtureWuensche.length + 1}`, created_at: new Date().toISOString(), ...eintrag }, ...fixtureWuensche]
    return { wuensche: fixtureWuensche }
  }
  const { error } = await sb.from('kunde_wuensche').insert(eintrag)
  if (error) return { fehler: error.message }
  const { data } = await wuenscheLaden()
  return { wuensche: data || [] }
}
