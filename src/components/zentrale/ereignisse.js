// Was zuletzt passiert ist – abgeleitet aus den Daten, die es gibt.
//
// Es gibt in der Datenbank kein Ereignisprotokoll. Ein Ereignis entsteht hier
// deshalb nur dort, wo eine Zeile selbst einen Zeitpunkt trägt:
//
//   Einsatz erledigt      jobs.status = 'done', Tag = jobs.date (nur der Tag)
//   Stunden bestätigt     time_entries.created_at, mit job_id
//   Zeit gebucht          time_entries.created_at, ohne job_id
//   Aufgabe erledigt      tasks.status = 'done', Zeitpunkt = tasks.updated_at
//   Foto                  job_photos.created_at
//   Baum erfasst          biome_baum.created_at
//   Baumkontrolle         biome_kontrolle.datum (nur der Tag)
//   In Karte eingezeichnet map_features.created_at
//   Sensor auffällig      sensors.status ≠ ok, Zeitpunkt = sensors.last_updated
//
// Wer eine Aufgabe erledigt oder einen Einsatz abgeschlossen hat, steht nicht
// in den Daten. Dort wird niemand genannt bzw. nur, wer eingeteilt war.
//
// Reine Logik ohne React, geprüft mit scripts/test-zentrale.mjs.

const zeit = (wert) => { const t = new Date(wert).getTime(); return Number.isFinite(t) ? t : null }
const tagVon = (wert) => String(wert || '').slice(0, 10)
// Ein reines Datum liegt am Mittag, damit es in jeder Zeitzone am selben Tag bleibt.
const mittag = (iso) => zeit(`${tagVon(iso)}T12:00:00`)
const lokalTag = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const FLAECHEN_WORT = { area: ['Fläche', 'Flächen'], bed: ['Beet', 'Beete'], tree: ['Baum', 'Bäume'] }

/**
 * @param {object} d
 * @param {object[]} [d.jobs]      Einsätze
 * @param {object[]} [d.tasks]     Aufgaben
 * @param {object[]} [d.entries]   Zeiteinträge – nur die, die die Person sehen darf
 * @param {object[]} [d.fotos]     job_photos (id, job_id, created_at, uploaded_by, url)
 * @param {object[]} [d.features]  map_features
 * @param {object[]} [d.sensors]
 * @param {object[]} [d.baeume]    Bäume aus dem Kataster, je mit kontrollen[]
 * @param {object[]} [d.personen]  Personen aus dem Kataster (id, name)
 * @param {Date} [jetzt]
 * @returns {object[]} Ereignisse, jüngstes zuerst
 */
export function leiteEreignisseAb(d, jetzt = new Date()) {
  const bis = jetzt.getTime()
  const aus = []
  const jobNach = new Map((d.jobs || []).map(j => [j.id, j]))
  const katasterName = new Map((d.personen || []).map(p => [p.id, p.name]))
  const push = (e) => { if (e.ts != null && e.ts <= bis) aus.push(e) }

  for (const j of d.jobs || []) {
    if (j.status !== 'done' || !j.date) continue
    push({
      id: `einsatz-${j.id}`, art: 'einsatz', ts: mittag(j.date), genau: false,
      titel: 'Einsatz erledigt', detail: j.title || 'Einsatz',
      ort: j.project_id ? { art: 'projekt', id: j.project_id } : null,
      // Eingeteilt, nicht „erledigt von“: mehr geben die Daten nicht her.
      werIds: j.assigned_users || [], werRolle: 'eingeteilt', link: `/jobs?open=${j.id}`,
    })
  }

  // Stunden: je Einsatz ein Ereignis (mehrere Personen bestätigen denselben Einsatz).
  const jeEinsatz = new Map()
  for (const e of d.entries || []) {
    const ts = zeit(e.created_at)
    if (ts == null) continue
    const h = Number(e.hours) || 0
    if (!e.job_id) {
      push({
        id: `zeit-${e.id}`, art: 'stunden', ts, genau: true,
        titel: 'Zeit gebucht', detail: e.description || '', stunden: h,
        ort: e.project_id ? { art: 'projekt', id: e.project_id } : null,
        werIds: [e.user_id].filter(Boolean), link: '/time',
      })
      continue
    }
    const g = jeEinsatz.get(e.job_id) || { ts: 0, stunden: 0, wer: new Set(), projekt: e.project_id }
    g.ts = Math.max(g.ts, ts); g.stunden += h; if (e.user_id) g.wer.add(e.user_id)
    jeEinsatz.set(e.job_id, g)
  }
  for (const [jobId, g] of jeEinsatz) {
    const j = jobNach.get(jobId)
    const projekt = j?.project_id || g.projekt
    push({
      id: `stunden-${jobId}`, art: 'stunden', ts: g.ts, genau: true,
      titel: 'Stunden bestätigt', detail: j?.title || '', stunden: g.stunden,
      ort: projekt ? { art: 'projekt', id: projekt } : null,
      werIds: [...g.wer], link: '/time',
    })
  }

  for (const t of d.tasks || []) {
    if (t.status !== 'done') continue
    push({
      id: `aufgabe-${t.id}`, art: 'aufgabe', ts: zeit(t.updated_at || t.created_at), genau: true,
      titel: 'Aufgabe erledigt', detail: t.title || '',
      ort: t.project_id ? { art: 'projekt', id: t.project_id } : null,
      werIds: [], link: `/tasks?open=${t.id}`,
    })
  }

  // Fotos: je Einsatz und Tag ein Ereignis, das jüngste Bild steht dafür.
  const jeFotoTag = new Map()
  for (const f of d.fotos || []) {
    const ts = zeit(f.created_at)
    if (ts == null) continue
    const k = `${f.job_id}|${lokalTag(ts)}`
    const g = jeFotoTag.get(k) || { ts: 0, n: 0, wer: new Set(), bild: null, job: f.job_id }
    if (ts >= g.ts) { g.ts = ts; g.bild = f.url || null }
    g.n += 1; if (f.uploaded_by) g.wer.add(f.uploaded_by)
    jeFotoTag.set(k, g)
  }
  for (const [k, g] of jeFotoTag) {
    const j = jobNach.get(g.job)
    push({
      id: `foto-${k}`, art: 'foto', ts: g.ts, genau: true,
      titel: g.n === 1 ? 'Foto hochgeladen' : `${g.n} Fotos hochgeladen`, detail: j?.title || '',
      ort: j?.project_id ? { art: 'projekt', id: j.project_id } : null,
      werIds: [...g.wer], bild: g.bild, link: j ? `/jobs?open=${j.id}` : null,
    })
  }

  // Kataster: je Standort und Tag ein Ereignis.
  const jeBaumTag = new Map()
  const jeKontrolle = new Map()
  for (const b of d.baeume || []) {
    const ts = zeit(b.created_at)
    if (ts != null) {
      const k = `${b.standort_id}|${lokalTag(ts)}`
      const g = jeBaumTag.get(k) || { ts: 0, n: 0, wer: new Set(), standort: b.standort_id, erster: b }
      g.ts = Math.max(g.ts, ts); g.n += 1; if (b.angelegt_von) g.wer.add(b.angelegt_von)
      jeBaumTag.set(k, g)
    }
    for (const c of b.kontrollen || []) {
      if (!c.datum) continue
      const k = `${b.standort_id}|${tagVon(c.datum)}`
      const g = jeKontrolle.get(k) || { ts: mittag(c.datum), n: 0, wer: new Set(), standort: b.standort_id }
      g.n += 1; if (c.durchgefuehrt_von) g.wer.add(c.durchgefuehrt_von)
      jeKontrolle.set(k, g)
    }
  }
  const katasterNamen = (ids) => [...ids].map(id => katasterName.get(id)).filter(Boolean)
  for (const [k, g] of jeBaumTag) {
    const b = g.erster
    push({
      id: `baum-${k}`, art: 'baum', ts: g.ts, genau: true,
      titel: g.n === 1 ? 'Baum erfasst' : `${g.n} Bäume erfasst`,
      detail: g.n === 1 ? [b.baumnummer, b.art_deutsch].filter(Boolean).join(' · ') : 'im Baumkataster',
      ort: { art: 'standort', id: g.standort }, werIds: [], werNamen: katasterNamen(g.wer),
      link: `/biome/baeume?standort=${g.standort}`,
    })
  }
  for (const [k, g] of jeKontrolle) {
    push({
      id: `kontrolle-${k}`, art: 'kontrolle', ts: g.ts, genau: false,
      titel: g.n === 1 ? 'Baum kontrolliert' : `${g.n} Bäume kontrolliert`, detail: '',
      ort: { art: 'standort', id: g.standort }, werIds: [], werNamen: katasterNamen(g.wer),
      link: `/biome/baeume?standort=${g.standort}`,
    })
  }

  // Karte: je Projekt, Art und Tag ein Ereignis (Luftbilder zählen nicht als Arbeit am Plan).
  const jeKartenTag = new Map()
  for (const f of d.features || []) {
    const wort = FLAECHEN_WORT[f.feature_type]
    const ts = zeit(f.created_at)
    if (!wort || ts == null || !f.project_id) continue
    const k = `${f.project_id}|${f.feature_type}|${lokalTag(ts)}`
    const g = jeKartenTag.get(k) || { ts: 0, n: 0, wer: new Set(), projekt: f.project_id, wort, erster: f }
    g.ts = Math.max(g.ts, ts); g.n += 1; if (f.created_by) g.wer.add(f.created_by)
    jeKartenTag.set(k, g)
  }
  for (const [k, g] of jeKartenTag) {
    push({
      id: `karte-${k}`, art: 'karte', ts: g.ts, genau: true,
      titel: `${g.n === 1 ? g.wort[0] : `${g.n} ${g.wort[1]}`} in die Karte eingezeichnet`,
      detail: g.n === 1 ? (g.erster.label || '') : '',
      ort: { art: 'projekt', id: g.projekt }, werIds: [...g.wer], link: `/projects/${g.projekt}`,
    })
  }

  for (const s of d.sensors || []) {
    if (s.status !== 'warning' && s.status !== 'critical') continue
    push({
      id: `sensor-${s.id}`, art: 'sensor', ts: zeit(s.last_updated), genau: true,
      titel: s.status === 'critical' ? 'Sensor meldet kritischen Wert' : 'Sensor meldet auffälligen Wert',
      detail: s.name || '', stufe: s.status,
      ort: s.project_id ? { art: 'projekt', id: s.project_id } : null,
      werIds: [], link: `/sensors/${s.id}`,
    })
  }

  return aus.sort((a, b) => b.ts - a.ts || a.id.localeCompare(b.id))
}

/** Der Ort mit dem jüngsten Ereignis und alles, was dort zuletzt geschah. */
export function letzterOrt(ereignisse) {
  const erstes = (ereignisse || []).find(e => e.ort)
  if (!erstes) return null
  const gleich = (e) => e.ort && e.ort.art === erstes.ort.art && e.ort.id === erstes.ort.id
  return { ort: erstes.ort, ereignis: erstes, weitere: ereignisse.filter(e => gleich(e) && e !== erstes) }
}
