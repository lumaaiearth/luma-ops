import { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { MapContainer, TileLayer, WMSTileLayer, Marker, Popup, useMap, useMapEvents, GeoJSON, ImageOverlay, Circle, CircleMarker, Tooltip, ZoomControl } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import '@geoman-io/leaflet-geoman-free'
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css'
import { useOps } from '../context/OpsContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { sb, SUPABASE_URL } from '../lib/supabase.js'
import { A, BG, SURFACE, BORDER, FG, MUTED, CARD, DANGER, TEXT, SPACE, RADIUS, ELEV, A06, A10, A14, A18 } from '../lib/theme.js'
import { JOB_TYPES, TASK_PRIORITIES, TASK_STATUSES } from '../data/seed.js'
import { findPerson, avatarFor } from '../lib/people.js'
import { DateInput, Avatar, Badge, EmptyState } from '../components/ui.jsx'

const TASK_P = Object.fromEntries(TASK_PRIORITIES.map(p => [p.id, p]))
const TASK_S = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))
import { isoToday, addDays, genId } from '../lib/storage.js'
import { compressImage } from '../lib/images.js'
import { ROLOFF_VS, STAMMUMFANG, KONTROLLE_HINWEIS, schutzschwelleErreicht } from '../biome/baumStandards.js'
import { useIsMobile } from '../lib/useIsMobile.js'
import TreeQuickForm from '../components/TreeQuickForm.jsx'
import FeaturePanel from '../components/FeaturePanel.jsx'
import KartenAustausch from '../components/KartenAustausch.jsx'
import EckenBildEbene from '../components/EckenBildEbene.jsx'
import OrthoErzeugen from '../components/OrthoErzeugen.jsx'
import OfflineDialog from '../components/OfflineDialog.jsx'
import { OFFLINE_ERLAUBT } from '../lib/offlineKacheln.js'
import { bildEcken } from '../lib/eckenTransform.js'
import { clipPolygone, vergleichsKandidaten, aufnahmeDatum } from '../lib/vergleich.js'
import { TREE_SPECIES, matchSpecies, rememberSpecies } from '../data/treeSpecies.js'
import { useSpeicherUrl } from '../components/SpeicherBild.jsx'
import { TILES, GRUNDKARTEN, GRUNDKARTEN_GRUPPEN, LAYER_CATS, OPEN_LAYERS, legendeUrl } from '../data/biomeLayers.js'
import { geometryCentroid, geomMeasures } from '../lib/geo.js'
import { projektAusLage } from '../lib/projektAusLage.js'
import { kartenStatusSetzen } from '../lib/kartenStatus.js'
import { darfGeometrieAendern, FRIST_STUNDEN } from '../lib/geometrieRecht.js'
import { SENSOR_TYPE_LABELS, SENSOR_TYPE_ICONS } from '../data/sensorTypes.js'
import { useSensorSeries } from '../lib/sensorHistory.js'
import SensorTile, { SensorSparkRow, sensorColor } from '../components/SensorTile.jsx'
import { Layers, Satellite, Map as MapIcon, Pencil, Save, X, ExternalLink, ChevronRight, ChevronDown, FolderOpen, Folder, Eye, EyeOff, Search, MapPin, Plus, Trash2, Upload, Image, SlidersHorizontal, Ruler, Square, Move, LocateFixed, ArrowUpDown, TreeDeciduous, Sprout, Spline, Radio, Sun, MoreHorizontal } from 'lucide-react'

/* ─── GEO HELPERS ───────────────────────────────────────────────────────── */
function geodesicArea(latLngs) {
  const R = 6371000
  const pts = Array.isArray(latLngs[0]) ? latLngs.flat(Infinity) : latLngs
  const n = pts.length
  if (n < 3) return 0
  let area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const lat1 = (pts[i].lat ?? pts[i][0]) * Math.PI / 180
    const lat2 = (pts[j].lat ?? pts[j][0]) * Math.PI / 180
    const dLng = ((pts[j].lng ?? pts[j][1]) - (pts[i].lng ?? pts[i][1])) * Math.PI / 180
    area += dLng * (2 + Math.sin(lat1) + Math.sin(lat2))
  }
  return Math.abs(area * R * R / 2)
}

function perimeterMeters(latLngs) {
  const pts = Array.isArray(latLngs[0]) ? latLngs.flat(Infinity) : latLngs
  let d = 0
  for (let i = 0; i < pts.length; i++) {
    const a = L.latLng(pts[i].lat ?? pts[i][0], pts[i].lng ?? pts[i][1])
    const b = L.latLng(pts[(i + 1) % pts.length].lat ?? pts[(i + 1) % pts.length][0], pts[(i + 1) % pts.length].lng ?? pts[(i + 1) % pts.length][1])
    d += a.distanceTo(b)
  }
  return d
}

// Offene Streckenlänge (ohne Ringschluss) — für Linien & Mess-Modus
function openPathMeters(latLngs) {
  const pts = Array.isArray(latLngs[0]) ? latLngs.flat(Infinity) : latLngs
  let d = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const a = L.latLng(pts[i].lat ?? pts[i][0], pts[i].lng ?? pts[i][1])
    const b = L.latLng(pts[i + 1].lat ?? pts[i + 1][0], pts[i + 1].lng ?? pts[i + 1][1])
    d += a.distanceTo(b)
  }
  return d
}

function geomLineLength(geometry) {
  const pts = (geometry?.coordinates || []).map(([lng, lat]) => L.latLng(lat, lng))
  let d = 0
  for (let i = 0; i < pts.length - 1; i++) d += pts[i].distanceTo(pts[i + 1])
  return d
}

function fmtArea(m2) { return m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} ha` : `${Math.round(m2)} m²` }
function fmtLen(m) { return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m` }

// Nächste freie Baumnummer im Projekt: höchste Nummer + 1, Präfix/Null-Padding bleibt
function nextTreeNumber(features, projectId) {
  let best = null
  features.forEach(f => {
    if (f.project_id !== projectId || f.feature_type !== 'tree') return
    // Ältere Bäume tragen die Nummer nur in der Bezeichnung — sonst schlüge
    // die Serie eine Nummer vor, die es schon gibt.
    const m = String(f.properties?.baumnummer || f.label || '').match(/^(.*?)(\d+)\s*$/)
    if (!m) return
    const num = parseInt(m[2], 10)
    if (!best || num >= best.num) best = { prefix: m[1], num, width: m[2].length }
  })
  if (!best) return 'B-0001'
  return best.prefix + String(best.num + 1).padStart(best.width, '0')
}

const PROJECT_COLORS = [
  '#67A469', '#80B164', '#5EAAA6', '#EBA22C', '#9E6ED2', '#D16795', '#67A469', '#6D95D9',
]

// Icons der Objektarten für Menüs und Leisten (statt Emojis)
const MODE_ICONS = { tree: TreeDeciduous, area: Square, bed: Sprout, point: MapPin, line: Spline, sensor: Radio }

function ModeIcon({ id, size = 12, color }) {
  const Ic = MODE_ICONS[id]
  return Ic ? <Ic size={size} color={color} style={{ verticalAlign: '-2px', flexShrink: 0 }} /> : <span>●</span>
}

const FEATURE_MODES = [
  { id: 'tree',  label: 'Baum',          color: '#80B164', desc: 'Einzelbaum mit Kataster- und Kontrolldaten' },
  { id: 'area',  label: 'Projektfläche', color: '#6D95D9', desc: 'Gesamte Projektfläche' },
  { id: 'bed',   label: 'Beet / Fläche', color: '#C8D94A', desc: 'Beet, Stauden, Gehölze' },
  { id: 'point', label: 'Punkt',         color: '#EBA22C', desc: 'Freier Standortpunkt' },
  { id: 'line',  label: 'Linie',         color: '#9E6ED2', desc: 'Weg, Grenze, Achse' },
]

// Die Vitalitätsstufen kommen aus dem Standards-Register, nicht aus dieser
// Datei. Bis 2026-08-09 stand hier eine fünfstufige Skala unter der
// Beschriftung „Roloff" — Roloff kennt vier reguläre Stufen plus zwei
// Sonderausprägungen. Siehe src/biome/baumStandards.js.
const VITALITAET_OPTIONS = ROLOFF_VS.stufen.map(s => ({
  value: s.stufe,
  label: `${s.kurz} — ${s.bezeichnung}`,
}))

// Der Schutzstatus wird nicht mehr von Hand gesetzt, sondern aus dem
// gemessenen Stammumfang abgeleitet — und ausdrücklich als Berechnung
// gekennzeichnet. Eine handgesetzte Auswahl konnte der Messung widersprechen,
// ohne dass jemand es merkt.
function SchutzstatusHinweis({ stammumfangCm, mehrstaemmig, staerksterStammCm }) {
  const box = {
    fontSize: 12, lineHeight: 1.45, padding: '8px 10px', borderRadius: 7,
    border: `1px solid ${BORDER}`, background: 'color-mix(in srgb, var(--luma-fg) 3%, transparent)',
  }
  const ergebnis = schutzschwelleErreicht({ stammumfangCm, mehrstaemmig, staerksterStammCm })

  if (!ergebnis) {
    return (
      <div style={{ ...box, color: MUTED }}>
        Ohne Stammumfang keine Aussage. Der Schutz nach § 2 BaumSchVO knüpft an
        den Umfang in 1,30 m Höhe an.
      </div>
    )
  }

  // Fehlt eine Angabe, von der die Schwelle abhängt, wird nichts gerechnet.
  // Stattdessen steht da, was fehlt — eine Zahl wäre hier geraten.
  if (ergebnis.status === 'unbestimmbar') {
    return (
      <div style={{ ...box, color: FG }}>
        <div style={{ fontWeight: 600, marginBottom: 3 }}>Schwelle nicht bestimmbar</div>
        <div style={{ color: MUTED }}>{ergebnis.grund}</div>
      </div>
    )
  }

  const erreicht = ergebnis.status === 'erreicht'
  return (
    <div style={{ ...box, color: FG }}>
      <div style={{ fontWeight: 600, marginBottom: 3 }}>
        Umfangsschwelle {erreicht ? 'erreicht' : 'nicht erreicht'}
        <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginLeft: 7, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          berechnet
        </span>
      </div>
      <div style={{ color: MUTED }}>
        {ergebnis.verglichenCm} cm gegen Schwelle {ergebnis.schwelleCm} cm
        {mehrstaemmig ? ' (stärkster Stamm bei Mehrstämmigkeit)' : ' (einstämmig)'}.
        Ob der Baum tatsächlich geschützt ist, hängt zusätzlich von der Baumart
        und den Ausnahmen in § 2 Abs. 3 ab. Das ist keine Rechtsauskunft.{' '}
        <a href={ergebnis.quelle.url} target="_blank" rel="noreferrer" style={{ color: A }}>
          {ergebnis.quelle.kurzname}
        </a>
      </div>
    </div>
  )
}

/**
 * `mehrstaemmig` aus einem Formular- oder Property-Wert.
 *
 * Bis 2026-08-10 stand an beiden Aufrufstellen `!!p.mehrstaemmig`. Damit wurde
 * „nie erhoben" zu „einstämmig" und gegen 80 cm gerechnet. Ein leerer Wert
 * bleibt jetzt leer.
 */
function dreiwertig(v) {
  if (v === true || v === 'mehrstaemmig') return true
  if (v === false || v === 'einstaemmig') return false
  return null
}

/**
 * Der Wert für die Auswahlliste. Altbestand aus der Ankreuzbox-Zeit steht als
 * `true`/`false` in `properties`; ohne diese Umsetzung zeigte die Liste für
 * einen als mehrstämmig erfassten Baum „nicht erhoben" an — und beim nächsten
 * Speichern wäre die Angabe weg gewesen.
 */
function stammformWert(v) {
  const d = dreiwertig(v)
  return d === true ? 'mehrstaemmig' : d === false ? 'einstaemmig' : ''
}

// Ring um das gewählte Objekt: so sieht man auf der Karte, wozu das Detail gehört
const AUSWAHL_RING = '0 0 0 3px #F6CB2F, 0 2px 10px rgba(0,0,0,0.6)'
const SVG_BAUM = '<svg viewBox="0 0 24 24" width="62%" height="62%" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 19a4 4 0 0 1-2.24-7.32A3.5 3.5 0 0 1 9 6.03V6a3 3 0 1 1 6 0v.04a3.5 3.5 0 0 1 3.24 5.65A4 4 0 0 1 16 19Z"/><path d="M12 19v3"/></svg>'
const SVG_SENSOR = '<svg viewBox="0 0 24 24" width="66%" height="66%" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>'

function makePin(color, size = 14, gewaehlt = false) {
  if (gewaehlt) size += 6
  return L.divIcon({
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid rgba(255,255,255,0.9);box-shadow:${gewaehlt ? AUSWAHL_RING : '0 2px 8px rgba(0,0,0,0.5)'}"></div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
  })
}

function makeTreeIcon(color, size = 20, gewaehlt = false) {
  if (gewaehlt) size += 6
  return L.divIcon({
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid rgba(255,255,255,0.95);box-shadow:${gewaehlt ? AUSWAHL_RING : '0 2px 10px rgba(0,0,0,0.6)'};display:flex;align-items:center;justify-content:center;box-sizing:border-box">${SVG_BAUM}</div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
  })
}

// Pin für Adress-Suchtreffer (auffällig, kein Feature)
function makeSearchPinIcon() {
  return L.divIcon({
    html: `<svg viewBox="0 0 24 24" width="30" height="30" style="filter:drop-shadow(0 3px 5px rgba(0,0,0,0.55))"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0Z" fill="#1F3D2E" stroke="#F2EDE1" stroke-width="1.6"/><circle cx="12" cy="10" r="3" fill="#F2EDE1"/></svg>`,
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 28],
    popupAnchor: [0, -26],
  })
}

function makeUserIcon() {
  return L.divIcon({
    html: `<div style="width:16px;height:16px;border-radius:50%;background:#537FD2;border:3px solid #fff;box-shadow:0 0 0 2px rgba(59,130,246,0.35),0 2px 8px rgba(0,0,0,0.5)"></div>`,
    className: '',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })
}

// 3D-Schatten-Ansicht: deck.gl steckt in einem eigenen Chunk (lazy)
const Sun3DView = lazy(() => import('../components/Sun3DView.jsx'))
// Klima-Steckbrief (Druckansicht) — erst bei Bedarf laden
const ClimateReport = lazy(() => import('../components/ClimateReport.jsx'))

// Merkt sich Kartenmitte/Zoom (für die 3D-Ansicht), ohne Re-Render auszulösen
// Drohnenbild über signierten Link (privater Bucket, src/lib/speicherUrl.js).
function DrohnenBildEbene({ url, ecken, opacity, aufElement }) {
  const u = useSpeicherUrl(url)
  if (!u || !ecken) return null
  return <EckenBildEbene url={u} ecken={ecken} opacity={opacity} aufElement={aufElement} />
}

// Zeitvergleich (K14): Ebene A links, Ebene B rechts vom Schieber beschneiden.
// `elemente` liefert je Luftbild-Id das DOM-Element der Ebene (Rahmen-div bzw.
// Kachel-Container) — beide liegen in Layer-Koordinaten.
function VergleichsClip({ vergleich, elemente }) {
  const map = useMap()
  useEffect(() => {
    if (!vergleich) return
    let rahmen = 0, versuche = 0
    const holen = id => elemente.current.get(id)?.() || null
    function setzen() {
      const { links, rechts } = clipPolygone(map.containerPointToLayerPoint([0, 0]), map.getSize(), vergleich.anteil)
      const a = holen(vergleich.a), b = holen(vergleich.b)
      if (a) a.style.clipPath = links
      if (b) b.style.clipPath = rechts
      // Ebene gerade erst eingeblendet → im nächsten Bild noch einmal
      if ((!a || !b) && versuche++ < 120) rahmen = requestAnimationFrame(setzen)
    }
    setzen()
    map.on('move zoomend resize viewreset', setzen)
    return () => {
      cancelAnimationFrame(rahmen)
      map.off('move zoomend resize viewreset', setzen)
      for (const id of [vergleich.a, vergleich.b]) { const el = holen(id); if (el) el.style.clipPath = '' }
    }
  }, [map, vergleich, elemente])
  return null
}

const datumKurz = d => d ? new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

function ViewTracker({ viewRef }) {
  const map = useMapEvents({
    moveend: () => {
      const c = map.getCenter()
      viewRef.current = { lat: c.lat, lng: c.lng, zoom: map.getZoom() }
    },
  })
  return null
}

// Leaflet misst seinen Container nur beim Start. Wechselt die Größe (Feldmodus,
// Seitenleiste, Drehen des Telefons), fehlen sonst Kacheln und Klicks landen
// versetzt.
function GroesseNachfuehren() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [map])
  return null
}

// Meldet, was die Karte zeigt, an die BIOME-Statusleiste (src/lib/kartenStatus.js)
function StatusMelder({ grundkarte, overlays }) {
  const rahmen = useRef(0)
  const map = useMapEvents({
    mousemove: e => {
      cancelAnimationFrame(rahmen.current)
      rahmen.current = requestAnimationFrame(() => kartenStatusSetzen({ cursor: { lat: e.latlng.lat, lng: e.latlng.lng } }))
    },
    mouseout: () => { cancelAnimationFrame(rahmen.current); kartenStatusSetzen({ cursor: null }) },
    moveend: () => { const c = map.getCenter(); kartenStatusSetzen({ zoom: map.getZoom(), mitte: { lat: c.lat, lng: c.lng } }) },
  })
  useEffect(() => {
    const c = map.getCenter()
    kartenStatusSetzen({ grundkarte, overlays, zoom: map.getZoom(), mitte: { lat: c.lat, lng: c.lng } })
  }, [map, grundkarte, overlays])
  useEffect(() => () => { cancelAnimationFrame(rahmen.current); kartenStatusSetzen(null) }, [])
  return null
}

// Beim ersten Laden auf den Bestand zoomen statt stadtweit zu starten.
// Ausschnitt merken: Der Wechsel Karte ↔ Bestand und ein Seitenwechsel bauen
// die Karte neu auf. Ohne das startete sie jedes Mal stadtweit auf Berlin.
const AUSSCHNITT_KEY = 'luma.karte.ausschnitt'
function gemerkterAusschnitt() {
  try {
    const a = JSON.parse(sessionStorage.getItem(AUSSCHNITT_KEY) || 'null')
    if (a && Number.isFinite(a.lat) && Number.isFinite(a.lng) && Number.isFinite(a.zoom)) return a
  } catch { /* kein Speicher: Karte startet wie bisher */ }
  return null
}
function AusschnittMerken() {
  useMapEvents({
    moveend: e => {
      const m = e.target, c = m.getCenter()
      try { sessionStorage.setItem(AUSSCHNITT_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: m.getZoom() })) } catch { /* ohne Speicher kein Merken */ }
    },
  })
  return null
}

function AufBestand({ punkte }) {
  const map = useMap()
  const erledigt = useRef(!!gemerkterAusschnitt())
  useEffect(() => {
    if (erledigt.current || !punkte?.length) return
    erledigt.current = true
    map.fitBounds(punkte.map(p => [p.lat, p.lng]), { padding: [60, 60], maxZoom: 19 })
  }, [punkte, map])
  return null
}

function FlyTo({ center }) {
  const map = useMap()
  useEffect(() => {
    if (center) map.flyTo(center, 17, { duration: 1.2 })
  }, [center, map])
  return null
}

/* ─── DRAW CONTROL ──────────────────────────────────────────────────────── */
function DrawControl({ mode, onFeatureDrawn, onCancel, onLiveMeasure, unten = 24 }) {
  const map = useMap()
  const workingRef = useRef(null)
  // Die Leiste liegt im Kartenbehälter. Ohne diese Sperre läuft jeder Klick auf
  // „Fertig“ oder „Abbrechen“ zur Karte durch und setzt dort einen Punkt.
  const leisteRef = useCallback(el => {
    if (!el) return
    L.DomEvent.disableClickPropagation(el)
    L.DomEvent.disableScrollPropagation(el)
  }, [])

  useEffect(() => {
    if (!map || !mode) return

    // Geomans eigene Hinweise am Mauszeiger bleiben aus: Oben auf der Karte
    // steht schon ein Satz, zwei gleichzeitig verdecken sich am Handy.
    try { map.pm.setLang('de') } catch { /* ältere Geoman-Version */ }

    const isPoint = mode === 'tree' || mode === 'point' || mode === 'sensor'
    const isLine = mode === 'line' || mode === 'measure'   // 'measure_area' → Polygon
    const isRect = mode === 'rahmen'    // Luftbild-Rahmen aufziehen
    const shapeName = isPoint ? 'Marker' : isLine ? 'Line' : isRect ? 'Rectangle' : 'Polygon'

    if (isRect) {
      map.pm.enableDraw('Rectangle', { snappable: false, tooltips: false })
    } else if (isPoint) {
      map.pm.enableDraw('Marker', { snappable: false, tooltips: false })
    } else if (isLine) {
      map.pm.enableDraw('Line', { snappable: true, tooltips: false })
    } else {
      map.pm.enableDraw('Polygon', { snappable: true, tooltips: false })
    }

    function computeLive() {
      const wl = workingRef.current
      if (!wl?.getLatLngs) return
      try {
        const flat = (Array.isArray(wl.getLatLngs()?.[0]) ? wl.getLatLngs().flat(Infinity) : wl.getLatLngs()) || []
        if (flat.length < 2) { onLiveMeasure?.(null); return }
        onLiveMeasure?.({
          length: openPathMeters(flat),
          area: !isLine && flat.length >= 3 ? geodesicArea(flat) : 0,
        })
      } catch { /* Zwischenstand nicht messbar */ }
    }

    function onDrawStart(e) {
      workingRef.current = e.workingLayer
      e.workingLayer?.on?.('pm:vertexadded', computeLive)
    }

    function onDrawEnd(e) {
      const geojson = e.layer.toGeoJSON()
      map.removeLayer(e.layer)
      map.pm.disableDraw()
      onLiveMeasure?.(null)
      onFeatureDrawn(geojson.geometry)
    }

    // Esc = abbrechen, Backspace = letzten Eckpunkt entfernen
    function onKey(ev) {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (ev.key === 'Escape') {
        ev.preventDefault()
        onCancel()
      } else if (ev.key === 'Backspace' && !isPoint) {
        ev.preventDefault()
        try { map.pm.Draw[shapeName]._removeLastVertex(); computeLive() } catch { /* noch kein Punkt gesetzt */ }
      }
    }

    map.on('pm:drawstart', onDrawStart)
    map.on('pm:create', onDrawEnd)
    document.addEventListener('keydown', onKey)
    return () => {
      map.off('pm:drawstart', onDrawStart)
      map.off('pm:create', onDrawEnd)
      document.removeEventListener('keydown', onKey)
      map.pm.disableDraw()
      onLiveMeasure?.(null)
      workingRef.current = null
    }
  }, [map, mode])

  return (
    <div ref={leisteRef} data-test="zeichen-leiste" style={{ position: 'absolute', bottom: unten, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, display: 'flex', gap: 8, whiteSpace: 'nowrap' }}>
      {!(mode === 'tree' || mode === 'point' || mode === 'sensor') && mode !== 'rahmen' && (<>
        <button onClick={() => { try { map.pm.Draw[mode === 'line' || mode === 'measure' ? 'Line' : 'Polygon']._removeLastVertex() } catch { /* noch kein Punkt */ } }}
          style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '8px 14px', borderRadius: 14, background: SURFACE, border: `1px solid ${BORDER}`, color: FG, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
          Punkt zurück
        </button>
        <button onClick={() => { try { map.pm.Draw[mode === 'line' || mode === 'measure' ? 'Line' : 'Polygon']._finishShape() } catch { /* zu wenige Punkte */ } }}
          style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '8px 16px', borderRadius: 14, background: A, border: `1px solid ${A}`, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: "'Geist', sans-serif" }}>
          Fertig
        </button>
      </>)}
      <button onClick={onCancel}
        style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '8px 14px', borderRadius: 14, background: SURFACE, border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
        <X size={14} /> Abbrechen
      </button>
    </div>
  )
}

/* ─── GPS / STANDORT ────────────────────────────────────────────────────── */
function UserLocation({ userPos }) {
  if (!userPos) return null
  return (
    <>
      {userPos.accuracy > 0 && (
        <Circle center={[userPos.lat, userPos.lng]} radius={userPos.accuracy}
          pathOptions={{ color: '#537FD2', weight: 1, opacity: 0.5, fillColor: '#537FD2', fillOpacity: 0.08 }} />
      )}
      <Marker position={[userPos.lat, userPos.lng]} icon={makeUserIcon()} zIndexOffset={1000} />
    </>
  )
}

/* ─── FEATURE FORM MODAL ────────────────────────────────────────────────── */
function FeatureForm({ mode, project, color, existingFeature, draft, onSave, onCancel, areaM2, onDelete }) {
  const isTree = mode === 'tree'
  const modeInfo = FEATURE_MODES.find(m => m.id === mode) || {}

  const [form, setForm] = useState(existingFeature?.properties || draft?.properties || {})
  const [label, setLabel] = useState(existingFeature?.label || draft?.label || '')

  function set(key, val) { setForm(prev => ({ ...prev, [key]: val })) }

  // Arten-Autocomplete: deutscher/lateinischer Name vervollständigen sich gegenseitig
  function applySpecies(value, field) {
    set(field, value)
    const m = matchSpecies(value)
    if (m) {
      setForm(prev => ({ ...prev, baumart_deutsch: m.name, baumart_latein: m.latin }))
      rememberSpecies(m.name, m.latin)
    }
  }

  function handleSave() {
    const props = isTree ? form : { ...form }
    onSave({
      label: label || (isTree ? form.baumart_deutsch || form.baumart_latein : '') || modeInfo.label,
      properties: props,
    })
  }

  const inputStyle = {
    width: '100%', padding: '6px 10px', borderRadius: 6, border: `1px solid ${BORDER}`,
    background: 'rgba(255,255,255,0.04)', color: FG, fontSize: 12,
    fontFamily: "'Geist', sans-serif", outline: 'none', boxSizing: 'border-box',
  }
  const labelStyle = { fontSize: 10, color: MUTED, fontFamily: "'Geist Mono', monospace", textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3, display: 'block' }

  return (
    // Blatt am unteren Rand, ohne Schleier: die Karte mit dem Objekt bleibt darüber sichtbar.
    <div data-test="objekt-blatt" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 2000, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto', background: SURFACE, border: `1px solid ${BORDER}`, borderBottom: 'none', borderRadius: '14px 14px 0 0', padding: '16px 18px', paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', width: 460, maxWidth: '100vw', maxHeight: isTree ? '70vh' : '52vh', overflowY: 'auto', boxShadow: '0 -6px 30px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: `color-mix(in srgb, ${modeInfo.color || A} 13%, transparent)`, border: `1px solid color-mix(in srgb, ${modeInfo.color || A} 25%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
            <ModeIcon id={modeInfo.id} size={16} color={modeInfo.color} />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: FG }}>{existingFeature ? 'Bearbeiten' : modeInfo.label + ' erfassen'}</div>
            <div style={{ fontSize: 11, color: MUTED }}>{project?.name}</div>
          </div>
          {areaM2 > 0 && (
            <div data-test="blatt-flaeche" style={{ marginLeft: 'auto', fontFamily: "'Geist Mono', monospace", fontSize: 15, fontWeight: 700, color: FG, whiteSpace: 'nowrap' }}>{fmtArea(areaM2)}</div>
          )}
          <button onClick={onCancel} aria-label="Schließen" style={{ marginLeft: areaM2 > 0 ? 8 : 'auto', width: 28, height: 28, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={14} />
          </button>
        </div>

        {/* Name/Label */}
        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>Bezeichnung</label>
          <input style={inputStyle} value={label} onChange={e => setLabel(e.target.value)}
            placeholder={isTree ? 'z.B. Eiche #47 oder leer lassen' : modeInfo.label} />
        </div>

        {isTree ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Baumnummer / ID *</label>
              <input style={inputStyle} value={form.baumnummer || ''} onChange={e => set('baumnummer', e.target.value)} placeholder="z.B. B-0047" />
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Baummarke (Schild am Baum)</label>
              <input style={inputStyle} value={form.baummarke || ''} onChange={e => set('baummarke', e.target.value)} placeholder="Physische Tag-Nummer" />
            </div>
            <div>
              <label style={labelStyle}>Baumart (deutsch)</label>
              <input style={inputStyle} value={form.baumart_deutsch || ''} onChange={e => applySpecies(e.target.value, 'baumart_deutsch')} placeholder="Stieleiche" list="luma-species-de" autoComplete="off" />
              <datalist id="luma-species-de">
                {TREE_SPECIES.map(s => <option key={s.latin} value={s.name}>{s.latin}</option>)}
              </datalist>
            </div>
            <div>
              <label style={labelStyle}>Baumart (latein)</label>
              <input style={inputStyle} value={form.baumart_latein || ''} onChange={e => applySpecies(e.target.value, 'baumart_latein')} placeholder="Quercus robur" list="luma-species-la" autoComplete="off" />
              <datalist id="luma-species-la">
                {TREE_SPECIES.map(s => <option key={s.latin} value={s.latin}>{s.name}</option>)}
              </datalist>
            </div>
            <div>
              <label style={labelStyle}>Stammumfang (cm, in 1,30 m Höhe)</label>
              <input style={inputStyle} type="number" value={form.stammumfang_cm || ''}
                onChange={e => {
                  set('stammumfang_cm', e.target.value)
                  // Die Messhöhe wandert mit in den Datensatz. Steht sie nur im
                  // Formularlabel, weiß später niemand, ob 1,30 m gemeint war —
                  // genau daran krankt der Altbestand.
                  set('umfang_messhoehe_cm', e.target.value ? STAMMUMFANG.messhoeheCm : undefined)
                }}
                placeholder="z.B. 85" />
              <label style={{ ...labelStyle, textTransform: 'none', letterSpacing: 0, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={!!form.umfang_unter_kronenansatz}
                  onChange={e => set('umfang_unter_kronenansatz', e.target.checked)} />
                unter dem Kronenansatz gemessen
              </label>
            </div>
            <div>
              <label style={labelStyle}>BHD (cm)</label>
              <input style={inputStyle} type="number" value={form.bhd_cm || ''} onChange={e => set('bhd_cm', e.target.value)} placeholder="z.B. 27" />
              <input style={{ ...inputStyle, marginTop: 4 }} type="number" value={form.bhd_messhoehe_m || ''}
                onChange={e => set('bhd_messhoehe_m', e.target.value)} placeholder="Messhöhe in m, z.B. 1,3" />
            </div>
            <div>
              <label style={labelStyle}>Baumhöhe (m)</label>
              <input style={inputStyle} type="number" value={form.baumhoehe_m || ''} onChange={e => set('baumhoehe_m', e.target.value)} placeholder="z.B. 12" />
            </div>
            <div>
              <label style={labelStyle}>Kronendurchmesser (m)</label>
              <input style={inputStyle} type="number" value={form.kronendurchmesser_m || ''} onChange={e => set('kronendurchmesser_m', e.target.value)} placeholder="z.B. 8" />
            </div>
            <div>
              <label style={labelStyle}>Kronenansatz (m)</label>
              <input style={inputStyle} type="number" value={form.kronenansatz_m || ''} onChange={e => set('kronenansatz_m', e.target.value)} placeholder="z.B. 3.5" />
            </div>
            <div>
              <label style={labelStyle}>Pflanzjahr</label>
              <input style={inputStyle} type="number" value={form.pflanzjahr || ''} onChange={e => set('pflanzjahr', e.target.value)} placeholder="z.B. 1985" />
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Vitalitätsstufe nach Roloff</label>
              <select style={{ ...inputStyle }} value={form.vitalitaet || ''} onChange={e => set('vitalitaet', e.target.value)}>
                <option value="">— wählen —</option>
                {VITALITAET_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <div style={{ fontSize: 11, color: MUTED, marginTop: 4, lineHeight: 1.4 }}>
                {ROLOFF_VS.abgrenzung}{' '}
                <a href={ROLOFF_VS.quelle.url} target="_blank" rel="noreferrer" style={{ color: A }}>
                  Quelle: {ROLOFF_VS.quelle.kurzname}
                </a>
              </div>
            </div>
            {/* Keine Auswahlliste „Verkehrssicherheit" und keine EPS-Befallsstärke:
                für beide Einteilungen gibt es kein Dokument, gegen das sie sich
                verteidigen ließen. Der Befund der Kontrolle steht im Freitext,
                die Maßnahmenempfehlung ist eine Empfehlung der kontrollierenden
                Person. Siehe src/biome/baumStandards.js und BLOCKED.md. */}
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Befund / Beobachtung</label>
              <input style={inputStyle} value={form.schaedlinge || ''} onChange={e => set('schaedlinge', e.target.value)}
                placeholder="Freitext, z.B. Schleimfluss am Stammfuß, Gespinstnester im Kronenansatz" />
              <div style={{ fontSize: 11, color: MUTED, marginTop: 4, lineHeight: 1.4 }}>{KONTROLLE_HINWEIS}</div>
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Schutzstatus nach Baumschutzverordnung</label>
              <SchutzstatusHinweis
                stammumfangCm={Number(form.stammumfang_cm) || null}
                mehrstaemmig={dreiwertig(form.mehrstaemmig)}
                staerksterStammCm={Number(form.staerkster_stamm_cm) || null}
              />
              {/* Eine Ankreuzbox kennt nur ja und nein. „Nicht angekreuzt" hieß
                  hier bis 2026-08-10 zugleich „einstämmig" und „niemand hat
                  nachgesehen" — und die Schwelle sprang stillschweigend auf
                  80 cm. Drei Werte, weil es drei Sachverhalte sind. */}
              <label style={{ ...labelStyle, marginTop: 8, display: 'block' }}>Stammform</label>
              <select style={inputStyle} value={stammformWert(form.mehrstaemmig)}
                onChange={e => set('mehrstaemmig', e.target.value)}>
                <option value="">nicht erhoben</option>
                <option value="einstaemmig">einstämmig</option>
                <option value="mehrstaemmig">mehrstämmig</option>
              </select>
              {dreiwertig(form.mehrstaemmig) === true && (
                <div style={{ marginTop: 6 }}>
                  <label style={labelStyle}>Umfang des stärksten Stamms (cm, in 1,30 m Höhe)</label>
                  <input style={inputStyle} type="number" inputMode="numeric"
                    value={form.staerkster_stamm_cm || ''}
                    onChange={e => set('staerkster_stamm_cm', e.target.value)}
                    placeholder="z.B. 54" />
                  <div style={{ fontSize: 11, color: MUTED, marginTop: 4, lineHeight: 1.4 }}>
                    Die Verordnung stellt auf den stärksten Einzelstamm ab, nicht
                    auf eine Summe: geschützt, „wenn mindestens einer der Stämme
                    einen Mindestumfang von 50 cm aufweist".
                  </div>
                </div>
              )}
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Standorttyp</label>
              <select style={{ ...inputStyle }} value={form.standorttyp || ''} onChange={e => set('standorttyp', e.target.value)}>
                <option value="">—</option>
                <option value="park">Park / Grünanlage</option>
                <option value="strasse">Straßenbaum</option>
                <option value="hof">Innenhof / Privatgarten</option>
                <option value="wald">Waldrand / Gehölz</option>
                <option value="dach">Dachbegrünung</option>
              </select>
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Letzte Kontrolle</label>
              <DateInput style={inputStyle} value={form.letzte_kontrolle || ''} onChange={v => set('letzte_kontrolle', v)} />
            </div>
            <div style={{ gridColumn: '1/-1' }}>
              <label style={labelStyle}>Notizen / Maßnahmen</label>
              <textarea style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} value={form.notizen || ''} onChange={e => set('notizen', e.target.value)} placeholder="Freitext" />
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={labelStyle}>Notizen</label>
              <textarea style={{ ...inputStyle, minHeight: 70, resize: 'vertical' }} value={form.notizen || ''} onChange={e => set('notizen', e.target.value)} placeholder="Beschreibung, Pflegemaßnahmen, etc." />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={handleSave}
            className="lu-btn-primary" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 8, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: "'Geist', sans-serif" }}>
            <Save size={13} /> Speichern
          </button>
          {(mode === 'bed' || mode === 'area') && areaM2 > 0 && (
            <button onClick={() => { onSave({ label: label || modeInfo.label, properties: form }, true) }}
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '9px 12px', borderRadius: 8, background: '#80B16420', border: '1px solid #80B16440', color: '#80B164', cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
              <Sprout size={12} style={{ verticalAlign: '-2px' }} /> Florales™ →
            </button>
          )}
          <button onClick={onCancel}
            style={{ padding: '9px 14px', borderRadius: 8, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
            Abbrechen
          </button>
          {existingFeature && onDelete && (
            <button onClick={onDelete} title="Objekt löschen" className="lu-btn-danger"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '9px 12px', borderRadius: 8, background: 'transparent', border: '1px solid color-mix(in srgb, var(--luma-danger) 40%, transparent)', color: 'var(--luma-danger)', cursor: 'pointer' }}>
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* ─── DRONE IMAGE UPLOAD ────────────────────────────────────────────────── */
async function extractGeoTiffBounds(file) {
  try {
    // Nur die Lage (Orthomosaik-Dialog). Liest bei großen Dateien nur den
    // Kopf; erkennt neben Grad auch UTM 32/33, Soldner Berlin, Web Mercator.
    const [{ fromArrayBuffer }, { epsgAusGeoKeys, nachWgs84 }] = await Promise.all([import('geotiff'), import('../lib/geotiffImport.js')])
    const image = await (await fromArrayBuffer(await file.arrayBuffer())).getImage()
    return nachWgs84(image.getBoundingBox(), epsgAusGeoKeys(image.getGeoKeys?.()) || 4326)
  } catch {
    return null
  }
}

async function uploadDroneImage(projectId, file) {
  let ext = file.name.split('.').pop().toLowerCase()
  const mimeMap = { tif: 'image/tiff', tiff: 'image/tiff', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
  let contentType = file.type || mimeMap[ext] || 'application/octet-stream'
  let payload = file
  // Normale Bilder auf 4096 px begrenzen — Handykameras/Drohnen liefern sonst
  // 20-MB-Dateien, die jedes Öffnen der Karte über Mobilfunk lahmlegen.
  if (!/tif/.test(ext) && file.type.startsWith('image/')) {
    try {
      payload = await compressImage(file, 4096, 0.85)
      contentType = 'image/jpeg'
      ext = 'jpg'
    } catch { /* Original hochladen */ }
  }
  const path = `${projectId}/${genId()}.${ext}`
  const { error } = await sb.storage.from('drone-images').upload(path, payload, { contentType, upsert: false })
  if (error) throw error
  const { data } = sb.storage.from('drone-images').getPublicUrl(path)
  return data.publicUrl
}

function DroneImageModal({ project, color, onSave, onCancel, versteckt = false, rahmen = null, onRahmenAufziehen }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [bounds, setBounds] = useState({ south: '', west: '', north: '', east: '' })
  const [autoDetected, setAutoDetected] = useState(false)
  const [label, setLabel] = useState('')
  const [opacity, setOpacity] = useState(0.8)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [tiffPng, setTiffPng] = useState(null)   // GeoTIFF als PNG für die Anzeige
  // Echte Bildecken aus dem GeoTIFF (ol, or, ur, ul) — gelten nur, solange
  // niemand die Koordinaten von Hand oder per Rahmen ändert.
  const [ecken, setEcken] = useState(null)
  const [rahmenGesetzt, setRahmenGesetzt] = useState(false)
  // Auf der Karte aufgezogener Rahmen → Koordinaten übernehmen (beim Rendern,
  // sobald ein neuer Rahmen ankommt — kein Effect nötig).
  const [rahmenUebernommen, setRahmenUebernommen] = useState(null)
  if (rahmen && rahmen !== rahmenUebernommen) {
    setRahmenUebernommen(rahmen)
    setBounds({ south: rahmen.south.toFixed(7), west: rahmen.west.toFixed(7), north: rahmen.north.toFixed(7), east: rahmen.east.toFixed(7) })
    setAutoDetected(false)
    setRahmenGesetzt(true)
    setEcken(null)
  }
  const dropRef = useRef(null)

  async function handleFile(f) {
    if (!f) return
    setFile(f)
    setError(null)
    setLabel(f.name.replace(/\.[^.]+$/, ''))

    // Preview
    if (f.type !== 'image/tiff' && f.type !== 'image/geo+tiff') {
      setPreview(URL.createObjectURL(f))
    } else {
      setPreview(null)
    }

    // GeoTIFF: Lage aus der Georeferenz (auch UTM), Bild für die Anzeige als
    // PNG — Browser zeigen TIFF nicht als Kartenbild an.
    setTiffPng(null)
    setEcken(null)
    if (f.name.match(/\.(tif|tiff)$/i)) {
      if (f.size > 250 * 1024 * 1024) {
        setError('Dieses GeoTIFF ist sehr groß (über 250 MB). Große Orthomosaike bitte als Kachel-Ebene über „Orthomosaik“ einbinden.')
        return
      }
      try {
        const { leseGeoTiff, rasterAlsPng } = await import('../lib/geotiffImport.js')
        const erg = await leseGeoTiff(await f.arrayBuffer())
        if (erg.fehler) {
          setError(`${erg.fehler} Die Ecken können unten von Hand eingetragen werden.`)
        } else {
          const d = erg.bounds
          setBounds({ south: d.south.toFixed(7), west: d.west.toFixed(7), north: d.north.toFixed(7), east: d.east.toFixed(7) })
          setAutoDetected(true)
          setEcken(erg.ecken)
          const png = await rasterAlsPng(erg)
          setTiffPng(png)
          setPreview(URL.createObjectURL(png))
        }
      } catch (e) {
        setError(`GeoTIFF konnte nicht gelesen werden (${e.message || e}).`)
      }
    }
  }

  async function handleSave() {
    if (!file) return setError('Bitte Bild auswählen')
    const { south, west, north, east } = bounds
    if (!south || !west || !north || !east) return setError('Koordinaten unvollständig')
    setUploading(true)
    setError(null)
    try {
      const url = await uploadDroneImage(project.id, tiffPng
        ? new File([tiffPng], file.name.replace(/\.tiff?$/i, '.png'), { type: 'image/png' })
        : file)
      // Mit GeoTIFF-Ecken: Ring = ol, or, ur, ul (eckgenau, K12). Sonst der
      // achsparallele Kasten aus den eingetragenen Koordinaten.
      const geometry = ecken
        ? { type: 'Polygon', coordinates: [[...ecken, ecken[0]]] }
        : { type: 'Polygon', coordinates: [[[+west,+south],[+east,+south],[+east,+north],[+west,+north],[+west,+south]]] }
      onSave({
        feature_type: 'drone_image',
        geometry,
        label: label || file.name,
        properties: { image_url: url, opacity: +opacity, filename: file.name, ...(ecken && { eckgenau: true }) },
      })
    } catch (e) {
      setError(e.message || 'Upload fehlgeschlagen')
      setUploading(false)
    }
  }

  const inputStyle = { width: '100%', padding: '6px 10px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'rgba(255,255,255,0.04)', color: FG, fontSize: 12, fontFamily: "'Geist', sans-serif", outline: 'none', boxSizing: 'border-box' }
  const labelStyle = { fontSize: 10, color: MUTED, fontFamily: "'Geist Mono', monospace", textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3, display: 'block' }

  return (
    // Während der Rahmen aufgezogen wird, bleibt der Dialog geladen (Datei,
    // Bezeichnung bleiben erhalten), ist aber unsichtbar.
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, display: versteckt ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.65)' }}
      onClick={e => e.target === e.currentTarget && onCancel()}>
      <div data-test="drohnenbild-dialog" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, width: 420, maxWidth: '95vw', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: '#865ECF20', border: '1px solid #865ECF40', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#865ECF' }}><Image size={16} /></div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: FG }}>Drohnenbild hinzufügen</div>
            <div style={{ fontSize: 11, color: MUTED }}>{project?.name}</div>
          </div>
          <button onClick={onCancel} style={{ marginLeft: 'auto', width: 28, height: 28, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={14} /></button>
        </div>

        {/* Drop zone */}
        <div
          ref={dropRef}
          onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = '#865ECF' }}
          onDragLeave={e => { e.currentTarget.style.borderColor = BORDER }}
          onDrop={e => { e.preventDefault(); e.currentTarget.style.borderColor = BORDER; handleFile(e.dataTransfer.files[0]) }}
          onClick={() => document.getElementById('drone-file-input').click()}
          style={{ border: `2px dashed ${file ? '#865ECF' : BORDER}`, borderRadius: 8, padding: '20px', textAlign: 'center', cursor: 'pointer', marginBottom: 14, transition: 'border-color .15s', background: file ? '#865ECF08' : 'transparent' }}>
          <input id="drone-file-input" type="file" accept="image/*,.tif,.tiff" style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])} />
          {preview ? (
            <img src={preview} alt="" style={{ maxHeight: 100, maxWidth: '100%', borderRadius: 4, objectFit: 'contain' }} />
          ) : (
            <div style={{ color: MUTED, fontSize: 12 }}>
              <Upload size={20} style={{ marginBottom: 6, opacity: 0.5 }} />
              <div>{file ? file.name : 'GeoTIFF, JPEG oder PNG hierher ziehen'}</div>
              <div style={{ fontSize: 10, marginTop: 4, opacity: 0.6 }}>GeoTIFF: Koordinaten werden automatisch erkannt</div>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>Bezeichnung</label>
          <input style={inputStyle} value={label} onChange={e => setLabel(e.target.value)} placeholder="z.B. Orthomosaik Frühjahr 2026" />
        </div>

        {/* Bounding box */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <label style={{ ...labelStyle, marginBottom: 0 }}>Bounding Box (WGS84)</label>
            {autoDetected && <span style={{ fontSize: 9, background: '#80B16420', color: '#80B164', border: '1px solid #80B16440', borderRadius: 4, padding: '1px 6px', fontFamily: "'Geist Mono', monospace" }}>AUTO</span>}
            {rahmenGesetzt && !autoDetected && <span style={{ fontSize: 9, background: '#865ECF20', color: '#865ECF', border: '1px solid #865ECF40', borderRadius: 4, padding: '1px 6px', fontFamily: "'Geist Mono', monospace" }}>AUF KARTE GESETZT</span>}
          </div>
          {/* Ohne Georeferenz (JPG/PNG): Rahmen auf der Karte aufziehen statt
              vier Koordinaten abzutippen. */}
          {onRahmenAufziehen && (
            <button type="button" onClick={onRahmenAufziehen} data-test="rahmen-aufziehen"
              style={{ width: '100%', marginBottom: 8, padding: '8px 10px', borderRadius: 7, border: '1px solid #865ECF50', background: '#865ECF12', color: '#865ECF', cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif" }}>
              ▭ Rahmen auf der Karte aufziehen
            </button>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {[['north','Nord (max lat)'],['south','Süd (min lat)'],['west','West (min lng)'],['east','Ost (max lng)']].map(([k, ph]) => (
              <div key={k}>
                <div style={{ fontSize: 9, color: MUTED, fontFamily: "'Geist Mono', monospace", marginBottom: 2 }}>{k.toUpperCase()}</div>
                <input style={inputStyle} type="number" step="0.0000001" value={bounds[k]} onChange={e => { setEcken(null); setBounds(prev => ({ ...prev, [k]: e.target.value })) }} placeholder={ph} />
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: MUTED, marginTop: 5, fontStyle: 'italic' }}>
            GeoTIFF: Ecken werden aus der Datei gelesen. JPG/PNG: Rahmen aufziehen oder Koordinaten eintragen (z. B. aus DJI Pilot / DroneDeploy).
          </div>
        </div>

        {/* Opacity */}
        <div style={{ marginBottom: 16 }}>
          <label style={labelStyle}>Transparenz: {Math.round((1 - opacity) * 100)}%</label>
          <input type="range" min="0.1" max="1" step="0.05" value={opacity} onChange={e => setOpacity(e.target.value)}
            style={{ width: '100%', accentColor: '#865ECF' }} />
        </div>

        {error && <div style={{ fontSize: 12, color: '#E3777C', marginBottom: 10, padding: '6px 10px', background: '#E3777C10', borderRadius: 6 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={handleSave} disabled={uploading}
            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 8, background: uploading ? BORDER : '#865ECF', border: 'none', color: '#fff', cursor: uploading ? 'default' : 'pointer', fontSize: 13, fontWeight: 600, fontFamily: "'Geist', sans-serif" }}>
            {uploading ? '⏳ Wird hochgeladen...' : <><Upload size={13} /> Hochladen & speichern</>}
          </button>
          <button onClick={onCancel}
            style={{ padding: '9px 14px', borderRadius: 8, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── ORTHOMOSAIK (KACHELN) ─────────────────────────────────────────────────
   Registriert eine hochauflösende Kachel-Ebene (XYZ) pro Projekt.
   Die Kacheln selbst werden per scripts/upload-tiles.mjs nach Supabase Storage
   (Bucket drone-tiles) geladen; hier wird nur die URL + Bounds + Zoom gespeichert. */
function slugify(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
}

function OrthoTilesModal({ project, onSave, onCancel }) {
  const [label, setLabel] = useState('')
  const [slug, setSlug] = useState('')
  const [bounds, setBounds] = useState({ south: '', west: '', north: '', east: '' })
  const [autoDetected, setAutoDetected] = useState(false)
  const [minZoom, setMinZoom] = useState('14')
  const [maxZoom, setMaxZoom] = useState('22')
  const [opacity, setOpacity] = useState(0.9)
  const [tms, setTms] = useState(false)
  const [error, setError] = useState(null)

  const effSlug = slug ? slugify(slug) : slugify(label)
  const uploadPath = `drone-tiles/${project.id}/${effSlug || '<kürzel>'}/`
  const tilesUrl = `${SUPABASE_URL}/storage/v1/object/public/drone-tiles/${project.id}/${effSlug}/{z}/{x}/{y}.png`

  async function pickGeoTiff(f) {
    if (!f || !f.name.match(/\.(tif|tiff)$/i)) return
    const detected = await extractGeoTiffBounds(f)
    if (detected) {
      setBounds({ south: detected.south.toFixed(7), west: detected.west.toFixed(7), north: detected.north.toFixed(7), east: detected.east.toFixed(7) })
      setAutoDetected(true)
      if (!label) setLabel(f.name.replace(/\.[^.]+$/, ''))
    } else {
      setError('Konnte Koordinaten nicht lesen (evtl. UTM statt Lat/Lon) — bitte manuell eintragen.')
    }
  }

  function handleSave() {
    const { south, west, north, east } = bounds
    if (!effSlug) return setError('Bitte ein Kürzel (Ordnername) angeben')
    if (!south || !west || !north || !east) return setError('Koordinaten (Bounds) unvollständig')
    const bbox = {
      type: 'Polygon',
      coordinates: [[[+west, +south], [+east, +south], [+east, +north], [+west, +north], [+west, +south]]],
    }
    onSave({
      feature_type: 'ortho_tiles',
      geometry: bbox,
      label: label || effSlug,
      properties: { tiles_url: tilesUrl, slug: effSlug, minZoom: +minZoom, maxZoom: +maxZoom, opacity: +opacity, tms },
    })
  }

  const inputStyle = { width: '100%', padding: '6px 10px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'rgba(255,255,255,0.04)', color: FG, fontSize: 12, fontFamily: "'Geist', sans-serif", outline: 'none', boxSizing: 'border-box' }
  const labelStyle = { fontSize: 10, color: MUTED, fontFamily: "'Geist Mono', monospace", textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3, display: 'block' }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.65)' }}
      onClick={e => e.target === e.currentTarget && onCancel()}>
      <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, width: 440, maxWidth: '95vw', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: '#7FB2F220', border: '1px solid #7FB2F240', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Layers size={16} color="#7FB2F2" /></div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: FG }}>Orthomosaik (Kacheln)</div>
            <div style={{ fontSize: 11, color: MUTED }}>{project?.name} · hochauflösend</div>
          </div>
          <button onClick={onCancel} style={{ marginLeft: 'auto', width: 28, height: 28, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={14} /></button>
        </div>

        <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.6, marginBottom: 14, padding: '9px 12px', background: '#7FB2F210', border: '1px solid #7FB2F230', borderRadius: 8 }}>
          Orthomosaik als GeoTIFF wählen — die App erzeugt die Kacheln selbst. Bereits
          mit gdal2tiles erzeugte Kacheln (<code style={{ color: FG }}>npm run tiles</code>, siehe DRONE_ORTHO.md)
          lassen sich weiter unten von Hand registrieren.
        </div>

        <OrthoErzeugen
          project={project}
          kuerzel={effSlug}
          aufDateiName={name => { if (!label) setLabel(name) }}
          onFertig={data => onSave({ ...data, label: label || effSlug, properties: { ...data.properties, opacity: +opacity } })}
        />

        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Bezeichnung</label>
          <input style={inputStyle} value={label} onChange={e => setLabel(e.target.value)} placeholder="z.B. Nordfläche Befliegung Juli 2026" />
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Kürzel / Ordner</label>
          <input style={inputStyle} value={slug} onChange={e => setSlug(e.target.value)} placeholder={slugify(label) || 'nordflaeche-2026-07'} />
          <div style={{ fontSize: 10, color: MUTED, marginTop: 4, fontFamily: "'Geist Mono', monospace", wordBreak: 'break-all' }}>Upload-Pfad: {uploadPath}</div>
        </div>

        {/* Bounds mit optionalem GeoTIFF-Assist */}
        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Koordinaten (Bounds){autoDetected && <span style={{ color: '#80B164', marginLeft: 6, textTransform: 'none', letterSpacing: 0 }}>✓ erkannt</span>}</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input style={inputStyle} value={bounds.north} onChange={e => setBounds(b => ({ ...b, north: e.target.value }))} placeholder="Nord (lat)" />
            <input style={inputStyle} value={bounds.south} onChange={e => setBounds(b => ({ ...b, south: e.target.value }))} placeholder="Süd (lat)" />
            <input style={inputStyle} value={bounds.west} onChange={e => setBounds(b => ({ ...b, west: e.target.value }))} placeholder="West (lng)" />
            <input style={inputStyle} value={bounds.east} onChange={e => setBounds(b => ({ ...b, east: e.target.value }))} placeholder="Ost (lng)" />
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 11, color: '#7FB2F2', cursor: 'pointer' }}>
            <Upload size={12} /> Koordinaten aus GeoTIFF übernehmen
            <input type="file" accept=".tif,.tiff" style={{ display: 'none' }} onChange={e => pickGeoTiff(e.target.files[0])} />
          </label>
        </div>

        {/* Zoom + Opacity + TMS */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
          <div>
            <label style={labelStyle}>Min Zoom</label>
            <input style={inputStyle} type="number" value={minZoom} onChange={e => setMinZoom(e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Max Zoom (nativ)</label>
            <input style={inputStyle} type="number" value={maxZoom} onChange={e => setMaxZoom(e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={labelStyle}>Transparenz — {Math.round(opacity * 100)}%</label>
          <input type="range" min="0.1" max="1" step="0.05" value={opacity} onChange={e => setOpacity(+e.target.value)} style={{ width: '100%', accentColor: '#7FB2F2' }} />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontSize: 12, color: MUTED, cursor: 'pointer' }}>
          <input type="checkbox" checked={tms} onChange={e => setTms(e.target.checked)} style={{ accentColor: '#7FB2F2' }} />
          Kacheln im TMS-Schema (y invertiert) — nur falls ohne <code style={{ color: FG }}>--xyz</code> erzeugt
        </label>

        {error && <div style={{ fontSize: 11, color: '#E3777C', marginBottom: 12 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={handleSave}
            style={{ flex: 1, padding: '9px 14px', borderRadius: 8, background: '#7FB2F2', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: "'Geist', sans-serif" }}>
            Kachel-Ebene speichern
          </button>
          <button onClick={onCancel}
            style={{ padding: '9px 14px', borderRadius: 8, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── SENSOR-ERFASSUNG ──────────────────────────────────────────────────── */
const SENSOR_UNIT_DEFAULTS = { soil_moisture: '%', soil_temp: '°C', air_temp: '°C', rainfall: 'mm' }

function makeSensorIcon(color, size = 20) {
  return L.divIcon({
    html: `<div style="width:${size}px;height:${size}px;border-radius:6px;background:${color};border:2.5px solid rgba(255,255,255,0.95);box-shadow:0 2px 10px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;font-size:${Math.floor(size * 0.6)}px">${SVG_SENSOR}</div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
  })
}

// Formular nach Karten-Klick: legt einen echten Sensor (Tabelle sensors) mit
// GPS-Koordinate an — verknüpft mit Projekt & Sensorseite (/sensors/:id).
function SensorFormModal({ project, position, onSave, onCancel }) {
  const [name, setName] = useState('')
  const [type, setType] = useState('soil_moisture')
  const [unit, setUnit] = useState(SENSOR_UNIT_DEFAULTS.soil_moisture)
  const [low, setLow] = useState('20')
  const [high, setHigh] = useState('80')
  const [error, setError] = useState(null)

  function pickType(t) {
    setType(t)
    setUnit(SENSOR_UNIT_DEFAULTS[t] || '')
  }

  function handleSave() {
    if (!name.trim()) return setError('Bitte einen Namen vergeben')
    onSave({
      name: name.trim(), type, unit,
      threshold_low: low === '' ? null : +low,
      threshold_high: high === '' ? null : +high,
      lat: position.lat, lng: position.lng,
    })
  }

  const inputStyle = { width: '100%', padding: '6px 10px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'rgba(255,255,255,0.04)', color: FG, fontSize: 12, fontFamily: "'Geist', sans-serif", outline: 'none', boxSizing: 'border-box' }
  const labelStyle = { fontSize: 10, color: MUTED, fontFamily: "'Geist Mono', monospace", textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3, display: 'block' }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.65)' }}
      onClick={e => e.target === e.currentTarget && onCancel()}>
      <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20, width: 380, maxWidth: '95vw', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: '#7FB2F220', border: '1px solid #7FB2F240', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#7FB2F2' }}><Radio size={16} /></div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: FG }}>Sensor anlegen</div>
            <div style={{ fontSize: 11, color: MUTED }}>{project?.name}</div>
          </div>
          <button onClick={onCancel} style={{ marginLeft: 'auto', width: 28, height: 28, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={14} /></button>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>Name *</label>
          <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} placeholder="z.B. Bodenfeuchte Beet Nord" autoFocus />
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>Typ</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
            {Object.entries(SENSOR_TYPE_LABELS).map(([t, label]) => (
              <button key={t} onClick={() => pickType(t)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 9px', borderRadius: 7, border: `1px solid ${type === t ? '#7FB2F260' : BORDER}`, background: type === t ? '#7FB2F215' : 'transparent', color: type === t ? '#7FB2F2' : MUTED, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif", textAlign: 'left' }}>
                {SENSOR_TYPE_ICONS[t]} {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 12 }}>
          <div>
            <label style={labelStyle}>Einheit</label>
            <input style={inputStyle} value={unit} onChange={e => setUnit(e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Schwelle min</label>
            <input style={inputStyle} type="number" value={low} onChange={e => setLow(e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Schwelle max</label>
            <input style={inputStyle} type="number" value={high} onChange={e => setHigh(e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 14, fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>
          GPS: {position.lat.toFixed(6)}, {position.lng.toFixed(6)}
        </div>

        {error && <div style={{ fontSize: 12, color: '#E3777C', marginBottom: 10 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={handleSave} className="lu-btn-primary"
            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 8, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: "'Geist', sans-serif" }}>
            <Save size={13} /> Sensor speichern
          </button>
          <button onClick={onCancel}
            style={{ padding: '9px 14px', borderRadius: 8, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── MAIN COMPONENT ────────────────────────────────────────────────────── */
/**
 * @param {{ ohneSeitenleiste?: boolean }} [props]
 *
 * `ohneSeitenleiste` setzt die BIOME-Schale: dort übernimmt der Bereich
 * „Karteninhalt" links die Rolle dieser Seitenleiste. Zwei linke Leisten
 * nebeneinander wären keine Übersicht, sondern das Gegenteil.
 */
// Eingebettet in die BIOME-Schale (`inspector`) steht das Objekt-Detail im
// Inspector der Schale statt als zweites, schwebendes Panel über der Karte:
//   inspector.ziel        DOM-Knoten im Inspector (Portal-Ziel)
//   inspector.objektId    dort gewähltes Objekt (Auswahl gehört der Schale)
//   inspector.aufAuswahl  Objekt gewählt/abgewählt (id | null)
// Am Telefon bleibt das untere Blatt — der Inspector liegt dort unter der Karte.
export default function MapPage({ ohneSeitenleiste = false, inspector = null, bestand = null, aufBestand = null, bestandGewaehlt = null } = {}) {
  const { projects, jobs, clients, mapFeatures, tasks, pflanzplaene, sensors, createSensor, createMapFeature, createMapFeatures, updateMapFeature, deleteMapFeature, updateProject } = useOps()
  // Rechte: Erfassen (Features, Fotos, Sensoren, Analysen) dürfen alle internen
  // Nutzer — dafür ist die mobile Serien-Erfassung gebaut, und die RLS erlaubt es
  // (Policy is_internal()). Löschen und Geometrien verschieben bleibt Admin-Sache.
  const { isAdmin, isMitarbeiter, user } = useAuth()
  const canCapture = isMitarbeiter
  const navigate = useNavigate()
  const location = useLocation()
  const today = isoToday()
  const isMobile = useIsMobile()
  // Breite der Karte selbst (nicht des Fensters): in der BIOME-Schale ist sie
  // durch Karteninhalt und Inspector viel schmaler. Ist sie schmal, zeigt die
  // Werkzeugleiste nur Symbole — vorher lief sie seitlich über, und „Ebenen“,
  // „Messen“, „3D“ waren nur durch Scrollen erreichbar.
  const kartenRahmen = useRef(null)
  const [kartenBreite, setKartenBreite] = useState(1600)
  useEffect(() => {
    const el = kartenRahmen.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setKartenBreite(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const kompakt = isMobile || kartenBreite < 600   // die Leiste bricht um, deshalb schon früh mit Beschriftung

  const [activeProject, setActiveProject] = useState(null)
  const [showJobs, setShowJobs] = useState(true)
  const [showTasks, setShowTasks] = useState(true)
  const [flyTarget, setFlyTarget] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // Grundkarte wird je Gerät gemerkt — wer im Feld mit dem Berliner Luftbild
  // arbeitet, will es beim nächsten Öffnen nicht neu wählen.
  const [tileLayer, setTileLayer] = useState(() => {
    try { const v = localStorage.getItem('luma_grundkarte'); return TILES[v] ? v : 'satellite' } catch { return 'satellite' }
  })
  useEffect(() => { try { localStorage.setItem('luma_grundkarte', tileLayer) } catch { /* privat/voll */ } }, [tileLayer])
  const [ebenenPanel, setEbenenPanel] = useState(false)
  const [austausch, setAustausch] = useState(false)
  const [legendeOffen, setLegendeOffen] = useState(true)
  const [objektePanel, setObjektePanel] = useState(false)
  // Zweite Grundkarte halbtransparent darüber (z. B. Luftbild + OSM-Straßen)
  const [ueberblend, setUeberblend] = useState(null)
  const [ueberblendDeckkraft, setUeberblendDeckkraft] = useState(0.4)
  // Aktive Overlays und ihre Deckkraft werden je Gerät gemerkt.
  const [activeLayers, setActiveLayers] = useState(() => {
    try {
      const ids = JSON.parse(localStorage.getItem('luma_ebenen') || '[]')
      return new Set(ids.filter(id => OPEN_LAYERS.some(l => l.id === id)))
    } catch { return new Set() }
  })
  const [ebenenDeckkraft, setEbenenDeckkraft] = useState(() => {
    try { return JSON.parse(localStorage.getItem('luma_ebenen_deckkraft') || '{}') } catch { return {} }
  })
  useEffect(() => {
    try {
      localStorage.setItem('luma_ebenen', JSON.stringify([...activeLayers]))
      localStorage.setItem('luma_ebenen_deckkraft', JSON.stringify(ebenenDeckkraft))
    } catch { /* privat/voll */ }
  }, [activeLayers, ebenenDeckkraft])
  // Für die Statusleiste: was die Karte zeigt, mit Herkunft (Hinweistext)
  const statusGrundkarte = useMemo(() => {
    const g = GRUNDKARTEN.find(k => k.id === tileLayer)
    const u = ueberblend && GRUNDKARTEN.find(k => k.id === ueberblend)
    return {
      name: (g?.label || tileLayer) + (u ? ` + ${u.label}` : ''),
      hinweis: [g?.hinweis, u?.hinweis].filter(Boolean).join(' · ') || null,
    }
  }, [tileLayer, ueberblend])
  const statusOverlays = useMemo(
    () => OPEN_LAYERS.filter(l => activeLayers.has(l.id)).map(l => l.label),
    [activeLayers])
  const deckkraftVon = l => ebenenDeckkraft[l.id] ?? l.wms?.opacity ?? 1
  const [expandedClients, setExpandedClients] = useState(new Set(['all']))
  const [hiddenProjects, setHiddenProjects] = useState(new Set())
  const [hiddenFeatures, setHiddenFeatures] = useState(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState(null)
  // Sensor-Kacheln: Panel rechts. `sensorHistOn` schaltet das Laden der
  // Messwerte frei — beim reinen Kartenbesuch soll dafür keine Abfrage laufen.
  const [sensorPanel, setSensorPanel] = useState(false)
  const [sensorHistOn, setSensorHistOn] = useState(false)

  // Drawing state
  const [drawMode, setDrawMode] = useState(null)
  const [drawingProject, setDrawingProject] = useState(null)
  const [pendingGeometry, setPendingGeometry] = useState(null)
  const [editingFeature, setEditingFeature] = useState(null)
  const [droneModal, setDroneModal] = useState(null) // project | null
  const [droneRahmen, setDroneRahmen] = useState(null) // auf der Karte aufgezogener Rahmen
  const [orthoModal, setOrthoModal] = useState(null) // project | null (hochauflösende Kachel-Ebene)
  const [offlineProjekt, setOfflineProjekt] = useState(null) // project | null (Kacheln vorhalten, K17)
  const [droneOpacity, setDroneOpacity] = useState({}) // { featureId: opacity }
  // Zeitvergleich zweier Befliegungen (K14)
  const [vergleich, setVergleich] = useState(null)   // { a, b, anteil }
  const [vergleichWahl, setVergleichWahl] = useState({ a: null, b: null })
  const luftbildElemente = useRef(new Map())          // featureId -> () => HTMLElement
  const vergleichKandidaten = useMemo(() => vergleichsKandidaten(mapFeatures), [mapFeatures])
  const vergleichAktiv = vergleich && mapFeatures.some(f => f.id === vergleich.a) && mapFeatures.some(f => f.id === vergleich.b) ? vergleich : null
  const zeigeLuftbild = f => vergleichAktiv
    ? f.id === vergleichAktiv.a || f.id === vergleichAktiv.b
    : !hiddenProjects.has(f.project_id) && !hiddenFeatures.has(f.id)

  // Serien-Kartierung & Detailpanel
  const [showFullForm, setShowFullForm] = useState(false)    // Kurzform → Vollformular
  const [quickDraft, setQuickDraft] = useState(null)         // Vorbelegung fürs Vollformular
  const [serialCount, setSerialCount] = useState(0)          // Bäume in dieser Serie
  const [eigeneAuswahl, setEigeneAuswahl] = useState(null) // geöffnetes Detailpanel
  const imInspector = !!inspector && !isMobile
  const panelFeatureId = imInspector ? (inspector.objektId ?? null) : eigeneAuswahl
  const aufInspectorAuswahl = inspector?.aufAuswahl
  const setPanelFeatureId = useCallback(id => {
    if (imInspector) aufInspectorAuswahl(id)
    else setEigeneAuswahl(id)
  }, [imInspector, aufInspectorAuswahl])
  // Platz für das schwebende Panel nur freihalten, wenn es auch schwebt
  const panelSchwebt = !!panelFeatureId && !imInspector && !isMobile

  // 3D-Schatten-Ansicht
  const [show3D, setShow3D] = useState(false)
  const viewRef = useRef({ lat: 52.515, lng: 13.405, zoom: 11 })

  // LoD2-/Heatmap-Index (Projektgebiete mit Dachmodell + Sonnen-Raster)
  const [lod2Index, setLod2Index] = useState([])
  const [heatmapSeason, setHeatmapSeason] = useState('sommer')
  const [reportFeatureId, setReportFeatureId] = useState(null)  // offener Klima-Steckbrief
  // Kacheln, die der Dienst nicht liefert — sonst meldet die Ebene „AN",
  // obwohl gar nichts ankommt
  const [layerIssues, setLayerIssues] = useState({})

  // Tageslänge des gewählten Stichtags — für die Heatmap-Legende. Nimmt das
  // Gebiet, das gerade im Blick ist (sonst stimmte die Skala nur zufällig).
  const heatmapMax = useMemo(() => {
    if (!lod2Index.length) return null
    const v = viewRef.current
    const near = lod2Index.find(e => {
      const kx = 111320 * Math.cos(e.lat * Math.PI / 180)
      return Math.hypot((v.lng - e.lng) * kx, (v.lat - e.lat) * 111320) < (e.radius || 350) + 900
    }) || lod2Index[0]
    return near?.heatmap_max?.[heatmapSeason] ?? null
  }, [lod2Index, heatmapSeason, flyTarget])
  useEffect(() => {
    fetch('/lod2/index.json').then(r => (r.ok ? r.json() : [])).then(setLod2Index).catch(() => {})
  }, [])

  // Adress- & Feature-Suche (Lupe in der Toolbar)
  const [searchOpen, setSearchOpen] = useState(false)
  const [geoQuery, setGeoQuery] = useState('')
  const [geoResults, setGeoResults] = useState(null)   // null = noch nichts gesucht
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState(false)
  const [searchPin, setSearchPin] = useState(null)     // { lat, lng, label } — gefundene Adresse

  // Toolbar / Bearbeiten / GPS / Messen
  const [drawProjectId, setDrawProjectId] = useState(null)   // Zielprojekt der Toolbar
  const [ohneProjekt, setOhneProjekt] = useState(null)       // gezeichnete Geometrie, der noch ein Projekt fehlt
  const [projectHint, setProjectHint] = useState(false)      // "erst Projekt wählen"-Hinweis
  const [editMode, setEditMode] = useState(false)            // Geometrien verschieben/editieren
  const [gpsOn, setGpsOn] = useState(false)
  const [userPos, setUserPos] = useState(null)               // { lat, lng, accuracy }
  const [measureResult, setMeasureResult] = useState(null)   // { length } | { area, perimeter }
  const [erfassenMenu, setErfassenMenu] = useState(false)
  const [mehrMenu, setMehrMenu] = useState(false)
  // Menüs der Werkzeugleiste schließen bei Klick daneben oder Esc
  useEffect(() => {
    if (!erfassenMenu && !mehrMenu) return
    const zu = () => { setErfassenMenu(false); setMehrMenu(false) }
    const klick = e => { if (!e.target.closest?.('[data-leistenmenue]')) zu() }
    const taste = e => { if (e.key === 'Escape') zu() }
    document.addEventListener('pointerdown', klick)
    document.addEventListener('keydown', taste)
    return () => { document.removeEventListener('pointerdown', klick); document.removeEventListener('keydown', taste) }
  }, [erfassenMenu, mehrMenu])
  const [liveMeasure, setLiveMeasure] = useState(null)       // { length, area } während des Zeichnens
  const featureLayers = useRef(new Map())                    // featureId -> Leaflet-Layer (für Edit-Modus)
  // Event-Handler der Leaflet-Layer leben länger als ein Render — sie lesen
  // den aktuellen Stand über Refs statt über veraltete Closures.
  const mapFeaturesRef = useRef(mapFeatures)
  const panelFeatureIdRef = useRef(null)
  const [startAusschnitt] = useState(gemerkterAusschnitt)
  useEffect(() => { panelFeatureIdRef.current = panelFeatureId }, [panelFeatureId])
  useEffect(() => { mapFeaturesRef.current = mapFeatures }, [mapFeatures])
  const darfAendern = useCallback(
    f => darfGeometrieAendern(f, { isAdmin, isMitarbeiter, userId: user?.id }),
    [isAdmin, isMitarbeiter, user?.id])
  const darfAendernRef = useRef(darfAendern)
  useEffect(() => { darfAendernRef.current = darfAendern }, [darfAendern])
  // Rückgängig für die letzte Speicherung (Geometrie geändert oder Objekt angelegt)
  const [rueckgaengig, setRueckgaengig] = useState(null)   // { text, aktion }
  useEffect(() => {
    if (!rueckgaengig) return
    const t = setTimeout(() => setRueckgaengig(null), rueckgaengig.nochEinen ? 40000 : 12000)
    return () => clearTimeout(t)
  }, [rueckgaengig])
  function merkeGeometrie(featId) {
    const vorher = mapFeaturesRef.current.find(f => f.id === featId)
    if (!vorher) return
    setRueckgaengig({
      text: `„${vorher.label || 'Objekt'}“ verschoben`,
      aktion: () => updateMapFeature(featId, { geometry: vorher.geometry, properties: vorher.properties }),
    })
  }
  // nochEinen: { project, mode } — der Zeichenmodus endet mit dem Speichern,
  // die Meldung bietet das nächste Objekt derselben Art an.
  function merkeAnlage(featId, label, nochEinen = null) {
    setRueckgaengig({ text: `„${label || 'Objekt'}“ gespeichert`, aktion: () => deleteMapFeature(featId), nochEinen })
  }
  const editModeRef = useRef(false)
  useEffect(() => { editModeRef.current = editMode }, [editMode])
  // Während gezeichnet oder gemessen wird, gehören Klicks dem Zeichenwerkzeug.
  // Vorher öffnete ein Klick auf eine bestehende Fläche deren Detailpanel und
  // verschluckte den Klick — ein Beet innerhalb einer Projektfläche ließ sich
  // so nicht zeichnen.
  const drawModeRef = useRef(null)
  useEffect(() => { drawModeRef.current = drawMode }, [drawMode])


  // Toolbar-Projekt folgt der Sidebar-Auswahl
  useEffect(() => { if (activeProject) setDrawProjectId(activeProject) }, [activeProject])

  // GPS: Standort verfolgen, beim ersten Fix hinfliegen
  useEffect(() => {
    if (!gpsOn) { setUserPos(null); return }
    if (!navigator.geolocation) {
      window.__lumaToast?.('GPS wird von diesem Gerät nicht unterstützt')
      setGpsOn(false)
      return
    }
    let first = true
    const id = navigator.geolocation.watchPosition(
      pos => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy || 0 }
        setUserPos(p)
        if (first) { first = false; setFlyTarget([p.lat, p.lng]) }
      },
      err => {
        window.__lumaToast?.(`Standort nicht verfügbar: ${err.message}`)
        setGpsOn(false)
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [gpsOn])

  // Bearbeiten-Modus: Geoman-Editing auf allen Feature-Layern an/aus
  useEffect(() => {
    featureLayers.current.forEach((layer, id) => {
      try {
        if (!layer._map) return
        const feat = mapFeaturesRef.current.find(f => f.id === id)
        if (editMode && darfAendernRef.current(feat)) layer.pm?.enable({ allowSelfIntersection: true })
        else layer.pm?.disable()
      } catch { /* Layer gerade entfernt */ }
    })
  }, [editMode])

  function toggleClientFolder(clientId) {
    setExpandedClients(prev => { const next = new Set(prev); next.has(clientId) ? next.delete(clientId) : next.add(clientId); return next })
  }
  function toggleProjectVisibility(projectId) {
    setHiddenProjects(prev => { const next = new Set(prev); next.has(projectId) ? next.delete(projectId) : next.add(projectId); return next })
  }
  function toggleFeature(id) {
    setHiddenFeatures(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next })
  }
  function toggleLayer(id) {
    setActiveLayers(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next })
    setLayerIssues(prev => (prev[id] ? { ...prev, [id]: false } : prev))
  }

  const upcomingJobs = useMemo(() => {
    const limit = addDays(today, 14)
    return jobs.filter(j => j.date >= today && j.date <= limit && j.status !== 'cancelled')
  }, [jobs, today])

  const jobsByProject = useMemo(() => {
    const map = {}
    upcomingJobs.forEach(j => {
      if (!map[j.project_id]) map[j.project_id] = []
      map[j.project_id].push(j)
    })
    return map
  }, [upcomingJobs])

  // Karten-Pins brauchen Koordinaten — aber Auswahl/Ordner zeigen ALLE Projekte
  // aus der Projektdatenbank (Stammdaten), damit nichts „fehlt".
  const mappableProjects = projects.filter(p => p.lat && p.lng)
  const mappableTasks = (tasks || []).filter(t => t.lat && t.lng && t.status !== 'done' && t.status !== 'archive')

  const projectColor = (p, i) => p.color || PROJECT_COLORS[i % PROJECT_COLORS.length]

  const projectColorById = useMemo(() => {
    const map = {}
    projects.forEach((p, i) => { map[p.id] = projectColor(p, i) })
    return map
  }, [projects])

  const clientGroups = useMemo(() => {
    const groups = {}
    projects.forEach((p, i) => {
      const cid = p.client_id || 'other'
      const cl = (clients || []).find(c => c.id === cid)
      const cname = cl?.name || p.client || 'Sonstige'
      if (!groups[cid]) groups[cid] = { id: cid, name: cname, color: cl?.color || '#7B766D', projects: [] }
      groups[cid].projects.push({ ...p, _idx: i })
    })
    return Object.values(groups)
  }, [projects, clients])

  // Verknüpfte Florales™-Pflanzpläne je Feature (pflanzplaene.standort_id = feature.id)
  const plansByFeature = useMemo(() => {
    const map = {}
    ;(pflanzplaene || []).forEach(pp => {
      if (!pp.standort_id) return
      if (!map[pp.standort_id]) map[pp.standort_id] = []
      map[pp.standort_id].push(pp)
    })
    return map
  }, [pflanzplaene])

  // Sensoren mit GPS-Position (Karte) je Projekt
  const sensorsByProject = useMemo(() => {
    const map = {}
    ;(sensors || []).forEach(s => {
      if (!map[s.project_id]) map[s.project_id] = []
      map[s.project_id].push(s)
    })
    return map
  }, [sensors])

  // Sensoren, die gerade auf der Karte liegen (ausgeblendete Projekte fallen
  // raus). Alarme zuerst, danach alphabetisch — im Panel soll das Kritische oben
  // stehen, ohne dass man scrollen muss.
  const visibleSensors = useMemo(() => {
    const rank = { critical: 0, warning: 1 }
    return (sensors || [])
      .filter(s => !hiddenProjects.has(s.project_id))
      .sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2) || (a.name || '').localeCompare(b.name || ''))
  }, [sensors, hiddenProjects])

  const sensorAlarmCount = useMemo(
    () => visibleSensors.filter(s => s.status === 'critical' || s.status === 'warning').length,
    [visibleSensors])
  const sensorIds = useMemo(() => visibleSensors.map(s => s.id), [visibleSensors])
  const { series: sensorSeries, loading: sensorSeriesLoading } = useSensorSeries(sensorIds, { enabled: sensorHistOn })

  // Features grouped by project, with search/filter
  // Suchindex einmal je Feature aufbauen — vorher wurde bei JEDEM Tastendruck
  // JSON.stringify über alle Properties aller Features gelegt.
  const searchIndex = useMemo(() => {
    const idx = new Map()
    for (const f of mapFeatures) {
      const props = f.properties || {}
      const teile = [f.label, f.feature_type]
      for (const [k, v] of Object.entries(props)) {
        if (k === 'photos' || k === 'sonnenanalyse' || k === 'starkregen') continue
        if (v != null && typeof v !== 'object') teile.push(String(v))
      }
      idx.set(f.id, teile.join(' ').toLowerCase())
    }
    return idx
  }, [mapFeatures])

  const passtZumFilter = useCallback(f => {
    const q = searchQuery.trim().toLowerCase()
    if (q && !(searchIndex.get(f.id) || '').includes(q)) return false
    if (typeFilter && f.feature_type !== typeFilter && f.feature_type !== 'drone_image' && f.feature_type !== 'ortho_tiles') return false
    return true
  }, [searchQuery, typeFilter, searchIndex])

  const featuresByProject = useMemo(() => {
    const map = {}
    mapFeatures.forEach(f => {
      if (!passtZumFilter(f)) return
      if (!map[f.project_id]) map[f.project_id] = []
      map[f.project_id].push(f)
    })
    return map
  }, [mapFeatures, passtZumFilter])

  // Wie viele Objekte sind gerade NICHT auf der Karte zu sehen (Filter oder
  // manuell ausgeblendet)? Ohne diesen Hinweis sucht man Flächen, die man
  // selbst versteckt hat.
  const versteckt = useMemo(() => mapFeatures.filter(f =>
    !passtZumFilter(f) || hiddenFeatures.has(f.id) || hiddenProjects.has(f.project_id)
  ).length, [mapFeatures, passtZumFilter, hiddenFeatures, hiddenProjects])

  const resetFilter = useCallback(() => {
    setSearchQuery('')
    setTypeFilter(null)
    setHiddenFeatures(new Set())
    setHiddenProjects(new Set())
  }, [])

  useEffect(() => {
    const focusId = location.state?.focusProjectId
    if (focusId && projects.length > 0) {
      const p = projects.find(pr => pr.id === focusId)
      if (p?.lat && p?.lng) {
        setActiveProject(p.id)
        setFlyTarget([p.lat, p.lng])
        return
      }
    }
    // Aufgaben-Ort (freie Koordinaten, z.B. aus "Auf Karte zeigen")
    const coords = location.state?.focusCoords
    if (Array.isArray(coords) && coords.length === 2) {
      setFlyTarget([coords[0], coords[1]])
    }
  }, [location.state, projects])

  // Deep-Link: /map?feature=<id> fliegt zum Feature und öffnet bei Bäumen das Panel
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const fid = params.get('feature')
    if (!fid || mapFeatures.length === 0) return
    const feat = mapFeatures.find(f => f.id === fid)
    if (feat?.geometry) {
      const coords = feat.geometry.type === 'Point'
        ? [feat.geometry.coordinates[1], feat.geometry.coordinates[0]]
        : (() => {
            const first = feat.geometry.coordinates.flat(Infinity)
            return first.length >= 2 ? [first[1], first[0]] : null
          })()
      if (coords) setFlyTarget(coords)
      openFeature(feat)
    }
    window.history.replaceState(null, '', window.location.pathname)
  }, [mapFeatures.length])

  // Position eines Features (Punkt direkt, sonst Schwerpunkt der Geometrie)
  function featureLatLng(feat) {
    const c = geometryCentroid(feat?.geometry)
    return c ? [c.lat, c.lng] : null
  }

  function focusProject(p) {
    setActiveProject(p.id === activeProject ? null : p.id)
    if (p.lat && p.lng) {
      setFlyTarget([p.lat, p.lng])
    } else {
      // Projekt ohne Pin: zum ersten kartierten Feature fliegen
      const firstFeat = mapFeatures.find(f => f.project_id === p.id && f.geometry)
      const ll = firstFeat && featureLatLng(firstFeat)
      if (ll) setFlyTarget(ll)
    }
    if (isMobile) setSidebarOpen(false)
  }

  // Feature anklicken (Karte oder Sidebar): Panel öffnen UND das Projekt im
  // Projektordner auswählen/aufklappen, Zeile wird markiert & angescrollt.
  function openFeature(feat, { fly = false } = {}) {
    setPanelFeatureId(feat.id)
    setActiveProject(feat.project_id)
    const proj = projects.find(pr => pr.id === feat.project_id)
    const cid = proj?.client_id || 'other'
    setExpandedClients(prev => { const next = new Set(prev); next.add(cid); return next })
    if (fly) {
      const ll = featureLatLng(feat)
      if (ll) setFlyTarget(ll)
    }
  }

  // Ausgewählte Feature-Zeile in der Sidebar sichtbar machen
  useEffect(() => {
    if (!panelFeatureId) return
    const t = setTimeout(() => {
      document.querySelector(`[data-featrow="${panelFeatureId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 60)
    return () => clearTimeout(t)
  }, [panelFeatureId])

  // ── Suche: Adressen via Photon (OSM-Geocoder, tippfehlertolerant) ─────────
  // Debounced ab 3 Zeichen; Ergebnis-Bias auf Berlin. Eigene Projekte/Features
  // werden zusätzlich lokal durchsucht (localSearchMatches).
  useEffect(() => {
    if (!searchOpen) return
    const q = geoQuery.trim()
    if (q.length < 3) { setGeoResults(null); setGeoLoading(false); setGeoError(false); return }
    setGeoLoading(true)
    setGeoError(false)
    // Ältere Antworten dürfen neuere nicht überschreiben: Anfrage abbrechen,
    // sobald weitergetippt wird.
    const abbruch = new AbortController()
    const t = setTimeout(async () => {
      try {
        const resp = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=de&lat=52.515&lon=13.405`, { signal: abbruch.signal })
        if (!resp.ok) throw new Error('Suche nicht erreichbar')
        const data = await resp.json()
        const addr = (data.features || []).map(f => {
          const p = f.properties || {}
          const [lng, lat] = f.geometry?.coordinates || []
          const title = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || [p.city, p.country].filter(Boolean).join(', ')
          const subtitle = [[p.street, p.housenumber].filter(Boolean).join(' '), p.postcode, p.district, p.city]
            .filter(Boolean).filter(x => x !== title).join(' · ')
          return { kind: 'address', lat, lng, title, subtitle }
        }).filter(r => r.lat != null && r.title)
        setGeoResults(addr)
      } catch (e) {
        if (e?.name === 'AbortError') return
        setGeoResults([])
        setGeoError(true)
      } finally {
        if (!abbruch.signal.aborted) setGeoLoading(false)
      }
    }, 350)
    return () => { clearTimeout(t); abbruch.abort() }
  }, [geoQuery, searchOpen])

  // Lokale Treffer: Projekte (Name, Flächen-Code wie „R95", Ort) + Features
  const localSearchMatches = useMemo(() => {
    const q = geoQuery.trim().toLowerCase()
    if (!searchOpen || q.length < 2) return []
    const projs = projects
      .filter(p => (p.name || '').toLowerCase().includes(q) || (p.flaeche_code || '').toLowerCase().includes(q) || (p.location || '').toLowerCase().includes(q))
      .slice(0, 3).map(p => ({ kind: 'project', project: p }))
    const feats = mapFeatures
      .filter(f => f.feature_type !== 'drone_image' && f.feature_type !== 'ortho_tiles')
      .filter(f => (f.label || '').toLowerCase().includes(q) || (f.properties?.baumnummer || '').toLowerCase().includes(q))
      .slice(0, 4).map(f => ({ kind: 'feature', feat: f }))
    return [...projs, ...feats]
  }, [searchOpen, geoQuery, projects, mapFeatures])

  function closeSearch() {
    setSearchOpen(false)
    setGeoResults(null)
    setGeoLoading(false)
    setGeoError(false)
  }

  function pickSearchResult(r) {
    if (r.kind === 'address') {
      setSearchPin({ lat: r.lat, lng: r.lng, label: r.title + (r.subtitle ? ` · ${r.subtitle}` : '') })
      setFlyTarget([r.lat, r.lng])
    } else if (r.kind === 'project') {
      const p = r.project
      setActiveProject(p.id)
      setExpandedClients(prev => { const next = new Set(prev); next.add(p.client_id || 'other'); return next })
      if (p.lat && p.lng) setFlyTarget([p.lat, p.lng])
      else {
        const firstFeat = mapFeatures.find(f => f.project_id === p.id && f.geometry)
        const ll = firstFeat && featureLatLng(firstFeat)
        if (ll) setFlyTarget(ll)
      }
    } else if (r.kind === 'feature') {
      openFeature(r.feat, { fly: true })
    }
    closeSearch()
  }

  // Projekt ohne Koordinaten bekommt beim ersten kartierten Feature automatisch
  // einen Pin (Schwerpunkt) — hält BIOME und Projektdatenbank synchron.
  function ensureProjectPin(project, geometry) {
    if (!project || (project.lat && project.lng)) return
    const c = geometryCentroid(geometry)
    if (c) updateProject(project.id, { lat: c.lat, lng: c.lng })
  }

  function startDraw(project, mode) {
    setPanelFeatureId(null)   // Detailpanel würde das Erfassungs-Formular verdecken
    setDrawingProject(project)
    if (project?.id) setDrawProjectId(project.id)
    setDrawMode(mode)
    setPendingGeometry(null)
    setEditMode(false)
    setMeasureResult(null)
    if (isMobile) setSidebarOpen(false)
  }

  // Toolbar-Einstieg: Zeichnen mit dem in der Toolbar gewählten Projekt
  function startDrawFromToolbar(mode) {
    if (mode === 'measure' || mode === 'measure_area') {
      setDrawingProject(null)
      setPanelFeatureId(null)
      setDrawMode(mode)
      setPendingGeometry(null)
      setEditMode(false)
      setMeasureResult(null)
      return
    }
    // Ohne gewähltes Projekt trotzdem zeichnen — das Projekt wird nach dem
    // Setzen aus der Lage bestimmt (onFeatureDrawn → projektAusLage).
    const proj = projects.find(p => p.id === drawProjectId) || null
    startDraw(proj, mode)
  }

  // GPS-Erfassung: Baum direkt an der eigenen Position anlegen
  function captureTreeAtPosition() {
    if (!userPos) return
    const punkt = { type: 'Point', coordinates: [userPos.lng, userPos.lat] }
    const lage = projektAusLage(punkt, mapFeatures, projects)
    const proj = projects.find(p => p.id === drawProjectId) || (lage && projects.find(p => p.id === lage.projectId))
    if (!proj) { setDrawMode('tree'); setOhneProjekt(punkt); return }
    setPanelFeatureId(null)
    setDrawingProject(proj)
    setDrawMode('tree')
    setEditMode(false)
    setPendingGeometry({ type: 'Point', coordinates: [userPos.lng, userPos.lat] })
  }

  function cancelDraw() {
    setDrawMode(null)
    setDrawingProject(null)
    setPendingGeometry(null)
    setEditingFeature(null)
    setLiveMeasure(null)
    setShowFullForm(false)
    setQuickDraft(null)
    setSerialCount(0)
  }

  // Baum aus dem Kurzformular speichern; weiter geht es über „Noch einen“ in der Meldung
  function onQuickTreeSave({ label, properties }) {
    if (!drawingProject || !pendingGeometry) return
    const neu = createMapFeature({
      id: genId(),
      project_id: drawingProject.id,
      feature_type: 'tree',
      geometry: pendingGeometry,
      label,
      properties,
    })
    merkeAnlage(neu.id, label, { project: drawingProject, mode: 'tree', zahl: serialCount + 1 })
    ensureProjectPin(drawingProject, pendingGeometry)
    const zahl = serialCount + 1
    // Der Modus endet hier. Früher lief die Serie still weiter, und wer den
    // neuen Baum antippte, legte einen zweiten darauf an.
    cancelDraw()
    setSerialCount(zahl)
  }

  function onFeatureDrawn(geometry) {
    if (drawMode === 'measure') {
      setMeasureResult({ length: geomLineLength(geometry) })
      cancelDraw()
      return
    }
    if (drawMode === 'measure_area') {
      const m = geomMeasures(geometry)
      setMeasureResult({ area: m?.area_m2 || 0, perimeter: m?.perimeter_m || 0 })
      cancelDraw()
      return
    }
    if (drawMode === 'rahmen') {
      const ring = geometry?.coordinates?.[0] || []
      const lngs = ring.map(c => c[0]), lats = ring.map(c => c[1])
      if (lngs.length) setDroneRahmen({ south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs) })
      cancelDraw()
      return
    }
    if (!drawingProject) {
      const v = projektAusLage(geometry, mapFeatures, projects)
      const proj = v && projects.find(p => p.id === v.projectId)
      if (!proj) {
        // Nicht raten und nichts wegwerfen: Zeichnung behalten und nach dem Projekt fragen.
        setOhneProjekt(geometry)
        return
      }
      setDrawingProject(proj)
      setDrawProjectId(proj.id)
    }
    setPendingGeometry(geometry)
  }

  // Geometrie-Änderung aus dem Bearbeiten-Modus speichern
  function saveEditedGeometry(featId, layer) {
    try {
      const geometry = layer.toGeoJSON().geometry
      merkeGeometrie(featId)
      updateMapFeature(featId, { geometry, properties: withoutAnalysen(featId) })
    } catch { /* Layer nicht serialisierbar */ }
  }

  // Sonnen-/Starkregen-Ergebnisse hängen am Standort — nach dem Verschieben
  // sind sie ungültig und müssen neu berechnet werden.
  function withoutAnalysen(featId) {
    const props = mapFeaturesRef.current.find(f => f.id === featId)?.properties || {}
    if (!props.sonnenanalyse && !props.starkregen) return props
    const { sonnenanalyse, starkregen, ...rest } = props
    return rest
  }

  function calcPendingArea() {
    if (!pendingGeometry) return 0
    try {
      const tmpLayer = L.geoJSON({ type: 'Feature', geometry: pendingGeometry })
      let area = 0
      tmpLayer.eachLayer(l => { if (l.getLatLngs) { area = geodesicArea(l.getLatLngs()) } })
      return area
    } catch { return 0 }
  }

  function onFormSave({ label, properties }, goToFloralis = false) {
    let featureId = genId()
    const geometry = editingFeature?.geometry || pendingGeometry   // vor dem Reset sichern
    if (editingFeature) {
      updateMapFeature(editingFeature.id, { label, properties })
      featureId = editingFeature.id
      setEditingFeature(null)
    } else {
      createMapFeature({
        id: featureId,
        project_id: drawingProject.id,
        feature_type: drawMode,
        geometry: pendingGeometry,
        label,
        properties,
      })
      merkeAnlage(featureId, label, goToFloralis ? null : { project: drawingProject, mode: drawMode })
      ensureProjectPin(drawingProject, pendingGeometry)
    }
    if (goToFloralis) {
      const area = calcPendingArea()
      // Vollen Shape mitgeben → Florales leitet GPS/Umfang/Fläche/Form ab.
      navigate('/planning', { state: { fromMapFeature: { feature_id: featureId, label: label || drawMode, area_m2: area, geometry } } })
    }
    cancelDraw()
  }

  function deleteFeature(featOrId) {
    const feat = typeof featOrId === 'object' ? featOrId : mapFeatures.find(f => f.id === featOrId)
    const id = feat?.id || featOrId
    const name = feat?.label || feat?.properties?.baumnummer || feat?.feature_type || 'Feature'
    if (confirm(`„${name}" wirklich löschen?`)) {
      deleteMapFeature(id)
      if (feat && typeof feat === 'object') setRueckgaengig({ text: `„${name}“ gelöscht`, aktion: () => createMapFeature({ ...feat }) })
      else setRueckgaengig(null)
      if (panelFeatureId === id) setPanelFeatureId(null)
      if (editingFeature?.id === id) cancelDraw()
    }
  }

  function onDroneSave(data) {
    createMapFeature({ id: genId(), project_id: droneModal.id, ...data })
    ensureProjectPin(droneModal, data.geometry)
    setDroneModal(null)
  }

  function onOrthoSave(data) {
    createMapFeature({ id: genId(), project_id: orthoModal.id, ...data })
    ensureProjectPin(orthoModal, data.geometry)
    setOrthoModal(null)
  }

  // Sensor nach Karten-Klick speichern (Tabelle sensors, mit GPS + Projekt)
  function onSensorSave(data) {
    if (!drawingProject) return
    createSensor({ ...data, project_id: drawingProject.id })
    ensureProjectPin(drawingProject, pendingGeometry)
    cancelDraw()
  }

  function openEditForm(feat) {
    setEditingFeature(feat)
    setDrawMode(feat.feature_type)
    const proj = projects.find(p => p.id === feat.project_id)
    setDrawingProject(proj)
  }

  const tile = TILES[tileLayer]
  const grundkarte = GRUNDKARTEN.find(g => g.id === tileLayer)

  // ── Ebenen: Grundkarte + Overlays ──────────────────────────────────────────
  // Ein Baustein für Seitenleiste UND schwebendes Ebenen-Panel. In der
  // BIOME-Schale (/biome) ist die Seitenleiste ausgeblendet — vorher gab es
  // dort deshalb gar keine Möglichkeit, Grundkarte oder Klima-Ebenen zu wählen.
  const grundkartenWahl = (
    <div>
      {GRUNDKARTEN_GRUPPEN.map(gr => (
        <div key={gr.id} style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 9.5, color: MUTED, margin: '2px 2px 4px', fontFamily: "'Geist', sans-serif" }}>{gr.label}</div>
          <div role="radiogroup" aria-label={`Grundkarte: ${gr.label}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 3 }}>
            {GRUNDKARTEN.filter(g => g.gruppe === gr.id).map(g => {
              const an = tileLayer === g.id
              return (
                <button key={g.id} role="radio" aria-checked={an} onClick={() => { setTileLayer(g.id); if (ueberblend === g.id) setUeberblend(null) }} title={g.hinweis}
                  data-test={`grundkarte-${g.id}`}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 7px', borderRadius: 6, border: `1px solid ${an ? `color-mix(in srgb, ${A} 38%, transparent)` : BORDER}`, background: an ? A14 : 'transparent', color: an ? A : MUTED, cursor: 'pointer', fontSize: 10.5, fontFamily: "'Geist', sans-serif", minWidth: 0, textAlign: 'left' }}>
                  {gr.id === 'luftbild' ? <Satellite size={12} style={{ flexShrink: 0 }} /> : <MapIcon size={12} style={{ flexShrink: 0 }} />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.kurz}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {grundkarte?.hinweis && (
        <div style={{ fontSize: 10, color: MUTED, margin: '2px 2px 0', lineHeight: 1.4 }}>{grundkarte.hinweis}</div>
      )}
      {/* Zweite Grundkarte darüberblenden, z. B. Luftbild + 40 % OSM */}
      <div style={{ marginTop: 10, padding: '8px 8px 6px', border: `1px solid ${BORDER}`, borderRadius: 8 }}>
        <label htmlFor="karte-ueberblenden" style={{ display: 'block', fontSize: 10, color: MUTED, marginBottom: 4 }}>Zweite Karte überblenden</label>
        <select id="karte-ueberblenden" value={ueberblend || ''} onChange={e => setUeberblend(e.target.value || null)} data-test="ueberblenden"
          style={{ width: '100%', padding: '5px 6px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: FG, fontSize: 11, fontFamily: "'Geist', sans-serif" }}>
          <option value="">— keine —</option>
          {GRUNDKARTEN.filter(g => g.id !== tileLayer).map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
        </select>
        {ueberblend && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <input type="range" min={10} max={90} step={5} value={Math.round(ueberblendDeckkraft * 100)}
              onChange={e => setUeberblendDeckkraft(Number(e.target.value) / 100)} aria-label="Deckkraft der überblendeten Karte"
              style={{ flex: 1, accentColor: A }} />
            <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED, width: 32, textAlign: 'right' }}>{Math.round(ueberblendDeckkraft * 100)} %</span>
          </div>
        )}
      </div>
    </div>
  )

  const overlayListe = LAYER_CATS.map(cat => {
    const layers = OPEN_LAYERS.filter(l => l.cat === cat.id)
    return (
      <div key={cat.id} style={{ marginBottom: 10 }}>
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: cat.color, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '4px 8px 5px' }}>{cat.label}</div>
        {layers.map(layer => {
          const on = activeLayers.has(layer.id)
          return (
            <div key={layer.id} style={{ marginBottom: 2 }}>
              <button onClick={() => toggleLayer(layer.id)} aria-pressed={on} data-test={`ebene-${layer.id}`}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 10px', borderRadius: 6, border: `1px solid ${on ? layer.color + '60' : BORDER}`, background: on ? layer.color + '15' : 'transparent', color: on ? layer.color : MUTED, cursor: 'pointer', fontSize: 12, width: '100%', textAlign: 'left' }}>
                <div style={{ width: 8, height: 8, borderRadius: 2, background: layer.color, flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{layer.label}</span>
                {layer.region && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, opacity: 0.55, flexShrink: 0 }}>{layer.region}</span>}
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: on && layerIssues[layer.id] ? 'var(--luma-warn)' : undefined }}>
                  {on ? (layerIssues[layer.id] ? 'FEHLER' : 'AN') : 'AUS'}
                </span>
              </button>
              {on && layerIssues[layer.id] && (
                <div style={{ fontSize: 10, color: 'var(--luma-warn)', padding: '3px 10px 4px 25px', lineHeight: 1.4 }}>
                  Der Dienst liefert gerade keine Kacheln{layer.minZoom ? ` — evtl. zu weit herausgezoomt (ab Stufe ${layer.minZoom} sichtbar)` : ''}.
                </div>
              )}
              {on && layer.desc && (
                <div style={{ fontSize: 10, color: MUTED, padding: '3px 10px 4px 25px', lineHeight: 1.4 }}>{layer.desc}</div>
              )}
              {on && layer.id !== 'sonnen_heatmap' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 10px 4px 25px' }}>
                  <input type="range" min={10} max={100} step={5} value={Math.round(deckkraftVon(layer) * 100)}
                    onChange={e => setEbenenDeckkraft(prev => ({ ...prev, [layer.id]: Number(e.target.value) / 100 }))}
                    aria-label={`Deckkraft ${layer.label}`} data-test={`deckkraft-${layer.id}`}
                    style={{ flex: 1, accentColor: layer.color }} />
                  <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, width: 30, textAlign: 'right' }}>{Math.round(deckkraftVon(layer) * 100)} %</span>
                </div>
              )}
              {/* Sonnen-Heatmap: Jahreszeiten-Umschalter + Legende */}
              {on && layer.id === 'sonnen_heatmap' && (
                <div style={{ padding: '2px 10px 8px 25px' }}>
                  <div style={{ display: 'flex', gap: 3, marginBottom: 7, flexWrap: 'wrap' }}>
                    {[['fruehling', 'Frühling 21.3.'], ['sommer', 'Sommer 21.6.'], ['herbst', 'Herbst 23.9.'], ['winter', 'Winter 21.12.']].map(([k, l]) => (
                      <button key={k} onClick={() => setHeatmapSeason(k)}
                        style={{ padding: '3px 7px', borderRadius: 8, border: `1px solid ${heatmapSeason === k ? '#F4C52F60' : BORDER}`, background: heatmapSeason === k ? '#F4C52F15' : 'transparent', color: heatmapSeason === k ? '#F4C52F' : MUTED, cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif" }}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div style={{ height: 8, borderRadius: 4, background: 'linear-gradient(to right, rgb(23,42,84) 0%, rgb(43,92,138) 25%, rgb(56,140,118) 45%, rgb(124,179,66) 65%, rgb(222,200,49) 82%, rgb(255,236,120) 100%)' }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, marginTop: 3 }}>
                    <span>0 h Sonne</span>
                    <span>{heatmapMax ? `${heatmapMax} h Tageslänge` : 'volle Sonne'}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  })

  // ── Sidebar ────────────────────────────────────────────────────────────────
  // Objektsuche + Typfilter — Seitenleiste und Objekte-Panel (BIOME-Schale)
  const objektFilter = (
    <div style={{ padding: '10px 10px 6px', borderBottom: `1px solid ${BORDER}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 10px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'rgba(255,255,255,0.03)', marginBottom: 7 }}>
        <Search size={12} color={MUTED} />
        <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
          placeholder="Bäume, Beete, Flächen suchen…"
          style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: FG, fontSize: 12, fontFamily: "'Geist', sans-serif" }} />
        {searchQuery && <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: MUTED, cursor: 'pointer', padding: 0, display: 'flex' }}><X size={11} /></button>}
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <button onClick={() => setTypeFilter(null)}
          style={{ padding: '3px 8px', borderRadius: 10, border: `1px solid ${!typeFilter ? `color-mix(in srgb, ${A} 40%, transparent)` : BORDER}`, background: !typeFilter ? A14 : 'transparent', color: !typeFilter ? A : MUTED, cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif" }}>
          Alle
        </button>
        {FEATURE_MODES.map(m => (
          <button key={m.id} onClick={() => setTypeFilter(typeFilter === m.id ? null : m.id)}
            style={{ padding: '3px 8px', borderRadius: 10, border: `1px solid ${typeFilter === m.id ? m.color+'60' : BORDER}`, background: typeFilter === m.id ? m.color+'15' : 'transparent', color: typeFilter === m.id ? m.color : MUTED, cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif" }}>
            <ModeIcon id={m.id} size={11} /> {m.label}
          </button>
        ))}
      </div>
    </div>
  )

  // Projektordner mit Objekten und Erfassen-Knöpfen (Drohnenbild, Orthomosaik …)
  // — Seitenleiste und Objekte-Panel. In /biome ist die Seitenleiste aus; vorher
  // waren Projektliste und Luftbild-Upload dort gar nicht erreichbar.
  const projektListe = (
    <>
        {/* Project folders */}
        <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '10px 8px 6px' }}>Projekte</div>
        {clientGroups.map(group => {
          const isExpanded = expandedClients.has(group.id)
          return (
            <div key={group.id} style={{ marginBottom: 2 }}>
              <button onClick={() => toggleClientFolder(group.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '7px 8px', borderRadius: 6, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                {isExpanded ? <ChevronDown size={12} color={MUTED} /> : <ChevronRight size={12} color={MUTED} />}
                {isExpanded ? <FolderOpen size={13} color={group.color} /> : <Folder size={13} color={group.color} />}
                <span style={{ fontSize: 12, fontWeight: 600, color: FG, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.name}</span>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{group.projects.length}</span>
              </button>
    
              {isExpanded && group.projects.map(p => {
                const pJobs = jobsByProject[p.id] || []
                const isActive = activeProject === p.id
                const color = projectColor(p, p._idx)
                const hidden = hiddenProjects.has(p.id)
                const pFeatures = featuresByProject[p.id] || []
                const allFeatures = mapFeatures.filter(f => f.project_id === p.id)
                return (
                  <div key={p.id} style={{ paddingLeft: 16 }}>
                    {/* Project row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button onClick={() => focusProject(p)} style={{
                        flex: 1, display: 'flex', alignItems: 'center', gap: 7, padding: '7px 8px', borderRadius: 6,
                        border: `1px solid ${isActive ? color + '55' : 'transparent'}`,
                        background: isActive ? color + '18' : 'transparent', cursor: 'pointer', textAlign: 'left', minWidth: 0,
                      }}>
                        <div style={{ width: 9, height: 9, borderRadius: '50%', background: color, flexShrink: 0, opacity: hidden ? 0.3 : 1 }} />
                        <span style={{ fontSize: 12, color: hidden ? MUTED : FG, fontWeight: isActive ? 600 : 400, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                        {pJobs.length > 0 && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: '#F4C52F', background: '#F4C52F18', padding: '1px 4px', borderRadius: 6, flexShrink: 0 }}>{pJobs.length}</span>}
                        {allFeatures.length > 0 && <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color, background: color+'18', padding: '1px 4px', borderRadius: 6, flexShrink: 0 }}>{allFeatures.length}</span>}
                      </button>
                      <button onClick={() => toggleProjectVisibility(p.id)}
                        style={{ width: 24, height: 24, borderRadius: 4, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {hidden ? <EyeOff size={11} /> : <Eye size={11} />}
                      </button>
                    </div>
    
                    {/* Feature list under project */}
                    {isActive && (
                      <div style={{ paddingLeft: 16 }}>
                        {pFeatures.map(feat => {
                          const isDrone = feat.feature_type === 'drone_image'
                          const isOrtho = feat.feature_type === 'ortho_tiles'
                          const isOverlay = isDrone || isOrtho
                          const modeInfo = FEATURE_MODES.find(m => m.id === feat.feature_type) || {}
                          const featHidden = hiddenFeatures.has(feat.id)
                          const currentOpacity = droneOpacity[feat.id] ?? feat.properties?.opacity ?? 0.8
                          const linkedPlanCount = (plansByFeature[feat.id] || []).length
                          const isSelected = panelFeatureId === feat.id
                          return (
                            <div key={feat.id} style={{ marginBottom: isOverlay ? 6 : 1 }}>
                              <div data-featrow={feat.id} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                <div className="lu-option"
                                  onClick={() => {
                                    if (isOverlay) {
                                      const ll = featureLatLng(feat)
                                      if (ll) setFlyTarget(ll)
                                    } else {
                                      openFeature(feat, { fly: true })
                                    }
                                    if (isMobile) setSidebarOpen(false)
                                  }}
                                  style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 5, padding: '7px 5px', borderRadius: 5, fontSize: 11, minWidth: 0, color: featHidden ? MUTED : FG, opacity: featHidden ? 0.45 : 1, cursor: 'pointer', background: isSelected ? `color-mix(in srgb, ${color} 16%, transparent)` : 'transparent', border: `1px solid ${isSelected ? `color-mix(in srgb, ${color} 45%, transparent)` : 'transparent'}` }}>
                                  <span style={{ fontSize: 10, flexShrink: 0 }}>{isDrone ? <Image size={11} /> : isOrtho ? <MapIcon size={11} /> : <ModeIcon id={modeInfo.id} size={11} color={modeInfo.color} />}</span>
                                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {feat.label || modeInfo.label || feat.feature_type}
                                    {feat.properties?.baumnummer ? <span style={{ color: MUTED, marginLeft: 4, fontFamily: "'Geist Mono', monospace", fontSize: 9 }}>#{feat.properties.baumnummer}</span> : null}
                                  </span>
                                  {linkedPlanCount > 0 && (
                                    <span title={`${linkedPlanCount} Pflanzplan/-pläne in Florales™`}
                                      style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: '#80B164', background: '#80B16418', border: '1px solid #80B16440', padding: '0 4px', borderRadius: 6, flexShrink: 0 }}>
                                      <Sprout size={8} style={{ verticalAlign: '-1px' }} />{linkedPlanCount}
                                    </span>
                                  )}
                                </div>
                                <button onClick={() => toggleFeature(feat.id)} title={featHidden ? 'Einblenden' : 'Ausblenden'}
                                  style={{ width: 30, height: 30, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                  {featHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                                </button>
                                {canCapture && !isOverlay && (
                                  <button onClick={() => openEditForm(feat)} title="Bearbeiten"
                                    style={{ width: 30, height: 30, borderRadius: 6, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <Pencil size={12} />
                                  </button>
                                )}
                                {/* Löschen bewusst abgesetzt — saß direkt neben „Ausblenden" */}
                                {isAdmin && (
                                  <button onClick={() => deleteFeature(feat.id)} title="Löschen"
                                    style={{ width: 30, height: 30, marginLeft: 6, borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                              {/* Opacity slider for overlays (Drohnenbild + Orthomosaik) */}
                              {isOverlay && !featHidden && (
                                <div style={{ paddingLeft: 20, paddingRight: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                                  <SlidersHorizontal size={9} color={MUTED} />
                                  <input type="range" min="0.05" max="1" step="0.05"
                                    value={currentOpacity}
                                    onChange={e => setDroneOpacity(prev => ({ ...prev, [feat.id]: +e.target.value }))}
                                    style={{ flex: 1, accentColor: isOrtho ? '#7FB2F2' : '#865ECF', height: 3 }} />
                                  <span style={{ fontSize: 9, color: MUTED, fontFamily: "'Geist Mono', monospace", minWidth: 24 }}>{Math.round(currentOpacity * 100)}%</span>
                                </div>
                              )}
                            </div>
                          )
                        })}
    
                        {/* Sensoren des Projekts (📡, klick → hinfliegen, Link → Sensorseite) */}
                        {(sensorsByProject[p.id] || []).map(s => {
                          const sColor = s.status === 'critical' ? 'var(--luma-danger)' : s.status === 'warning' ? 'var(--luma-warn)' : '#7FB2F2'
                          return (
                            <div key={`sensor-${s.id}`} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <div className="lu-option"
                                onClick={() => {
                                  if (s.lat && s.lng) { setFlyTarget([s.lat, s.lng]); if (isMobile) setSidebarOpen(false) }
                                  else navigate(`/sensors/${s.id}`)
                                }}
                                style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 5, padding: '7px 5px', borderRadius: 5, fontSize: 11, minWidth: 0, color: FG, cursor: 'pointer' }}>
                                <Radio size={11} style={{ flexShrink: 0 }} />
                                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: s.value == null ? MUTED : sColor, flexShrink: 0 }}>{s.value == null ? '—' : `${s.value}${s.unit}`}</span>
                              </div>
                              <button onClick={() => navigate(`/sensors/${s.id}`)} title="Sensorseite öffnen"
                                style={{ width: 20, height: 20, borderRadius: 4, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <ExternalLink size={10} />
                              </button>
                            </div>
                          )
                        })}
    
                        {/* Draw mode selector */}
                        {canCapture && !drawMode && (
                          <div style={{ marginTop: 4, marginBottom: 6 }}>
                            <div style={{ fontSize: 9, color: MUTED, fontFamily: "'Geist Mono', monospace", textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 4 }}>Erfassen</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                              {FEATURE_MODES.map(m => (
                                <button key={m.id} onClick={() => startDraw(p, m.id)}
                                  style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 7px', borderRadius: 5, border: `1px solid ${m.color}40`, background: m.color+'12', color: m.color, cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
                                  <ModeIcon id={m.id} size={11} /> {m.label}
                                </button>
                              ))}
                              <button onClick={() => startDraw(p, 'sensor')}
                                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 7px', borderRadius: 5, border: '1px solid #7FB2F240', background: '#7FB2F212', color: '#7FB2F2', cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
                                <Radio size={11} style={{ verticalAlign: '-2px' }} /> Sensor
                              </button>
                              <button onClick={() => setDroneModal(p)}
                                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 7px', borderRadius: 5, border: '1px solid #865ECF40', background: '#865ECF12', color: '#865ECF', cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
                                <Image size={11} style={{ verticalAlign: '-2px' }} /> Drohnenbild
                              </button>
                              <button onClick={() => setOrthoModal(p)}
                                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 7px', borderRadius: 5, border: '1px solid #7FB2F240', background: '#7FB2F212', color: '#7FB2F2', cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
                                <MapIcon size={11} style={{ verticalAlign: '-2px' }} /> Orthomosaik
                              </button>
                              <button onClick={() => setOfflineProjekt(p)} data-test="offline-knopf" title="Kartenkacheln dieses Gebiets für die Arbeit ohne Netz speichern"
                                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 7px', borderRadius: 5, border: '1px solid #276F7C40', background: '#276F7C12', color: '#A0C2E8', cursor: 'pointer', fontSize: 10, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap' }}>
                                Offline
                              </button>
                            </div>
                          </div>
                        )}
    
                        {/* Upcoming jobs */}
                        {pJobs.length > 0 && (
                          <div style={{ marginBottom: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                            {pJobs.map(j => {
                              const jtype = JOB_TYPES.find(t => t.id === j.job_type)
                              return (
                                <div key={j.id} style={{ fontSize: 10, color: MUTED, display: 'flex', gap: 5, alignItems: 'center' }}>
                                  <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: jtype?.color || MUTED, flexShrink: 0 }}>{j.date.slice(5)}</span>
                                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.title}</span>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
    </>
  )

  const sidebarContent = (
    <div style={{ width: isMobile ? '100%' : 268, background: SURFACE, borderRight: isMobile ? 'none' : `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%' }}>
      <div style={{ padding: '16px 14px 12px', borderBottom: `1px solid ${BORDER}` }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: A, letterSpacing: '0.15em', textTransform: 'uppercase', flex: 1 }}>
            BIOME™{location.pathname === '/earth' ? ' EARTH' : ''}
          </div>
          {!isMobile && location.pathname !== '/earth' && (
            <button onClick={() => window.open('/earth', 'biome_earth', 'popup=yes,width=1500,height=950')}
              title="BIOME Earth — als eigenes Fenster öffnen" aria-label="BIOME Earth öffnen"
              style={{ width: 26, height: 26, borderRadius: 7, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <ExternalLink size={12} />
            </button>
          )}
          {isMobile && (
            <button onClick={() => setSidebarOpen(false)} aria-label="Seitenleiste schließen"
              style={{ width: 30, height: 30, borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <X size={15} />
            </button>
          )}
        </div>

        {/* Grundkarte und Overlays stehen nur im Ebenen-Panel: die Seitenleiste
            gehört den Projekten und Objekten. Vorher standen hier zwölf Grundkarten
            und 16 Overlays vor der Projektliste. */}

        <button onClick={() => setShowJobs(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 10px', borderRadius: 6, border: `1px solid ${showJobs ? `color-mix(in srgb, ${A} 31%, transparent)` : BORDER}`, background: showJobs ? A14 : 'transparent', color: showJobs ? A : MUTED, cursor: 'pointer', fontSize: 12, width: '100%' }}>
          <div style={{ width: 8, height: 8, borderRadius: 2, background: '#EBA22C' }} />
          Einsätze (14 Tage)
          <span style={{ marginLeft: 'auto', fontFamily: "'Geist Mono', monospace", fontSize: 10 }}>{upcomingJobs.length}</span>
        </button>

        <button onClick={() => setShowTasks(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 10px', borderRadius: 6, border: `1px solid ${showTasks ? `color-mix(in srgb, ${A} 31%, transparent)` : BORDER}`, background: showTasks ? A14 : 'transparent', color: showTasks ? A : MUTED, cursor: 'pointer', fontSize: 12, width: '100%', marginTop: 6 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#9E6ED2' }} />
          Aufgaben mit Ort
          <span style={{ marginLeft: 'auto', fontFamily: "'Geist Mono', monospace", fontSize: 10 }}>{mappableTasks.length}</span>
        </button>
      </div>

      {objektFilter}

      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 8px' }}>


        {projektListe}
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', position: 'relative' }}>
      {!isMobile && !ohneSeitenleiste && sidebarContent}

      <div ref={kartenRahmen} style={{ flex: 1, position: 'relative', minWidth: 0 }}>
        <style>{`
          .leaflet-popup-content-wrapper { background: var(--luma-surface) !important; border: 1px solid var(--luma-border) !important; border-radius: 8px !important; box-shadow: 0 8px 24px rgba(0,0,0,0.25) !important; color: var(--luma-fg) !important; }
          .leaflet-popup-tip { background: var(--luma-surface) !important; }
          .leaflet-popup-content { margin: 10px 14px !important; }
          ${drawMode ? '.leaflet-marker-icon:not(.marker-icon) { pointer-events: none !important; }' : ''}
          @media (pointer: coarse) { [data-karten-leiste] button { min-height: 44px; min-width: 44px; justify-content: center; } [data-karten-leiste] select { min-height: 44px; } }
          .leaflet-container { background: var(--luma-surface-2); font-family: 'Geist', sans-serif; }
          .leaflet-control-attribution { background: rgba(0,0,0,0.5) !important; color: rgba(255,255,255,0.55) !important; font-size: 9px !important; }
          .leaflet-control-attribution a { color: rgba(255,255,255,0.8) !important; }
          .leaflet-control-zoom { border: 1px solid var(--luma-border) !important; box-shadow: 0 2px 10px rgba(0,0,0,0.18) !important; }
          .leaflet-control-zoom a { background: var(--luma-surface) !important; border-color: var(--luma-border) !important; color: var(--luma-fg) !important; }
          .leaflet-control-zoom a:hover { background: var(--luma-surface-2) !important; }
          .leaflet-pm-toolbar .leaflet-pm-icon { filter: invert(1) brightness(0.75); }
          .leaflet-pm-toolbar { background: #1C2430 !important; border: 1px solid rgba(255,255,255,0.12) !important; border-radius: 8px !important; overflow: hidden; }
          .leaflet-pm-toolbar .leaflet-pm-actions a, .button-container .leaflet-pm-action { background: #1C2430 !important; border-color: rgba(255,255,255,0.1) !important; color: #EEF3F6 !important; }
          .button-container { background: #1C2430 !important; border-color: rgba(255,255,255,0.12) !important; }
          .button-container button { background: #1C2430 !important; border-color: rgba(255,255,255,0.12) !important; color: #EEF3F6 !important; }
          .button-container button:hover { background: rgba(9,190,96,0.18) !important; }
          .button-container button.active { background: rgba(9,190,96,0.22) !important; border-color: rgba(9,190,96,0.5) !important; }
        `}</style>

        <MapContainer center={startAusschnitt ? [startAusschnitt.lat, startAusschnitt.lng] : [52.515, 13.405]} zoom={startAusschnitt?.zoom ?? 11} maxZoom={22} style={{ width: '100%', height: '100%' }} zoomControl={false}>
          <AusschnittMerken />
          {/* Zoom unten rechts: oben links lag er unter der Werkzeugleiste. */}
          <ZoomControl position="bottomright" />
          {tile.wms
            // crossOrigin bei den vorab ladbaren Quellen (alle senden CORS): so landen
            // die Kacheln als normale statt als opake Antwort im Cache — Chrome
            // rechnet opake Antworten mit ~7 MB je Kachel auf das Speicherkontingent.
            ? <WMSTileLayer key={tileLayer} url={tile.url} layers={tile.layers} format={tile.format} attribution={tile.attribution} maxNativeZoom={tile.maxNativeZoom} maxZoom={tile.maxZoom} crossOrigin={OFFLINE_ERLAUBT.has(tileLayer) ? 'anonymous' : undefined} />
            : <TileLayer key={tileLayer} url={tile.url} attribution={tile.attribution} maxNativeZoom={tile.maxNativeZoom} maxZoom={tile.maxZoom} crossOrigin={OFFLINE_ERLAUBT.has(tileLayer) ? 'anonymous' : undefined} />
          }

          {/* Zweite Grundkarte, halbtransparent über der ersten (zIndex 150:
              über der Grundkarte, unter den Fach-Overlays mit 210). */}
          {ueberblend && TILES[ueberblend] && (() => {
            const t = TILES[ueberblend]
            return t.wms
              ? <WMSTileLayer key={`ueber-${ueberblend}`} url={t.url} layers={t.layers} format={t.format} attribution={t.attribution} opacity={ueberblendDeckkraft} zIndex={150} maxNativeZoom={t.maxNativeZoom} maxZoom={t.maxZoom} />
              : <TileLayer key={`ueber-${ueberblend}`} url={t.url} attribution={t.attribution} opacity={ueberblendDeckkraft} zIndex={150} maxNativeZoom={t.maxNativeZoom} maxZoom={t.maxZoom} />
          })()}

          {/* Overlays aus normalen Kacheldiensten (z. B. Beschriftung) */}
          {OPEN_LAYERS.filter(l => l.tiles && activeLayers.has(l.id)).map(layer => (
            <TileLayer key={layer.id} url={layer.tiles.url} attribution={layer.tiles.attribution || ''} opacity={deckkraftVon(layer)}
              zIndex={260} maxZoom={22} maxNativeZoom={layer.tiles.maxNativeZoom || 19} />
          ))}

          {/* Open data WMS layers.
              zIndex 210: immer über der Basiskarte (sonst verdeckt ein Basiskarten-
              Wechsel die Overlays). maxZoom 22 + maxNativeZoom 19: Leaflet-WMS stoppt
              sonst bei Zoom 18 und die Ebene verschwindet beim Heranzoomen. */}
          {OPEN_LAYERS.filter(l => l.wms && activeLayers.has(l.id)).map(layer => (
            <WMSTileLayer key={layer.id} url={layer.wms.url} layers={layer.wms.layers}
              format={layer.wms.format} transparent={layer.wms.transparent} opacity={deckkraftVon(layer)}
              version={layer.wms.version || '1.3.0'} attribution={layer.wms.attribution || ''}
              zIndex={210} maxZoom={22} maxNativeZoom={19} minZoom={layer.minZoom || 0}
              eventHandlers={{
                tileerror: () => setLayerIssues(prev => (prev[layer.id] ? prev : { ...prev, [layer.id]: true })),
                load: () => setLayerIssues(prev => (prev[layer.id] ? { ...prev, [layer.id]: false } : prev)),
              }} />
          ))}

          {/* Sonnen-Heatmaps: vorberechnete Raster (scripts/solar-heatmap.mjs)
              je Projektgebiet, aus LoD2-Dachmodell + Baumkataster */}
          {activeLayers.has('sonnen_heatmap') && lod2Index.filter(e => (e.heatmaps?.[heatmapSeason] || e.heatmap) && e.bounds).map(e => (
            <ImageOverlay key={`heat-${e.name}-${heatmapSeason}`} url={`/lod2/${e.heatmaps?.[heatmapSeason] || e.heatmap}`}
              bounds={[[e.bounds[0], e.bounds[1]], [e.bounds[2], e.bounds[3]]]}
              opacity={0.78} zIndex={230} />
          ))}

          {flyTarget && <FlyTo center={flyTarget} />}
          <ViewTracker viewRef={viewRef} />
          <StatusMelder grundkarte={statusGrundkarte} overlays={statusOverlays} />
          <GroesseNachfuehren />
          <VergleichsClip vergleich={vergleichAktiv} elemente={luftbildElemente} />

          {/* Eigener Standort (GPS) */}
          <UserLocation userPos={userPos} />

          {/* Suchtreffer-Pin (Adresse) */}
          {searchPin && (
            <Marker position={[searchPin.lat, searchPin.lng]} icon={makeSearchPinIcon()} zIndexOffset={1100}>
              <Popup>
                <div style={{ fontFamily: "'Geist', sans-serif", minWidth: 160 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: FG, marginBottom: 3 }}>{searchPin.label}</div>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginBottom: 6 }}>
                    {searchPin.lat.toFixed(6)}, {searchPin.lng.toFixed(6)}
                  </div>
                  <button onClick={() => setSearchPin(null)}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 5, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: MUTED, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif", width: '100%', justifyContent: 'center' }}>
                    <X size={11} /> Pin entfernen
                  </button>
                </div>
              </Popup>
            </Marker>
          )}

          {/* Vorschau: gerade gesetzter, noch ungespeicherter Punkt */}
          {drawMode && pendingGeometry?.type === 'Point' && (
            <Marker position={[pendingGeometry.coordinates[1], pendingGeometry.coordinates[0]]}
              icon={drawMode === 'sensor' ? makeSensorIcon('#7FB2F2', 24) : makeTreeIcon('#80B164', 24)} zIndexOffset={900} />
          )}

          {/* Vorschau: gerade gezeichnete Fläche oder Linie bleibt sichtbar, solange das Formular offen ist */}
          {drawMode && pendingGeometry && pendingGeometry.type !== 'Point' && (
            <GeoJSON key={JSON.stringify(pendingGeometry).length + ':' + JSON.stringify(pendingGeometry.coordinates?.[0]?.[0] || pendingGeometry.coordinates?.[0])}
              data={{ type: 'Feature', geometry: pendingGeometry }} interactive={false}
              style={{ color: FEATURE_MODES.find(m => m.id === drawMode)?.color || A, weight: 3, dashArray: '6 5', fillOpacity: 0.18 }} />
          )}

          {/* Bestandsbäume aus dem Datenkern: nur lesbar, Klick öffnet den Baum rechts */}
          {bestand?.length > 0 && <AufBestand punkte={bestand} />}
          {(bestand || []).map(b => {
            const gewaehlt = bestandGewaehlt === b.id
            return (
              <CircleMarker key={'bestand-' + b.id} center={[b.lat, b.lng]} radius={gewaehlt ? 10 : 7}
                pathOptions={{ color: gewaehlt ? '#F6CB2F' : '#F2EDE1', weight: gewaehlt ? 3 : 2, fillColor: '#1F3D2E', fillOpacity: 0.95 }}
                eventHandlers={{ click: () => aufBestand?.(b.id) }}>
                <Tooltip direction="top" offset={[0, -6]}>{b.nummer}{b.art ? ' · ' + b.art : ''}</Tooltip>
              </CircleMarker>
            )
          })}

          {/* Drone image overlays */}
          {mapFeatures.filter(f => f.feature_type === 'drone_image' && zeigeLuftbild(f) && f.properties?.image_url && f.geometry).map(feat => {
            const opacity = vergleichAktiv ? 1 : droneOpacity[feat.id] ?? feat.properties?.opacity ?? 0.8
            return (
              <DrohnenBildEbene key={feat.id} url={feat.properties.image_url} ecken={bildEcken(feat)} opacity={opacity}
                aufElement={el => { if (el) luftbildElemente.current.set(feat.id, () => el); else luftbildElemente.current.delete(feat.id) }} />
            )
          })}

          {/* Hochauflösende Orthomosaik-Kachelebenen (XYZ), auf die Fläche geclippt */}
          {mapFeatures.filter(f => f.feature_type === 'ortho_tiles' && zeigeLuftbild(f) && f.properties?.tiles_url && f.geometry).map(feat => {
            const coords = feat.geometry.coordinates[0]
            const lngs = coords.map(c => c[0])
            const lats = coords.map(c => c[1])
            const south = Math.min(...lats), north = Math.max(...lats)
            const west = Math.min(...lngs), east = Math.max(...lngs)
            const opacity = vergleichAktiv ? 1 : droneOpacity[feat.id] ?? feat.properties?.opacity ?? 0.9
            const p = feat.properties
            return (
              <TileLayer
                key={feat.id}
                ref={l => { if (l) luftbildElemente.current.set(feat.id, () => l.getContainer()); else luftbildElemente.current.delete(feat.id) }}
                url={p.tiles_url}
                bounds={[[south, west], [north, east]]}
                opacity={opacity}
                minZoom={p.minZoom || 0}
                maxNativeZoom={p.maxZoom || 22}
                maxZoom={22}
                tms={!!p.tms}
                crossOrigin="anonymous"
                zIndex={350}
              />
            )
          })}

          {/* map_features rendering */}
          {mapFeatures.map(feat => {
            if (feat.feature_type === 'drone_image' || feat.feature_type === 'ortho_tiles') return null
            if (hiddenProjects.has(feat.project_id) || hiddenFeatures.has(feat.id)) return null
            if (!passtZumFilter(feat)) return null

            const color = projectColorById[feat.project_id] || A
            const geom = feat.geometry
            if (!geom) return null

            if (geom.type === 'Point') {
              const [lng, lat] = geom.coordinates
              const isTree = feat.feature_type === 'tree'
              const gewaehlt = panelFeatureId === feat.id
              const icon = isTree ? makeTreeIcon(color, 20, gewaehlt) : makePin(color, 14, gewaehlt)
              const canDrag = editMode && darfAendern(feat)
              return (
                <Marker key={feat.id} position={[lat, lng]} icon={icon} draggable={canDrag}
                  eventHandlers={{
                    dragend: e => {
                      const ll = e.target.getLatLng()
                      merkeGeometrie(feat.id)
                      updateMapFeature(feat.id, {
                        geometry: { type: 'Point', coordinates: [ll.lng, ll.lat] },
                        properties: withoutAnalysen(feat.id),
                      })
                    },
                    // Klick öffnet das Detailpanel + wählt das Projekt im Ordner aus
                    click: () => { if (!editModeRef.current && !drawModeRef.current) openFeature(feat) },
                  }} />
              )
            }

            // Polygon / LineString / etc.
            const isLine = geom.type === 'LineString' || geom.type === 'MultiLineString'
            return (
              // Schlüssel mit Änderungszeit: nach Rückgängig zeigt die Karte wieder die alte Form
              <GeoJSON key={`${feat.id}:${feat.updated_at || ''}`} data={{ type: 'Feature', geometry: geom }}
                style={{ color, weight: panelFeatureId === feat.id ? 4.5 : 2.5, fillColor: color, fillOpacity: isLine ? 0 : panelFeatureId === feat.id ? 0.3 : 0.18 }}
                onEachFeature={(_, layer) => {
                  // Für den Bearbeiten-Modus registrieren & Änderungen speichern
                  featureLayers.current.set(feat.id, layer)
                  layer.on('pm:edit', () => saveEditedGeometry(feat.id, layer))
                  const griffeAn = () => { if (editModeRef.current && darfAendernRef.current(feat)) { try { layer.pm?.enable({ allowSelfIntersection: true }) } catch { /* Ebene ohne Griffe */ } } }
                  layer.on('add', griffeAn)
                  layer.on('remove', () => { if (featureLayers.current.get(feat.id) === layer) featureLayers.current.delete(feat.id) })
                  griffeAn()
                  layer.on('click', (e) => {
                    if (editModeRef.current) return  // im Bearbeiten-Modus nicht öffnen
                    if (drawModeRef.current) return  // Klick an das Zeichenwerkzeug durchreichen
                    L.DomEvent.stopPropagation(e)
                    // Detailpanel öffnen + Projekt im Ordner auswählen (Maße zeigt das Panel)
                    openFeature(feat)
                  })
                  layer.on('mouseover', () => layer.setStyle({ weight: 3.5, fillOpacity: isLine ? 0 : 0.28 }))
                  layer.on('mouseout', () => { const an = panelFeatureIdRef.current === feat.id; layer.setStyle({ weight: an ? 4.5 : 2.5, fillOpacity: isLine ? 0 : an ? 0.3 : 0.18 }) })
                }}
              />
            )
          })}

          {/* Sensor-Marker (📡): echte Sensoren mit GPS, Klick → Wert + Sensorseite */}
          {visibleSensors.filter(s => s.lat && s.lng).map(s => {
            const sColor = sensorColor(s)
            const proj = projects.find(p => p.id === s.project_id)
            return (
              <Marker key={`sensor-${s.id}`} position={[s.lat, s.lng]} icon={makeSensorIcon(sColor)} zIndexOffset={500}
                // Verlauf erst beim ersten Popup laden, nicht beim Kartenaufbau
                eventHandlers={{ click: () => setSensorHistOn(true) }}>
                <Popup>
                  <div style={{ fontFamily: "'Geist', sans-serif", minWidth: 170 }}>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: sColor, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 3 }}>
                      {SENSOR_TYPE_LABELS[s.type] || s.type}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: FG, marginBottom: 3 }}>{s.name}</div>
                    <div style={{ fontSize: 22, fontWeight: 300, color: sColor, lineHeight: 1.1, marginBottom: 3 }}>
                      {s.value == null
                        ? <span style={{ fontSize: 12, color: MUTED }}>noch keine Messung</span>
                        : <>{s.value}<span style={{ fontSize: 12, color: MUTED }}>{s.unit}</span></>}
                    </div>
                    <SensorSparkRow sensor={s} series={sensorSeries[s.id]} loading={sensorSeriesLoading} />
                    {proj && <div style={{ fontSize: 11, color: MUTED, marginBottom: 2 }}>{proj.name}</div>}
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED }}>{s.lat.toFixed(6)}, {s.lng.toFixed(6)}</div>
                    <button onClick={() => navigate(`/sensors/${s.id}`)}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, padding: '5px 10px', borderRadius: 5, background: sColor + '20', border: `1px solid ${sColor}50`, color: sColor, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif", width: '100%', justifyContent: 'center' }}>
                      <ExternalLink size={11} /> Sensorseite
                    </button>
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {/* Project location markers */}
          {mappableProjects.map((p, i) => {
            if (hiddenProjects.has(p.id)) return null
            const color = projectColorById[p.id] || projectColor(p, i)
            const isActive = activeProject === p.id
            return (
              <Marker key={p.id} position={[p.lat, p.lng]} icon={makePin(color, isActive ? 20 : 14)}>
                <Popup>
                  <div style={{ fontFamily: "'Geist', sans-serif" }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: FG, marginBottom: 3 }}>{p.name}</div>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color, marginBottom: 4 }}>{p.client}</div>
                    <div style={{ fontSize: 11, color: MUTED, marginBottom: 4 }}>{p.location}</div>
                    {mapFeatures.filter(f => f.project_id === p.id).length > 0 && (
                      <div style={{ fontSize: 10, color, fontFamily: "'Geist Mono', monospace" }}>
                        {mapFeatures.filter(f => f.project_id === p.id).length} Objekte kartiert
                      </div>
                    )}
                    {(jobsByProject[p.id] || []).length > 0 && (
                      <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: 11, color: '#EBA22C' }}>
                        {jobsByProject[p.id].length} Einsatz{jobsByProject[p.id].length > 1 ? 'e' : ''} (14 Tage)
                      </div>
                    )}
                    <button onClick={() => navigate(`/projects/${p.id}`)}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, padding: '5px 10px', borderRadius: 5, background: color + '20', border: `1px solid ${color}50`, color, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif", width: '100%', justifyContent: 'center' }}>
                      <ExternalLink size={11} /> Projektseite
                    </button>
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {/* Einsätze: ein Marker je Projekt mit Liste — vorher lagen mehrere
              Einsätze eines Projekts exakt übereinander, nur der oberste war antippbar */}
          {showJobs && Object.values(upcomingJobs.reduce((nachProjekt, j) => {
            (nachProjekt[j.project_id] = nachProjekt[j.project_id] || []).push(j)
            return nachProjekt
          }, {})).map(liste => {
            const proj = projects.find(p => p.id === liste[0].project_id)
            if (!proj?.lat) return null
            const sortiert = [...liste].sort((x, y) => String(x.date).localeCompare(String(y.date)))
            const ersteFarbe = JOB_TYPES.find(t => t.id === sortiert[0].job_type)?.color || '#EBA22C'
            const offset = 0.0006
            return (
              <Marker key={`jobs-${proj.id}`} position={[proj.lat + offset, proj.lng + offset]} icon={makePin(ersteFarbe, sortiert.length > 1 ? 14 : 10)}>
                <Popup>
                  <div style={{ fontFamily: "'Geist', sans-serif", minWidth: 170 }}>
                    <div style={{ fontSize: 11, color: MUTED, marginBottom: 5 }}>{proj.name}{sortiert.length > 1 ? ` · ${sortiert.length} Einsätze` : ''}</div>
                    {sortiert.map(j => {
                      const jtype = JOB_TYPES.find(t => t.id === j.job_type)
                      const color = jtype?.color || '#EBA22C'
                      return (
                        <div key={j.id} style={{ padding: '4px 0', borderTop: `1px solid ${BORDER}` }}>
                          <div style={{ fontWeight: 500, fontSize: 12, color: FG, marginBottom: 2 }}>{j.title}</div>
                          <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color }}>{j.date} · {jtype?.label || j.job_type}</div>
                          {(j.assigned_users || []).length > 0 && (
                            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                              {(j.assigned_users || []).map(uid => {
                                const u = findPerson(uid)
                                return u ? (
                                  <Avatar key={uid} title={u.name} initials={u.initials} color={u.color} size={18} src={avatarFor(u.id)} />
                                ) : null
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {/* Task markers (Aufgaben mit Ort) */}
          {showTasks && mappableTasks.map((t, i) => {
            const color = TASK_P[t.priority]?.color || '#9E6ED2'
            const st = TASK_S[t.status]
            const proj = projects.find(p => p.id === t.project_id)
            const owner = t.owner_id ? findPerson(t.owner_id) : null
            const offset = ((i % 5) - 2) * 0.0004
            return (
              <Marker key={`task-${t.id}`} position={[t.lat + offset, t.lng + offset]} icon={makePin(color, 12)}>
                <Popup>
                  <div style={{ fontFamily: "'Geist', sans-serif" }}>
                    <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 3 }}>Aufgabe{st ? ` · ${st.label}` : ''}</div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: FG, marginBottom: 3 }}>{t.title}</div>
                    {proj && <div style={{ fontSize: 11, color: MUTED, marginBottom: 2 }}>{proj.name}</div>}
                    {t.due_date && <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED }}>fällig {t.due_date}</div>}
                    {owner && <div style={{ fontSize: 11, color: MUTED, marginTop: 3 }}>{owner.name}</div>}
                    <button onClick={() => navigate('/tasks')}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, padding: '5px 10px', borderRadius: 5, background: color + '20', border: `1px solid ${color}50`, color, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif", width: '100%', justifyContent: 'center' }}>
                      <ExternalLink size={11} /> Zu den Aufgaben
                    </button>
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {/* Active draw mode */}
          {drawMode && !pendingGeometry && (
            <DrawControl mode={drawMode} onFeatureDrawn={onFeatureDrawn} onCancel={cancelDraw} onLiveMeasure={setLiveMeasure} unten={isMobile ? 84 : 24} />
          )}
        </MapContainer>

        {/* ── Zeichen-Toolbar (schwebend) ── */}
        {!drawMode && (
          <div data-karten-leiste style={{
            position: 'absolute', top: isMobile ? 56 : 12,
            // Bei offenem Detailpanel (Desktop: 330 px rechts) die Toolbar-Mitte
            // mitverschieben, sonst liegt ihr rechtes Ende unter dem Panel
            left: panelSchwebt ? 'calc(50% - 171px)' : '50%',
            transform: 'translateX(-50%)', transition: 'left .18s ease',
            zIndex: 1000, display: 'flex', alignItems: 'center', gap: 4, background: SURFACE,
            border: `1px solid ${BORDER}`, borderRadius: 10, padding: 4,
            boxShadow: '0 2px 14px rgba(0,0,0,0.4)',
            maxWidth: panelSchwebt ? 'calc(100% - 380px)' : 'calc(100% - 24px)',
            // Auf schmalen Karten (Telefon) umbrechen statt seitlich scrollen —
            // sonst lagen Ebenen, Messen, 3D und Standort außerhalb des Bildes.
            flexWrap: 'wrap', justifyContent: 'center',
            width: kartenBreite < 560 ? 'calc(100% - 24px)' : undefined,
          }}>
            {/* Suche: Adresse (OSM-Geocoder), Projekte & Features */}
            <button onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}
              title="Suchen: Adresse, Projekt oder Feature" className="lu-chip"
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px', borderRadius: 7, border: `1px solid ${searchOpen ? `color-mix(in srgb, ${A} 44%, transparent)` : 'transparent'}`, background: searchOpen ? A14 : 'transparent', color: searchOpen ? A : MUTED, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0 }}>
              <Search size={13} />{!kompakt && !searchOpen && 'Suchen'}
            </button>
            {searchOpen && (
              <input autoFocus value={geoQuery} onChange={e => setGeoQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') closeSearch() }}
                placeholder="Adresse, Projekt, Feature…"
                style={{ width: isMobile ? 150 : 240, padding: '6px 8px', borderRadius: 7, border: `1px solid ${BORDER}`, background: 'transparent', color: FG, fontSize: 12, fontFamily: "'Geist', sans-serif", outline: 'none', flexShrink: 0 }} />
            )}
            <div style={{ width: 1, alignSelf: 'stretch', background: BORDER, margin: '2px 2px', flexShrink: 0 }} />
            {/* Erfassen: der eine Hauptknopf. Dahinter Projektwahl und alle
                Objektarten — vorher standen sieben Knöpfe einzeln in der Leiste. */}
            {canCapture && (
              <div data-leistenmenue style={{ position: 'relative', flexShrink: 0 }}>
                <button onClick={() => { setErfassenMenu(v => !v); setMehrMenu(false) }} data-test="erfassen-knopf"
                  title="Erfassen: Baum, Fläche, Beet, Punkt, Linie oder Sensor anlegen" aria-expanded={erfassenMenu}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, border: `1px solid ${A}`, background: A, color: 'var(--luma-on-a)', fontWeight: 600 }}>
                  <Plus size={13} />Erfassen
                </button>
                {erfassenMenu && (
                  <div className="lu-fade-in" data-test="erfassen-menue" style={{ position: 'absolute', top: '100%', left: 0, marginTop: 6, zIndex: 1002, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 6, boxShadow: '0 8px 26px rgba(0,0,0,0.45)', width: 250 }}>
                    <label style={{ display: 'block', fontFamily: "'Geist Mono', monospace", fontSize: 8.5, letterSpacing: '.08em', textTransform: 'uppercase', color: MUTED, padding: '2px 4px 4px' }}>Projekt</label>
                    <select value={drawProjectId || ''} onChange={e => setDrawProjectId(e.target.value || null)}
                      title="Projekt für neue Objekte"
                      style={{ width: '100%', padding: '6px 6px', borderRadius: 6, border: `1px solid ${projectHint ? 'var(--luma-danger)' : BORDER}`, background: 'transparent', color: drawProjectId ? FG : MUTED, fontSize: 12, fontFamily: "'Geist', sans-serif", outline: 'none', marginBottom: 6 }}>
                      <option value="">Aus der Lage bestimmen</option>
                      {[...projects].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    {[...FEATURE_MODES, { id: 'sensor', label: 'Sensor', desc: 'An einer Position anlegen, mit der Sensorseite verknüpft' }].map(m => {
                      const Ic = MODE_ICONS[m.id] || MapPin
                      return (
                        <button key={m.id} onClick={() => { setErfassenMenu(false); startDrawFromToolbar(m.id) }} title={`${m.label} — ${m.desc}`} className="lu-option"
                          style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '7px 8px', borderRadius: 7, border: 'none', background: 'transparent', cursor: 'pointer' }}>
                          <Ic size={15} color={m.color || MUTED} style={{ flexShrink: 0 }} />
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: 'block', fontSize: 12.5, color: FG, fontFamily: "'Geist', sans-serif" }}>{m.label}</span>
                            <span style={{ display: 'block', fontSize: 10.5, color: MUTED, fontFamily: "'Geist', sans-serif" }}>{m.desc}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            {/* Bearbeiten läuft: sichtbar in der Leiste, damit man wieder herausfindet */}
            {canCapture && editMode && (
              <button onClick={() => setEditMode(false)} data-test="bearbeiten-beenden"
                title="Bearbeiten beenden"
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, border: `1px solid color-mix(in srgb, ${A} 44%, transparent)`, background: A14, color: A }}>
                <Move size={13} />Bearbeiten beenden
              </button>
            )}
            {/* Objekte: Projektordner, Objektliste, Drohnenbild/Orthomosaik —
                nur wo die Seitenleiste fehlt (BIOME-Schale am Desktop; am
                Telefon gibt es dafür „☰ Projekte“). */}
            {ohneSeitenleiste && !isMobile && (
              <button onClick={() => setObjektePanel(v => !v)}
                title="Objekte: Projekte, Flächen, Bäume, Luftbilder" className="lu-chip"
                aria-pressed={objektePanel} data-test="objekte-knopf"
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, border: `1px solid ${objektePanel ? `color-mix(in srgb, ${A} 44%, transparent)` : 'transparent'}`, background: objektePanel ? A14 : 'transparent', color: objektePanel ? A : MUTED }}>
                <FolderOpen size={13} />{!kompakt && 'Objekte'}
              </button>
            )}
            {/* Ebenen: Grundkarte + Klima-/Wasser-/Kataster-Overlays */}
            <button onClick={() => { setEbenenPanel(v => !v); setSensorPanel(false) }}
              title="Ebenen: Grundkarte (Luftbild, OpenStreetMap …) und Overlays wählen" className="lu-chip"
              aria-pressed={ebenenPanel} data-test="ebenen-knopf"
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, border: `1px solid ${ebenenPanel ? `color-mix(in srgb, ${A} 44%, transparent)` : 'transparent'}`, background: ebenenPanel ? A14 : 'transparent', color: ebenenPanel ? A : MUTED }}>
              <Layers size={13} />{!kompakt && 'Ebenen'}
              {activeLayers.size > 0 && <Badge color={A}>{activeLayers.size}</Badge>}
            </button>
            {/* Mehr: alles, was man nicht jeden Tag braucht */}
            <div data-leistenmenue style={{ position: 'relative', flexShrink: 0 }}>
              <button onClick={() => { setMehrMenu(v => !v); setErfassenMenu(false) }} data-test="mehr-knopf"
                title="Mehr: Bearbeiten, Messen, Import und Export, Sensoren, 3D-Schatten" className="lu-chip" aria-expanded={mehrMenu}
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 9px', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, border: `1px solid ${mehrMenu || sensorPanel ? BORDER : 'transparent'}`, background: 'transparent', color: MUTED }}>
                <MoreHorizontal size={13} />{!kompakt && 'Mehr'}
                {sensorAlarmCount > 0 && <Badge color={DANGER}>{sensorAlarmCount}</Badge>}
              </button>
              {mehrMenu && (
                <div className="lu-fade-in" data-test="mehr-menue" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, zIndex: 1002, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 6, boxShadow: '0 8px 26px rgba(0,0,0,0.45)', width: 250 }}>
                  {[
                    canCapture && ['bearbeiten-knopf', <Move size={15} key="i" />, editMode ? 'Bearbeiten beenden' : 'Bearbeiten', isAdmin ? 'Punkte verschieben, Eckpunkte ziehen' : `Eigene Objekte der letzten ${FRIST_STUNDEN} h verschieben`, () => setEditMode(v => !v)],
                    ['messen-strecke', <Ruler size={15} key="i" />, 'Strecke messen', 'Punkte setzen, doppelt tippen', () => startDrawFromToolbar('measure')],
                    ['messen-flaeche', <Square size={15} key="i" />, 'Fläche messen', 'Eckpunkte setzen, Ring schließen', () => startDrawFromToolbar('measure_area')],
                    ['austausch-knopf', <ArrowUpDown size={15} key="i" />, 'Import und Export', 'GeoJSON, KML, Baumliste als CSV', () => setAustausch(true)],
                    ['sensoren-knopf', <Radio size={15} key="i" />, sensorAlarmCount > 0 ? `Sensoren (${sensorAlarmCount} auffällig)` : 'Sensoren', 'Aktueller Wert und Verlauf je Sensor', () => { setSensorPanel(v => !v); setSensorHistOn(true); setEbenenPanel(false) }],
                    ['schatten-knopf', <Sun size={15} key="i" />, '3D-Schatten', 'Gebäude in 3D mit Sonnenstand', () => setShow3D(true)],
                  ].filter(Boolean).map(([marke, icon, label, hint, tun]) => (
                    <button key={marke} data-test={marke} onClick={() => { setMehrMenu(false); tun() }} className="lu-option"
                      style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '7px 8px', borderRadius: 7, border: 'none', background: 'transparent', cursor: 'pointer', color: MUTED }}>
                      <span style={{ display: 'flex', flexShrink: 0 }}>{icon}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 12.5, color: FG, fontFamily: "'Geist', sans-serif" }}>{label}</span>
                        <span style={{ display: 'block', fontSize: 10.5, color: MUTED, fontFamily: "'Geist', sans-serif" }}>{hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button onClick={() => setGpsOn(v => !v)} title="Meinen Standort anzeigen (GPS)"
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px', borderRadius: 7, border: `1px solid ${gpsOn ? 'rgba(59,130,246,0.5)' : 'transparent'}`, background: gpsOn ? 'rgba(59,130,246,0.14)' : 'transparent', color: gpsOn ? '#537FD2' : MUTED, cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0 }}>
              <LocateFixed size={13} />{!kompakt && 'Standort'}
            </button>
            {canCapture && gpsOn && userPos && (
              <button onClick={captureTreeAtPosition} title="Baum an meiner aktuellen GPS-Position erfassen"
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 7, border: '1px solid #80B16450', background: '#80B16418', color: '#80B164', cursor: 'pointer', fontSize: 12, fontFamily: "'Geist', sans-serif", whiteSpace: 'nowrap', flexShrink: 0, fontWeight: 600 }}>
                <TreeDeciduous size={13} />Baum hier
              </button>
            )}
          </div>
        )}

        {/* ── Legende (unten links): für alle aktiven WMS-Ebenen, einklappbar.
            Sichtbar auch bei geschlossenem Ebenen-Panel — wer eine Farbe auf der
            Karte deuten will, soll nicht erst ein Panel öffnen und scrollen. ── */}
        {!drawMode && (() => {
          const mitLegende = OPEN_LAYERS.filter(l => activeLayers.has(l.id) && legendeUrl(l))
          if (!mitLegende.length) return null
          return (
            <div className="lu-panel" data-test="legende" style={{
              position: 'absolute', left: 12, bottom: 28, zIndex: 999,
              width: legendeOffen ? 210 : 'auto', maxHeight: legendeOffen ? '45%' : undefined,
              display: 'flex', flexDirection: 'column', boxShadow: ELEV[2],
            }}>
              <button onClick={() => setLegendeOffen(v => !v)} aria-expanded={legendeOffen}
                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', border: 'none', background: 'transparent', color: FG, cursor: 'pointer', fontSize: 11.5, fontFamily: "'Geist', sans-serif" }}>
                <Layers size={12} /> Legende {legendeOffen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {legendeOffen && (
                <div style={{ overflowY: 'auto', padding: '0 8px 8px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {mitLegende.map(l => (
                    <div key={l.id}>
                      <div style={{ fontSize: 10.5, color: FG, marginBottom: 3 }}>{l.label}</div>
                      {/* Legenden der Dienste sind schwarz auf weiß — heller Kasten
                          auch im dunklen Theme; leere Legenden ausblenden. */}
                      <div style={{ background: '#fff', borderRadius: 6, padding: 5 }}>
                        <img src={legendeUrl(l)} alt={`Legende ${l.label}`} loading="lazy" data-test={`legende-${l.id}`}
                          style={{ maxWidth: '100%', display: 'block' }}
                          onLoad={e => { if (e.currentTarget.naturalHeight < 12) e.currentTarget.parentElement.parentElement.style.display = 'none' }}
                          onError={e => { e.currentTarget.parentElement.parentElement.style.display = 'none' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })()}

        {/* ── Objekte-Panel (links, nur BIOME-Schale) ── */}
        {objektePanel && ohneSeitenleiste && !isMobile && !drawMode && (
          <div className="lu-panel lu-fade-in" data-test="objekte-panel" style={{
            position: 'absolute', top: 58, left: 12, zIndex: 1001, width: 300,
            maxHeight: 'calc(100% - 130px)', display: 'flex', flexDirection: 'column', boxShadow: ELEV[2],
          }}>
            <div className="lu-panel-head" style={{ flexShrink: 0 }}>
              <span className="lu-panel-title" style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], flex: 1 }}>
                <FolderOpen size={13} /> Objekte
              </span>
              <button onClick={() => setObjektePanel(false)} title="Panel schließen" aria-label="Objekte-Panel schließen" className="lu-chip"
                style={{ display: 'flex', padding: 3, borderRadius: RADIUS.sm, border: '1px solid transparent', background: 'transparent', color: MUTED, cursor: 'pointer' }}>
                <X size={13} />
              </button>
            </div>
            {objektFilter}
            <div style={{ overflowY: 'auto', padding: '6px 8px 10px' }}>{projektListe}</div>
          </div>
        )}

        {/* ── Ebenen-Panel (rechts) ── */}
        {ebenenPanel && !drawMode && (() => {
          const top = (isMobile ? 102 : 58) + (versteckt > 0 ? 40 : 0)
          const right = panelSchwebt ? 354 : 12
          return (
            <div className="lu-panel lu-fade-in" data-test="ebenen-panel" style={{
              position: 'absolute', top, right, zIndex: 1001,
              width: isMobile ? `calc(100% - ${SPACE[6]})` : 292,
              maxHeight: isMobile ? '58vh' : `calc(100% - ${top + 26}px)`,
              display: 'flex', flexDirection: 'column',
              boxShadow: ELEV[2], transition: 'right .18s ease',
            }}>
              <div className="lu-panel-head" style={{ flexShrink: 0 }}>
                <span className="lu-panel-title" style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], flex: 1 }}>
                  <Layers size={13} /> Ebenen
                </span>
                {activeLayers.size > 0 && (
                  <button onClick={() => { setActiveLayers(new Set()); setLayerIssues({}) }} className="lu-chip"
                    title="Alle Overlays ausschalten"
                    style={{ padding: '3px 8px', borderRadius: RADIUS.sm, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 10.5 }}>
                    Alle aus
                  </button>
                )}
                <button onClick={() => setEbenenPanel(false)} title="Panel schließen" aria-label="Ebenen-Panel schließen" className="lu-chip"
                  style={{ display: 'flex', padding: 3, borderRadius: RADIUS.sm, border: '1px solid transparent', background: 'transparent', color: MUTED, cursor: 'pointer' }}>
                  <X size={13} />
                </button>
              </div>
              <div style={{ overflowY: 'auto', padding: SPACE[2] }}>
                <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '2px 2px 6px' }}>Grundkarte</div>
                {grundkartenWahl}
                <div style={{ height: 1, background: BORDER, margin: '12px 0 8px' }} />
                {overlayListe}
                {vergleichKandidaten.liste.length >= 2 && (() => {
                  const a = vergleichWahl.a ?? vergleichKandidaten.vorschlag?.a ?? vergleichKandidaten.liste[0].id
                  const b = vergleichWahl.b ?? vergleichKandidaten.vorschlag?.b ?? vergleichKandidaten.liste.at(-1).id
                  const option = f => <option key={f.id} value={f.id}>{f.label || 'Luftbild'} · {datumKurz(aufnahmeDatum(f))}</option>
                  const selStyle = { width: '100%', padding: '5px 7px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: FG, fontSize: 11.5 }
                  return (
                    <div data-test="vergleich-abschnitt">
                      <div style={{ height: 1, background: BORDER, margin: '12px 0 8px' }} />
                      <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '2px 2px 6px' }}>Zeitvergleich</div>
                      <div style={{ display: 'grid', gap: 6 }}>
                        <label style={{ fontSize: 11, color: MUTED }}>Vorher (links)
                          <select value={a} onChange={e => setVergleichWahl(w => ({ ...w, a: e.target.value }))} data-test="vergleich-a" style={selStyle}>{vergleichKandidaten.liste.map(option)}</select>
                        </label>
                        <label style={{ fontSize: 11, color: MUTED }}>Nachher (rechts)
                          <select value={b} onChange={e => setVergleichWahl(w => ({ ...w, b: e.target.value }))} data-test="vergleich-b" style={selStyle}>{vergleichKandidaten.liste.map(option)}</select>
                        </label>
                        <button disabled={a === b} data-test="vergleich-start" className="lu-chip"
                          onClick={() => {
                            setVergleich({ a, b, anteil: 0.5 })
                            const c = geometryCentroid(mapFeatures.find(f => f.id === b)?.geometry)
                            if (c) setFlyTarget([c.lat, c.lng])
                            setEbenenPanel(false)
                          }}
                          style={{ padding: '7px 10px', borderRadius: 7, border: `1px solid ${A}`, background: A14, color: A, cursor: a === b ? 'default' : 'pointer', fontSize: 12, fontWeight: 600, opacity: a === b ? 0.5 : 1 }}>
                          {a === b ? 'Zwei verschiedene Aufnahmen wählen' : 'Mit Schieber vergleichen'}
                        </button>
                      </div>
                    </div>
                  )
                })()}
              </div>
            </div>
          )
        })()}

        {/* ── Sensor-Kacheln (Panel rechts) ── */}
        {sensorPanel && !drawMode && (() => {
          // Oben rechts sitzt schon der Hinweis „N Objekte ausgeblendet", und bei
          // offenem Feature-Detail liegt dort das 330-px-Panel. Beidem ausweichen,
          // statt sich darüberzulegen.
          const top = (isMobile ? 102 : 58) + (versteckt > 0 ? 40 : 0)
          const right = panelSchwebt ? 354 : 12
          return (
          <div className="lu-panel lu-fade-in" style={{
            position: 'absolute', top, right, zIndex: 1001,
            width: isMobile ? `calc(100% - ${SPACE[6]})` : 268,
            maxHeight: isMobile ? '46vh' : `calc(100% - ${top + 26}px)`,
            display: 'flex', flexDirection: 'column',
            boxShadow: ELEV[2], transition: 'right .18s ease',
          }}>
            <div className="lu-panel-head" style={{ flexShrink: 0 }}>
              <span className="lu-panel-title" style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], flex: 1 }}>
                <Radio size={14} />
                Sensoren
                <span className="lu-num" style={{ fontSize: TEXT['2xs'], fontWeight: 400, color: MUTED }}>{visibleSensors.length}</span>
              </span>
              <button onClick={() => setSensorPanel(false)} title="Panel schließen" className="lu-chip"
                style={{ display: 'flex', padding: 3, borderRadius: RADIUS.sm, border: '1px solid transparent', background: 'transparent', color: MUTED, cursor: 'pointer' }}>
                <X size={13} />
              </button>
            </div>
            <div style={{ overflowY: 'auto', padding: SPACE[2], display: 'flex', flexDirection: 'column', gap: SPACE[2] }}>
              {visibleSensors.length === 0 ? (
                <EmptyState icon={Layers} title="Keine Sensoren sichtbar"
                  hint={'Über „Erfassen“ und dann „Sensor“ einen an einer GPS-Position anlegen. Ausgeblendete Projekte zählen hier nicht mit.'}
                  style={{ padding: `${SPACE[5]} ${SPACE[3]}` }} />
              ) : visibleSensors.map(s => (
                <SensorTile key={s.id} sensor={s}
                  series={sensorSeries[s.id]} loading={sensorSeriesLoading}
                  compact={isMobile}
                  onLocate={sen => { setFlyTarget([sen.lat, sen.lng]); if (isMobile) setSensorPanel(false) }}
                  onOpen={sen => navigate(`/sensors/${sen.id}`)} />
              ))}
            </div>
          </div>
          )
        })()}

        {/* Such-Ergebnisse (unter der Toolbar) */}
        {!drawMode && searchOpen && (geoLoading || geoResults !== null || localSearchMatches.length > 0) && (
          <div className="lu-fade-in" style={{ position: 'absolute', top: isMobile ? 102 : 58, left: '50%', transform: 'translateX(-50%)', zIndex: 1001, width: 'min(460px, calc(100% - 24px))', maxHeight: '55vh', overflowY: 'auto', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, boxShadow: '0 8px 30px rgba(0,0,0,0.45)' }}>
            {/* Eigene Projekte & Features zuerst */}
            {localSearchMatches.map((r, i) => {
              if (r.kind === 'project') {
                const p = r.project
                const color = projectColorById[p.id] || A
                return (
                  <button key={`p-${p.id}`} onClick={() => pickSearchResult(r)} className="lu-option"
                    style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', borderBottom: `1px solid ${BORDER}`, background: 'transparent', cursor: 'pointer' }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: FG, fontFamily: "'Geist', sans-serif", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}{p.flaeche_code ? <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color, marginLeft: 6 }}>{p.flaeche_code}</span> : null}
                      </div>
                      {p.location && <div style={{ fontSize: 10, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.location}</div>}
                    </div>
                    <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, flexShrink: 0 }}>PROJEKT</span>
                  </button>
                )
              }
              const feat = r.feat
              const modeInfo = FEATURE_MODES.find(m => m.id === feat.feature_type) || {}
              const proj = projects.find(p => p.id === feat.project_id)
              return (
                <button key={`f-${feat.id}`} onClick={() => pickSearchResult(r)} className="lu-option"
                  style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', borderBottom: `1px solid ${BORDER}`, background: 'transparent', cursor: 'pointer' }}>
                  <span style={{ fontSize: 13, flexShrink: 0 }}><ModeIcon id={modeInfo.id} size={13} color={modeInfo.color} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: FG, fontFamily: "'Geist', sans-serif", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {feat.label || modeInfo.label || feat.feature_type}
                      {feat.properties?.baumnummer ? <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, marginLeft: 6 }}>#{feat.properties.baumnummer}</span> : null}
                    </div>
                    {proj && <div style={{ fontSize: 10, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{proj.name}</div>}
                  </div>
                  <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, flexShrink: 0 }}>FEATURE</span>
                </button>
              )
            })}

            {/* Adressen (OSM) */}
            {geoLoading && (
              <div style={{ padding: '10px 12px', fontSize: 11, color: MUTED, fontFamily: "'Geist Mono', monospace" }}>Suche Adresse…</div>
            )}
            {!geoLoading && (geoResults || []).map((r, i) => (
              <button key={`a-${i}`} onClick={() => pickSearchResult(r)} className="lu-option"
                style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', borderBottom: `1px solid ${BORDER}`, background: 'transparent', cursor: 'pointer' }}>
                <MapPin size={13} style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: FG, fontFamily: "'Geist', sans-serif", overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>
                  {r.subtitle && <div style={{ fontSize: 10, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.subtitle}</div>}
                </div>
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 8, color: MUTED, flexShrink: 0 }}>ADRESSE</span>
              </button>
            ))}
            {!geoLoading && geoResults && geoResults.length === 0 && localSearchMatches.length === 0 && (
              <div style={{ padding: '10px 12px', fontSize: 11, color: MUTED }}>
                {geoError ? 'Adresssuche nicht erreichbar — Verbindung prüfen.' : 'Nichts gefunden. Tipp: Straße + Hausnummer + Ort.'}
              </div>
            )}
            <div style={{ padding: '5px 12px', fontSize: 8, color: MUTED, fontFamily: "'Geist Mono', monospace", opacity: 0.7 }}>
              Adressen © OpenStreetMap (Photon)
            </div>
          </div>
        )}

        {/* Filter-Hinweis: sonst sucht man Features, die man selbst versteckt hat */}
        {!drawMode && versteckt > 0 && (
          <div className="lu-fade-in" style={{ position: 'absolute', top: isMobile ? 102 : 58, right: 12, zIndex: 1001, display: 'flex', alignItems: 'center', gap: 8, background: SURFACE, border: `1px solid color-mix(in srgb, var(--luma-warn) 45%, transparent)`, borderRadius: 10, padding: '6px 10px', boxShadow: '0 2px 12px rgba(0,0,0,0.4)' }}>
            <EyeOff size={12} color="var(--luma-warn)" />
            <span style={{ fontSize: 11.5, color: FG, fontFamily: "'Geist', sans-serif" }}>
              {versteckt} {versteckt === 1 ? 'Objekt' : 'Objekte'} ausgeblendet
            </span>
            <button onClick={resetFilter} className="lu-btn-ghost"
              style={{ padding: '3px 9px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 11, fontFamily: "'Geist', sans-serif" }}>
              Alle zeigen
            </button>
          </div>
        )}

        {/* Projekt-Hinweis */}
        {ohneProjekt && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 2100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.5)', padding: 16 }}>
            <div role="dialog" aria-label="Projekt wählen" style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 18, width: 380, maxWidth: '100%', maxHeight: '80vh', overflowY: 'auto' }}>
              <div style={{ fontSize: 16, fontWeight: 600, color: FG, marginBottom: 4 }}>Zu welchem Projekt gehört das?</div>
              <div style={{ fontSize: 13, color: MUTED, marginBottom: 12 }}>An dieser Stelle liegt keine Projektfläche. Die Zeichnung bleibt erhalten.</div>
              <div style={{ display: 'grid', gap: 6 }}>
                {projects.map(p => (
                  <button key={p.id} onClick={() => { setDrawingProject(p); setDrawProjectId(p.id); setPendingGeometry(ohneProjekt); setOhneProjekt(null) }} className="lu-option"
                    style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '8px 12px', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: FG, cursor: 'pointer', fontSize: 14, textAlign: 'left' }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: p.color || A, flexShrink: 0 }} />{p.name}
                  </button>
                ))}
                {projects.length === 0 && <div style={{ fontSize: 13, color: MUTED }}>Es gibt noch kein Projekt. Unter Stammdaten anlegen.</div>}
              </div>
              <button onClick={() => { setOhneProjekt(null); cancelDraw() }} style={{ marginTop: 12, minHeight: 44, width: '100%', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 14 }}>Zeichnung verwerfen</button>
            </div>
          </div>
        )}
        {projectHint && (
          <div className="lu-fade-in" style={{ position: 'absolute', top: isMobile ? 104 : 58, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: 'color-mix(in srgb, var(--luma-danger) 15%, var(--luma-card))', border: '1px solid color-mix(in srgb, var(--luma-danger) 45%, transparent)', borderRadius: 8, padding: '6px 14px', fontSize: 12, color: 'var(--luma-danger)', fontFamily: "'Geist', sans-serif", boxShadow: '0 2px 12px rgba(0,0,0,0.4)' }}>
            An dieser Stelle liegt kein Projekt — bitte oben in der Leiste ein Projekt wählen
          </div>
        )}

        {/* Zeitvergleich: Schieber über der Karte */}
        {vergleichAktiv && (() => {
          const fa = mapFeatures.find(f => f.id === vergleichAktiv.a), fb = mapFeatures.find(f => f.id === vergleichAktiv.b)
          const ziehen = e => {
            const r = e.currentTarget.parentElement.getBoundingClientRect()
            setVergleich(v => v && { ...v, anteil: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) })
          }
          return (
            <div data-test="vergleich" style={{ position: 'absolute', inset: 0, zIndex: 1050, pointerEvents: 'none' }}>
              <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${vergleichAktiv.anteil * 100}%`, width: 2, marginLeft: -1, background: '#fff', boxShadow: '0 0 6px rgba(0,0,0,0.6)' }} />
              <div role="slider" aria-label="Vergleichsschieber" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(vergleichAktiv.anteil * 100)}
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId) }}
                onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) ziehen(e) }}
                style={{ position: 'absolute', top: '50%', left: `${vergleichAktiv.anteil * 100}%`, width: 36, height: 36, margin: '-18px 0 0 -18px', borderRadius: '50%', background: '#fff', boxShadow: '0 2px 10px rgba(0,0,0,0.5)', cursor: 'ew-resize', pointerEvents: 'auto', touchAction: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#333', fontSize: 14, userSelect: 'none' }}>
                ⇆
              </div>
              <div style={{ position: 'absolute', left: '50%', bottom: isMobile ? 112 : 20, transform: 'translateX(-50%)', pointerEvents: 'auto', background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: FG, fontFamily: "'Geist', sans-serif", boxShadow: '0 4px 18px rgba(0,0,0,0.45)', maxWidth: 'calc(100% - 24px)' }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>◀ {!isMobile && `${fa?.label || 'Vorher'} · `}{datumKurz(aufnahmeDatum(fa))}</span>
                <input type="range" min="0" max="100" value={Math.round(vergleichAktiv.anteil * 100)} data-test="vergleich-regler" aria-label="Lage des Schiebers"
                  onChange={e => setVergleich(v => v && { ...v, anteil: +e.target.value / 100 })} style={{ width: isMobile ? 80 : 120, accentColor: A }} />
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{!isMobile && `${fb?.label || 'Nachher'} · `}{datumKurz(aufnahmeDatum(fb))} ▶</span>
                <button onClick={() => setVergleich(null)} aria-label="Vergleich beenden" data-test="vergleich-ende"
                  style={{ background: 'none', border: 'none', color: MUTED, cursor: 'pointer', display: 'flex' }}><X size={14} /></button>
              </div>
            </div>
          )
        })()}

        {/* Rückgängig nach dem Speichern */}
        {rueckgaengig && (
          <div className="lu-fade-in" data-test="rueckgaengig" style={{ position: 'absolute', top: (isMobile ? 104 : 58) + (editMode && !drawMode ? 48 : 0), left: '50%', transform: 'translateX(-50%)', zIndex: 1100, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 10, padding: '6px 6px 6px 14px', fontSize: 12, color: FG, fontFamily: "'Geist', sans-serif", boxShadow: '0 4px 18px rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% - 24px)' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{rueckgaengig.text}</span>
            {rueckgaengig.nochEinen && !drawMode && (
              <button data-test="noch-einen" onClick={() => {
                const { project, mode, zahl } = rueckgaengig.nochEinen
                setRueckgaengig(null)
                startDraw(project, mode)
                if (zahl) setSerialCount(zahl)
              }}
                style={{ minHeight: 32, padding: '4px 12px', borderRadius: 6, border: `1px solid ${A}`, background: A, color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                Noch {rueckgaengig.nochEinen.mode === 'tree' || rueckgaengig.nochEinen.mode === 'point' ? 'einen' : 'eine'}
              </button>
            )}
            <button onClick={() => { rueckgaengig.aktion(); setRueckgaengig(null) }}
              style={{ minHeight: 32, padding: '4px 10px', borderRadius: 6, border: `1px solid ${A}`, background: 'transparent', color: A, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
              Rückgängig
            </button>
            <button onClick={() => setRueckgaengig(null)} aria-label="Hinweis schließen"
              style={{ background: 'none', border: 'none', color: MUTED, cursor: 'pointer', display: 'flex', minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}><X size={13} /></button>
          </div>
        )}

        {/* Bearbeiten-Modus Banner */}
        {editMode && !drawMode && (
          <div style={{ position: 'absolute', top: isMobile ? 104 : 58, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: SURFACE, border: `1px solid color-mix(in srgb, ${A} 38%, transparent)`, borderRadius: 14, padding: '7px 14px', fontSize: 12, color: FG, fontFamily: "'Geist', sans-serif", boxShadow: '0 2px 12px rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Move size={13} color={A} />
            <span data-test="bearbeiten-hinweis">
              {isAdmin
                ? 'Bearbeiten aktiv — Punkte verschieben, Eckpunkte ziehen. Änderungen werden automatisch gespeichert.'
                : (() => {
                    const n = mapFeatures.filter(darfAendern).length
                    return n
                      ? `Bearbeiten aktiv — ${n} eigene Objekte der letzten ${FRIST_STUNDEN} h verschiebbar. Änderungen werden automatisch gespeichert.`
                      : `Keine eigenen Objekte der letzten ${FRIST_STUNDEN} h — ältere oder fremde Objekte korrigiert ein Admin.`
                  })()}
            </span>
            <button onClick={() => setEditMode(false)} className="lu-btn-primary"
              style={{ padding: '3px 10px', borderRadius: 6, background: A, border: 'none', color: 'var(--luma-on-a)', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>
              Fertig
            </button>
          </div>
        )}

        {/* Draw mode indicator banner */}
        {drawMode && !pendingGeometry && (
          <div style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: SURFACE, border: `1px solid color-mix(in srgb, ${drawMode === 'measure' || drawMode === 'measure_area' || drawMode === 'sensor' ? '#7FB2F2' : FEATURE_MODES.find(m => m.id === drawMode)?.color || A} 38%, transparent)`, borderRadius: 14, padding: '8px 16px', fontSize: 12, color: FG, fontFamily: "'Geist', sans-serif", boxShadow: '0 2px 12px rgba(0,0,0,0.5)', maxWidth: 'calc(100% - 24px)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'flex' }}>{drawMode === 'measure' ? <Ruler size={14} /> : drawMode === 'measure_area' ? <Square size={14} /> : <ModeIcon id={drawMode} size={14} />}</span>
              <span>
                {drawMode === 'tree' || drawMode === 'point' || drawMode === 'sensor'
                  ? drawMode === 'sensor'
                    ? 'Auf die Karte tippen, um den Sensor zu platzieren'
                    : 'Auf die Karte tippen, um zu platzieren'
                  : drawMode === 'measure'
                    ? 'Messpunkte antippen, dann unten „Fertig“'
                  : drawMode === 'measure_area'
                    ? 'Ecken der Fläche antippen, dann unten „Fertig“'
                  : drawMode === 'rahmen'
                    ? 'Rahmen des Luftbilds aufziehen: eine Ecke anklicken, zur gegenüberliegenden ziehen'
                    : drawMode === 'line'
                      ? 'Punkte antippen, dann unten „Fertig“'
                      : 'Ecken antippen, dann unten „Fertig“'}
              </span>
              {liveMeasure && (
                <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 12, color: A, fontWeight: 700, marginLeft: 6, whiteSpace: 'nowrap' }}>
                  {liveMeasure.area > 0 ? `${fmtArea(liveMeasure.area)} · ` : ''}{fmtLen(liveMeasure.length)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Mess-Ergebnis */}
        {measureResult && !drawMode && (
          <div className="lu-fade-in" style={{ position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: SURFACE, border: '1px solid rgba(56,189,248,0.4)', borderRadius: 10, padding: '10px 16px', boxShadow: '0 4px 20px rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <Ruler size={15} color="#7FB2F2" />
            {measureResult.area != null ? (
              <>
                <div>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Gemessene Fläche</div>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 18, fontWeight: 700, color: '#7FB2F2', lineHeight: 1.2 }}>{fmtArea(measureResult.area)}</div>
                </div>
                <div>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Umfang</div>
                  <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 18, fontWeight: 700, color: FG, lineHeight: 1.2 }}>{fmtLen(measureResult.perimeter)}</div>
                </div>
              </>
            ) : (
              <div>
                <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Gemessene Strecke</div>
                <div style={{ fontFamily: "'Geist Mono', monospace", fontSize: 18, fontWeight: 700, color: '#7FB2F2', lineHeight: 1.2 }}>{fmtLen(measureResult.length)}</div>
              </div>
            )}
            <button onClick={() => startDrawFromToolbar(measureResult.area != null ? 'measure_area' : 'measure')} className="lu-btn-ghost" title="Erneut messen"
              style={{ padding: '5px 10px', borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', fontSize: 11 }}>
              Erneut
            </button>
            <button onClick={() => setMeasureResult(null)} className="lu-btn-ghost" aria-label="Schließen"
              style={{ width: 26, height: 26, borderRadius: 6, background: 'transparent', border: `1px solid ${BORDER}`, color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <X size={12} />
            </button>
          </div>
        )}

        {/* Mobile toggle — bei offener Seitenleiste ausgeblendet (die hat ihr eigenes ✕) */}
        {isMobile && !sidebarOpen && (
          <button onClick={() => setSidebarOpen(true)}
            style={{ position: 'absolute', top: 12, left: 12, zIndex: 1000, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: '8px 14px', color: FG, cursor: 'pointer', fontSize: 13, fontFamily: "'Geist', sans-serif", boxShadow: '0 2px 8px rgba(0,0,0,0.4)' }}>
            <FolderOpen size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />Projekte
          </button>
        )}
      </div>

      {/* Mobile sidebar overlay — z-index MUSS über Toolbar (1000), Bannern (1001),
          Leaflet-Controls (1000) und Detailpanel (1200) liegen, sonst ragen deren
          schwebende Elemente in die Seitenleiste hinein. */}
      {isMobile && sidebarOpen && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 1300 }} onClick={() => setSidebarOpen(false)}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} />
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '80%', maxWidth: 300 }} onClick={e => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Serien-Kurzformular: Baum gesetzt → schnell erfassen, Modus bleibt aktiv */}
      {drawMode === 'tree' && pendingGeometry && !editingFeature && !showFullForm && (
        <TreeQuickForm
          project={drawingProject}
          suggestedNumber={nextTreeNumber(mapFeatures, drawingProject?.id)}
          savedCount={serialCount}
          isMobile={isMobile}
          onSave={onQuickTreeSave}
          onFullForm={draft => { setQuickDraft(draft); setShowFullForm(true) }}
          onDiscard={() => setPendingGeometry(null)}
          onExit={cancelDraw}
        />
      )}

      {/* Sensor-Formular nach Karten-Klick */}
      {drawMode === 'sensor' && pendingGeometry?.type === 'Point' && (
        <SensorFormModal
          project={drawingProject}
          position={{ lat: pendingGeometry.coordinates[1], lng: pendingGeometry.coordinates[0] }}
          onSave={onSensorSave}
          onCancel={cancelDraw}
        />
      )}

      {/* Feature form modal — Vollformular (alle Typen außer Baum-Kurzerfassung & Sensor) */}
      {(pendingGeometry || editingFeature) && drawMode && drawMode !== 'sensor' && (drawMode !== 'tree' || editingFeature || showFullForm) && (
        <FeatureForm
          mode={drawMode}
          project={drawingProject}
          color={drawingProject ? projectColorById[drawingProject.id] : A}
          existingFeature={editingFeature}
          draft={quickDraft}
          areaM2={calcPendingArea()}
          onSave={onFormSave}
          onCancel={cancelDraw}
          onDelete={editingFeature && darfAendern(editingFeature) ? () => deleteFeature(editingFeature) : null}
        />
      )}

      {/* Feature-Detailpanel (alle Typen: Baum, Beet, Fläche, Punkt, Linie) */}
      {panelFeatureId && (!imInspector || inspector.ziel) && (() => {
        const feat = mapFeatures.find(f => f.id === panelFeatureId)
        if (!feat) return null
        const proj = projects.find(p => p.id === feat.project_id)
        const panel = (
          <FeaturePanel
            eingebettet={imInspector}
            feature={feat}
            project={proj}
            alleObjekte={mapFeatures}
            isMobile={isMobile}
            isAdmin={isAdmin}
            canCapture={canCapture}
            linkedPlans={plansByFeature[feat.id] || []}
            onOpenPlan={pp => navigate('/planning', { state: { openPlanId: pp.id } })}
            onPlanInFlorales={() => {
              const m = geomMeasures(feat.geometry)
              navigate('/planning', {
                state: {
                  fromMapFeature: {
                    feature_id: feat.id,
                    label: feat.label || feat.feature_type,
                    area_m2: m?.area_m2 || 0,
                    geometry: feat.geometry,
                    // Licht-Klasse aus der Sonnenanalyse (1/2/3) → Florales-Filter
                    licht: feat.properties?.sonnenanalyse?.licht || null,
                  },
                },
              })
            }}
            onReport={() => setReportFeatureId(feat.id)}
            onClose={() => setPanelFeatureId(null)}
            onEdit={() => { setPanelFeatureId(null); openEditForm(feat) }}
            onDelete={() => deleteFeature(feat)}
            // Teil-Patch immer gegen den AKTUELLEN Stand mergen — sonst
            // überschreibt eine spät fertige Analyse zwischenzeitlich
            // hinzugefügte Fotos (und umgekehrt).
            onUpdateProperties={patch => {
              const current = mapFeaturesRef.current.find(f => f.id === feat.id)?.properties || {}
              const teil = typeof patch === 'function' ? patch(current) : patch
              updateMapFeature(feat.id, { properties: { ...current, ...teil } })
            }}
            onGoProject={() => proj && navigate(`/projects/${proj.id}`)}
          />
        )
        return imInspector ? createPortal(panel, inspector.ziel) : panel
      })()}

      {/* Drone image upload modal */}
      {offlineProjekt && (
        <OfflineDialog project={offlineProjekt} features={mapFeatures} aktuelleGrundkarte={tileLayer} onClose={() => setOfflineProjekt(null)} />
      )}
      {austausch && (
        <KartenAustausch
          sichtbare={mapFeatures.filter(f => !hiddenProjects.has(f.project_id) && !hiddenFeatures.has(f.id) && passtZumFilter(f))}
          alleObjekte={mapFeatures}
          projects={projects}
          standardProjektId={drawProjectId}
          darfImportieren={canCapture}
          onImport={async liste => {
            const n = await createMapFeatures(liste)
            for (const p of projects) {
              const erstes = liste.find(o => o.project_id === p.id)
              if (erstes) ensureProjectPin(p, erstes.geometry)
            }
            return n
          }}
          onClose={() => setAustausch(false)}
        />
      )}
      {droneModal && (
        <DroneImageModal
          project={droneModal}
          color={projectColorById[droneModal.id] || A}
          onSave={onDroneSave}
          onCancel={() => { setDroneModal(null); setDroneRahmen(null) }}
          versteckt={drawMode === 'rahmen'}
          rahmen={droneRahmen}
          onRahmenAufziehen={() => { setPanelFeatureId(null); setPendingGeometry(null); setMeasureResult(null); setDrawMode('rahmen') }}
        />
      )}

      {/* Orthomosaik (Kachel-Ebene) registrieren */}
      {orthoModal && (
        <OrthoTilesModal
          project={orthoModal}
          onSave={onOrthoSave}
          onCancel={() => setOrthoModal(null)}
        />
      )}

      {/* Klima-Steckbrief (Druckansicht, lazy) */}
      {reportFeatureId && (() => {
        const feat = mapFeatures.find(f => f.id === reportFeatureId)
        if (!feat) return null
        const c = geometryCentroid(feat.geometry)
        // Heatmap-Ausschnitt des Gebiets, in dem die Fläche liegt
        const entry = c && lod2Index.find(e => {
          const kx = 111320 * Math.cos(e.lat * Math.PI / 180)
          return Math.hypot((c.lng - e.lng) * kx, (c.lat - e.lat) * 111320) < (e.radius || 350)
        })
        return (
          <Suspense fallback={null}>
            <ClimateReport
              feature={feat}
              project={projects.find(p => p.id === feat.project_id)}
              heatmapEntry={entry || null}
              onClose={() => setReportFeatureId(null)}
            />
          </Suspense>
        )
      })()}

      {/* 3D-Schatten-Ansicht (deck.gl, lazy) */}
      {show3D && (
        <Suspense fallback={
          <div style={{ position: 'absolute', inset: 0, zIndex: 1500, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.55)' }}>
            <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '14px 22px', color: FG, fontSize: 13, fontFamily: "'Geist', sans-serif" }}>
              Lade 3D-Ansicht…
            </div>
          </div>
        }>
          <Sun3DView
            center={viewRef.current}
            mapFeatures={mapFeatures}
            projectColorById={projectColorById}
            onClose={() => setShow3D(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
