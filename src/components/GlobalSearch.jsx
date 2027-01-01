// Globale Suche (Cmd/Ctrl+K): durchsucht Projekte, Kunden, Aufgaben,
// Einsätze, Bäume (Baumkataster und Kartenobjekte), Standorte, Sensoren,
// Team & Navigation — springt direkt zum Ziel. Auf jeder Seite verfügbar
// (in Layout gerendert).
//
// Farben: Treffer tragen die Akzentfarbe, nur Sensoren ihre Statusfarbe.
// Vorher kam die Farbe aus dem Datensatz, und „Kunde“ war einmal violett,
// einmal grün.
import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X, CornerDownLeft, ArrowUp, ArrowDown, Folder, Building2, Check, Wrench, TreeDeciduous, MapPin, Trees } from 'lucide-react'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { A, SURFACE, BORDER, FG, MUTED, OK, WARN, DANGER, RADIUS, TEXT, SPACE, ELEV, tint } from '../lib/theme.js'
import { Avatar, SANS } from './ui.jsx'
import { TASK_STATUSES } from '../data/seed.js'
import { ladeDatenstand } from '../biome/daten.js'
import { allPeople } from '../lib/people.js'
import { formatDate } from '../lib/storage.js'
import {
  LayoutDashboard, CalendarDays, ListTodo, ListChecks, Map, BarChart2, Flower2,
  Clock, Database, FolderOpen, Radio, Users, Settings, UserCircle,
} from 'lucide-react'

const TASK_S = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Einsätze', to: '/einsaetze', icon: CalendarDays },
  { label: 'Einsätze · Kalender', to: '/einsaetze?view=kalender', icon: CalendarDays },
  { label: 'Einsätze · Wochenplan', to: '/einsaetze?view=wochenplan', icon: CalendarDays },
  { label: 'Offene Aufgaben', to: '/tasks', icon: ListTodo },
  { label: 'Einsatzübersicht (Liste)', to: '/einsaetze?view=liste', icon: ListChecks },
  { label: 'BIOME™ Karte', to: '/map', icon: Map },
  { label: 'Analysen', to: '/analyse', icon: BarChart2 },
  { label: 'Baumkataster (BIOME™ Bestand)', to: '/biome/baeume', icon: TreeDeciduous },
  { label: 'Pflege', to: '/pflege', icon: ListChecks },
  { label: 'MANA™ Ausschreibungen', to: '/mana', icon: Search },
  { label: 'Klima-Dashboard', to: '/klima', icon: BarChart2 },
  { label: 'Florales™', to: '/planning', icon: Flower2 },
  { label: 'Zeiten', to: '/time', icon: Clock },
  { label: 'Stammdaten', to: '/data', icon: Database },
  { label: 'Drive', to: '/drive', icon: FolderOpen },
  { label: 'Sensoren', to: '/sensors', icon: Radio },
  { label: 'Team', to: '/team', icon: Users },
  { label: 'Mein Profil', to: '/profile', icon: UserCircle },
  { label: 'Einstellungen', to: '/settings', icon: Settings },
]

const SENSOR_STATUS_COLOR = { critical: DANGER, warning: WARN, ok: OK }

// Einfaches Scoring: exakt > Wortanfang > Präfix > Teilstring; leer = kein Treffer
function score(text, q) {
  if (!text) return 0
  const t = text.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.split(/[\s\-_/]+/).some(w => w.startsWith(q))) return 60
  if (t.includes(q)) return 40
  return 0
}

export default function GlobalSearch() {
  const { projects, clients, tasks, jobs, sensors, mapFeatures } = useOps()
  const { profileForTeamId } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Baumkataster (Bestandsbäume und Standorte): erst laden, wenn die Suche zum
  // ersten Mal aufgeht. Der Datenstand ist derselbe, den der Bestand zeigt, und
  // wird dort zwischengespeichert. Ist er nicht erreichbar, sucht die Suche
  // ohne ihn weiter; der Bestand selbst meldet den Fehler.
  const [kataster, setKataster] = useState(null)
  useEffect(() => {
    if (!open || kataster) return
    let abgebrochen = false
    ladeDatenstand()
      .then(d => { if (!abgebrochen) setKataster({ baeume: d.baeume || [], standorte: d.standorte || [] }) })
      .catch(() => { if (!abgebrochen) setKataster({ baeume: [], standorte: [] }) })
    return () => { abgebrochen = true }
  }, [open, kataster])

  // Cmd/Ctrl+K global; „/" öffnet ebenfalls (außerhalb von Eingabefeldern)
  useEffect(() => {
    function onKey(e) {
      const tag = document.activeElement?.tagName
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault(); setOpen(o => !o)
      } else if (e.key === '/' && !inField && !open) {
        e.preventDefault(); setOpen(true)
      } else if (e.key === 'Escape' && open) {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // Trigger-Button aus der Rail/Topbar
  useEffect(() => {
    window.__lumaSearch = () => setOpen(true)
    return () => { delete window.__lumaSearch }
  }, [])

  useEffect(() => {
    if (open) { setQuery(''); setActive(0); setTimeout(() => inputRef.current?.focus(), 30) }
  }, [open])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = []

    if (!q) {
      // Ohne Eingabe: Schnellnavigation anbieten
      return NAV_ITEMS.slice(0, 7).map(n => ({
        type: 'nav', id: n.to, label: n.label, sub: 'Seite öffnen',
        icon: n.icon, color: MUTED, to: n.to, s: 1,
      }))
    }

    const push = (r, s) => { if (s > 0) out.push({ ...r, s }) }

    projects.forEach(p => {
      const s = Math.max(score(p.name, q), score(p.client, q) * 0.7, score(p.location, q) * 0.6)
      push({ type: 'Projekt', id: p.id, label: p.name, sub: p.client || p.location || 'Projekt', emoji: <Folder size={14} />, color: A, to: `/projects/${p.id}` }, s)
    })

    clients.forEach(c => {
      const s = Math.max(score(c.name, q), score(c.contact_name, q) * 0.6)
      push({ type: 'Kunde', id: c.id, label: c.name, sub: c.contact_name || 'Kunde', emoji: <Building2 size={14} />, color: A, to: `/clients/${c.id}` }, s)
    })

    ;(tasks || []).forEach(t => {
      const proj = projects.find(p => p.id === t.project_id)
      const s = Math.max(score(t.title, q), score(t.description, q) * 0.4, score(proj?.name, q) * 0.5)
      const st = TASK_S[t.status]
      push({ type: 'Aufgabe', id: t.id, label: t.title, sub: [st?.label, proj?.name, t.due_date ? `fällig ${formatDate(t.due_date)}` : null].filter(Boolean).join(' · '), emoji: <Check size={14} />, color: A, to: `/tasks?open=${t.id}` }, s)
    })

    jobs.forEach(j => {
      const proj = projects.find(p => p.id === j.project_id)
      const s = Math.max(score(j.title, q), score(proj?.name, q) * 0.5, score(j.location, q) * 0.5)
      push({ type: 'Einsatz', id: j.id, label: j.title, sub: [formatDate(j.date), proj?.name].filter(Boolean).join(' · '), emoji: <Wrench size={14} />, color: A, to: `/jobs?open=${j.id}` }, s)
    })

    mapFeatures.forEach(f => {
      if (f.feature_type === 'drone_image') return
      const props = f.properties || {}
      const s = Math.max(score(f.label, q), score(props.baumnummer, q), score(props.baumart_deutsch, q) * 0.9, score(props.baumart_latein, q) * 0.8)
      const isTree = f.feature_type === 'tree'
      push({ type: isTree ? 'Baum' : 'Kartenobjekt', id: f.id, label: f.label || props.baumart_deutsch || 'Baum', sub: [props.baumnummer, props.baumart_latein, isTree ? 'neu erfasst, auf der Karte' : 'auf der Karte'].filter(Boolean).join(' · '), emoji: isTree ? <TreeDeciduous size={14} /> : <MapPin size={14} />, color: A, to: `/map?feature=${f.id}` }, s)
    })

    // Baumkataster: Bestandsbäume nach Nummer und Art, Standorte nach Name,
    // Kürzel und Adresse. Ein Treffer am Standort zieht dessen Bäume nicht mit,
    // sonst stünden bei „Marzahner“ zwölf Bäume vor dem Standort.
    const standortName = Object.fromEntries((kataster?.standorte || []).map(o => [o.id, o.name]))
    ;(kataster?.standorte || []).forEach(o => {
      const s = Math.max(score(o.name, q), score(o.kuerzel, q) * 0.9, score(o.adresse, q) * 0.6)
      const anzahl = kataster.baeume.filter(b => b.standort_id === o.id).length
      push({ type: 'Standort', id: o.id, label: o.name, sub: [o.adresse, anzahl === 1 ? '1 Baum im Kataster' : `${anzahl} Bäume im Kataster`].filter(Boolean).join(' · '), emoji: <Trees size={14} />, color: A, to: `/biome/baeume?standort=${encodeURIComponent(o.id)}` }, s)
    })
    ;(kataster?.baeume || []).forEach(b => {
      const s = Math.max(score(b.baumnummer, q), score(b.art_deutsch, q) * 0.9, score(b.art_wissenschaftlich, q) * 0.8)
      push({ type: 'Baum', id: `kataster-${b.id}`, label: [b.baumnummer, b.art_deutsch || b.art_wissenschaftlich].filter(Boolean).join(' · ') || 'Baum', sub: [b.art_deutsch ? b.art_wissenschaftlich : null, standortName[b.standort_id], 'Baumkataster'].filter(Boolean).join(' · '), emoji: <TreeDeciduous size={14} />, color: A, to: `/biome/baeume?baum=${encodeURIComponent(b.id)}` }, s)
    })

    sensors.forEach(se => {
      const proj = projects.find(p => p.id === se.project_id)
      const s = Math.max(score(se.name, q), score(se.type, q) * 0.5, score(proj?.name, q) * 0.5)
      push({ type: 'Sensor', id: se.id, label: se.name, sub: [proj?.name, `${se.value}${se.unit}`].filter(Boolean).join(' · '), emoji: <Radio size={14} />, color: SENSOR_STATUS_COLOR[se.status] || MUTED, to: `/sensors/${se.id}` }, s)
    })

    allPeople().forEach(u => {
      const prof = u.freelancer ? null : profileForTeamId(u.id)
      const s = Math.max(score(u.name, q), score(prof?.name, q))
      push({ type: 'Person', id: u.id, label: prof?.name || u.name, sub: u.freelancer ? 'Freelancer' : u.role, avatar: { initials: u.initials, color: u.color, src: prof?.avatar_url }, color: u.color, to: u.freelancer ? '/data?tab=people' : '/team' }, s)
    })

    NAV_ITEMS.forEach(n => {
      push({ type: 'nav', id: n.to, label: n.label, sub: 'Seite öffnen', icon: n.icon, color: MUTED, to: n.to }, score(n.label, q))
    })

    return out.sort((a, b) => b.s - a.s).slice(0, 20)
  }, [query, projects, clients, tasks, jobs, sensors, mapFeatures, kataster, profileForTeamId])

  useEffect(() => { setActive(0) }, [query])

  function go(r) {
    if (!r) return
    setOpen(false)
    navigate(r.to)
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]) }
  }

  // aktives Element in Sicht scrollen
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 3000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh', paddingLeft: 16, paddingRight: 16 }}
      onClick={() => setOpen(false)}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(3px)' }} />
      <div onClick={e => e.stopPropagation()} className="lu-fade-in"
        style={{ position: 'relative', width: '100%', maxWidth: 560, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.xl, boxShadow: ELEV[3], overflow: 'hidden' }}>

        {/* Eingabe */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: `1px solid ${BORDER}` }}>
          <Search size={17} color={MUTED} />
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Projekt, Baum, Standort, Aufgabe, Einsatz …" aria-label="Suchen"
            style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: FG, fontSize: 15, fontFamily: SANS }} />
          <button onClick={() => setOpen(false)} aria-label="Schließen" className="lu-btn-ghost lu-tap-icon"
            style={{ width: 30, height: 30, borderRadius: RADIUS.md, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <X size={13} />
          </button>
        </div>

        {/* Ergebnisse */}
        <div ref={listRef} style={{ maxHeight: '52vh', overflowY: 'auto', padding: 6 }}>
          {results.length === 0 ? (
            <div style={{ padding: '28px 18px', textAlign: 'center', color: MUTED, fontSize: TEXT.sm }}>
              Kein Treffer für „{query}“
            </div>
          ) : results.map((r, i) => (
            <button key={`${r.type}-${r.id}`} data-idx={i} data-test="suchtreffer" data-art={r.type} onClick={() => go(r)} onMouseEnter={() => setActive(i)} className="lu-tap"
              style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '9px 12px', borderRadius: 10, border: 'none', background: i === active ? `color-mix(in srgb, ${A} 10%, transparent)` : 'transparent', cursor: 'pointer', textAlign: 'left' }}>
              {/* Icon / Avatar / Emoji */}
              {r.avatar ? (
                <Avatar initials={r.avatar.initials} color={r.avatar.color} size={26} src={r.avatar.src} />
              ) : r.icon ? (
                <span style={{ width: 26, height: 26, borderRadius: 7, background: tint(r.color, 12), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <r.icon size={14} color={r.color} />
                </span>
              ) : (
                <span style={{ width: 26, height: 26, borderRadius: 7, background: tint(r.color, 12), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>{r.emoji}</span>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, color: FG, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</div>
                {r.sub && <div style={{ fontSize: TEXT.xs, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.sub}</div>}
              </div>
              {r.type !== 'nav' && (
                <span style={{ fontSize: TEXT.xs, color: MUTED, flexShrink: 0 }}>{r.type}</span>
              )}
            </button>
          ))}
        </div>

        {/* Fußleiste mit Hinweisen */}
        <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[4], padding: `${SPACE[2]} ${SPACE[4]}`, borderTop: `1px solid ${BORDER}`, fontSize: TEXT.xs, color: MUTED }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><ArrowUp size={10} /><ArrowDown size={10} /> Navigieren</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CornerDownLeft size={10} /> Öffnen</span>
          <span style={{ marginLeft: 'auto' }}>Esc schließt</span>
        </div>
      </div>
    </div>
  )
}
