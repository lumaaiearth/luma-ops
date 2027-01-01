// Pflanzplan: Projekte laden und sichern.
// Quelle ist die Tabelle public.pflanzprojekte (Migration 20270101). Solange es
// sie nicht gibt – oder im Fixture-Modus – liegen die Projekte nur in diesem
// Browser; die Seite sagt das dann offen an.
import { sb } from './supabase.js'

const FIXTURE = !!import.meta.env?.VITE_BIOME_FIXTURE
const LOKAL = 'luma-pflanzprojekte'

const lokalLesen = () => { try { return JSON.parse(localStorage.getItem(LOKAL)) || [] } catch { return [] } }
const lokalSchreiben = l => { try { localStorage.setItem(LOKAL, JSON.stringify(l)); return true } catch { return false } }
const neueId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))

/** Liste ohne Inhalte. Gibt { liste, lokal } zurück; lokal=true heißt: nur in diesem Browser. */
export async function projekteLaden() {
  if (!FIXTURE) {
    const { data, error } = await sb.from('pflanzprojekte').select('id,kuerzel,name,stand,updated_at').order('updated_at', { ascending: false })
    if (!error) return { liste: data, lokal: false }
  }
  return { liste: lokalLesen().map(({ daten, plan_bild, ...kopf }) => kopf).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')), lokal: true }
}

/** Ein Projekt samt Lageplan als Projektdatei des Planers. */
export async function projektLaden(id, lokal) {
  let zeile
  if (lokal) zeile = lokalLesen().find(p => p.id === id)
  else { const { data, error } = await sb.from('pflanzprojekte').select('daten,plan_bild').eq('id', id).single(); if (error) throw error; zeile = data }
  if (!zeile) throw new Error('Projekt nicht gefunden')
  const d = zeile.daten; d.plan = { ...(d.plan || {}), bild: zeile.plan_bild || '' }; return d
}

/** Sichert den Stand. bild nur mitgeben, wenn sich der Lageplan geändert hat (undefined = unverändert). */
export async function projektSichern(id, projekt, bild, lokal, userId) {
  const kopf = { kuerzel: projekt.projekt?.kuerzel || 'NEU', name: projekt.projekt?.name || '', stand: projekt.projekt?.stand || '', updated_at: new Date().toISOString() }
  const daten = { ...projekt, plan: { ...(projekt.plan || {}), bild: '' } }
  if (lokal) {
    const l = lokalLesen(), i = l.findIndex(p => p.id === id), alt = i >= 0 ? l[i] : {}
    const neu = { ...alt, id, ...kopf, daten, plan_bild: bild !== undefined ? bild : alt.plan_bild || '' }
    if (i >= 0) l[i] = neu; else l.push(neu)
    if (!lokalSchreiben(l)) throw new Error('Der Browserspeicher ist voll')
    return
  }
  const zeile = { id, ...kopf, daten, updated_by: userId || null }; if (bild !== undefined) zeile.plan_bild = bild
  const { error } = await sb.from('pflanzprojekte').upsert(zeile, { onConflict: 'id' }); if (error) throw error
}

export async function projektLoeschen(id, lokal) {
  if (lokal) { lokalSchreiben(lokalLesen().filter(p => p.id !== id)); return }
  const { error } = await sb.from('pflanzprojekte').delete().eq('id', id); if (error) throw error
}

export { neueId }
