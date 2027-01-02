// Detailfeld für jedes kartierte Objekt (Baum, Beet, Fläche, Punkt, Linie).
//
// Aufbau für alle Objektarten gleich, von oben nach unten:
//   1. Kopf        Nummer oder Name, Art, Projekt
//   2. Kennwerte   höchstens fünf, nur was erfasst ist
//   3. Hauptknopf  genau einer je Objektart (siehe hauptknopf())
//   4. Angaben     Notizen und freie Felder, falls vorhanden
//   5. Verlauf     die letzten Ereignisse, soweit die Daten Daten tragen
//   6. Mehr        Werkzeuge und Verwaltung: Sonne, Starkregen, Steckbrief,
//                  Fotos, alle Maße, Hinweise, Bearbeiten, Projekt, Löschen
//
// Schwebend am Rechner, als Blatt am Telefon, angedockt im Inspector von /biome.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  X, Pencil, Trash2, FolderOpen, Camera, Sprout, Sun, CloudRain, FileText, Flower2,
  TreeDeciduous, LandPlot, MapPin, Spline, Circle, ChevronDown, Ellipsis, ClipboardCheck, Ruler, Info, Scale, Check,
} from 'lucide-react'
import { A, ON_A, SURFACE, SURFACE_2, BORDER, FG, MUTED, OK, WARN, DANGER, A14, ELEV } from '../lib/theme.js'
import { geomMeasures, fmtArea, fmtLen, fmtLatLng } from '../lib/geo.js'
import { bezugDesBeets, beeteInFlaeche } from '../lib/flaechenBezug.js'
import { isInBerlin } from '../lib/berlinGeo.js'
import { LICHT_KLASSEN } from '../lib/solar.js'
import { AMPEL } from '../lib/starkregen.js'
import { ROLOFF_VS, KONTROLLE_HINWEIS, schutzschwelleErreicht } from '../biome/baumStandards.js'
import { DateInput } from './ui.jsx'
import { FeaturePhotos, SunAnalysis, RainCheck } from './detail/Werkzeuge.jsx'
import { FLORALES_PFAD, floralesUebergabe } from './detail/florales.js'

const MONO = "'Geist Mono', monospace"
const SANS = "'Geist', sans-serif"

const TYPE_INFO = {
  tree:  { Icon: TreeDeciduous, label: 'Baum' },
  area:  { Icon: LandPlot, label: 'Projektfläche' },
  bed:   { Icon: Sprout, label: 'Beet' },
  point: { Icon: MapPin, label: 'Punkt' },
  line:  { Icon: Spline, label: 'Linie' },
}

// Vitalität: die Stufen kommen aus dem Standards-Register (Roloff VS 0–3 plus
// die Sonderausprägungen S und K). Ohne Ampelfarbe: Roloff ordnet den Stufen
// keine Farbe und keine Dringlichkeit zu.
const VITAL_INFO = Object.fromEntries(ROLOFF_VS.stufen.map(s => [s.stufe, s]))
const STANDORT_LABELS = { park: 'Park / Grünanlage', strasse: 'Straßenbaum', hof: 'Innenhof / Garten', wald: 'Waldrand / Gehölz', dach: 'Dachbegrünung' }
const PLAN_STATUS_LABELS = {
  planung: 'Planung', pdf_erstellt: 'PDF erstellt', bestellung: 'Bestellung',
  bestellung_bestaetigt: 'Bestellt', pflanzung_laufend: 'Pflanzung', wachstum: 'Wachstum', maintenance: 'Pflege',
}

// Bekannte Keys, die bereits strukturiert dargestellt werden
const KNOWN_KEYS = new Set([
  'photos', 'notizen', 'baumnummer', 'baummarke', 'baumart_deutsch', 'baumart_latein',
  'stammumfang_cm', 'bhd_cm', 'baumhoehe_m', 'kronendurchmesser_m', 'kronenansatz_m',
  'pflanzjahr', 'vitalitaet', 'mehrstaemmig', 'staerkster_stamm_cm',
  'umfang_unter_kronenansatz', 'bhd_messhoehe_m',
  'umfang_messhoehe_cm',
  'schaedlinge', 'standorttyp', 'letzte_kontrolle', 'opacity', 'image_url', 'filename',
  'tiles_url', 'slug', 'minZoom', 'maxZoom', 'tms', 'sonnenanalyse', 'starkregen',
  // Maße rechnet das Feld aus der Geometrie. Ein gespeicherter Wert wäre
  // doppelt und nach dem Verschieben von Eckpunkten veraltet.
  'area_m2', 'perimeter_m', 'length_m', 'flaeche_m2',
])

// Beschriftung für Felder ohne eigene Zeile. Die drei Altangaben stammen aus
// den 2026-08 entfernten Skalen (docs/BIOME_UMSTELLUNG.md): sie bleiben lesbar,
// sind aber als Angabe ohne Verfahren und ohne Person gekennzeichnet.
const FELD_LABELS = {
  verkehrssicherheit: 'Verkehrssicherheit (Altangabe)',
  schutzstatus: 'Schutzstatus (Altangabe)',
  eps_befall: 'EPS-Befall (Altangabe)',
  kontrollintervall: 'Kontrollintervall',
  pflegehinweis: 'Pflegehinweis',
  bewaesserung: 'Bewässerung',
  material: 'Material',
}
const WERT_LABELS = {
  nicht_geschuetzt: 'nicht geschützt', geschuetzt: 'geschützt', gefaellung: 'Fällung empfohlen',
  kein: 'kein', gering: 'gering', mittel: 'mittel', stark: 'stark',
}
const feldLabel = k => FELD_LABELS[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ')
const wertLabel = v => WERT_LABELS[v] || String(v).replace(/_/g, ' ')

const tag = s => {
  const d = s ? new Date(s) : null
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : null
}
const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const zahl = v => (v == null || v === '' ? null : String(v).replace('.', ','))

/** Ein Hauptknopf je Objektart. Wer nichts ändern darf, bekommt den Weg zum Projekt. */
function hauptknopf({ isTree, canFloralis, canCapture, project }) {
  if (!canCapture) return project ? 'projekt' : null
  if (isTree) return 'kontrolle'       // der wiederkehrende Vorgang am Baum
  if (canFloralis) return 'florales'   // eine Fläche wird als Nächstes bepflanzt
  return 'bearbeiten'                  // Punkt und Linie kennen keinen Folgeschritt
}

/** Die letzten Ereignisse, neueste zuerst. Nur Einträge, zu denen ein Datum gespeichert ist. */
function verlauf(feature) {
  const p = feature.properties || {}
  const roh = [
    [p.letzte_kontrolle, 'Kontrolle eingetragen'],
    [p.sonnenanalyse?.computed_at, 'Sonnenstunden berechnet'],
    [p.starkregen?.computed_at, 'Starkregen geprüft'],
    [feature.updated_at && tag(feature.updated_at) !== tag(feature.created_at) ? feature.updated_at : null, 'Zuletzt geändert'],
    [feature.created_at, 'Erfasst'],
  ]
  const alle = roh
    .map(([wann, was]) => ({ zeit: wann ? new Date(wann).getTime() : NaN, datum: tag(wann), was }))
    .filter(e => e.datum)
  return alle
    // „Zuletzt geändert“ sagt nichts, wenn am selben Tag schon steht, was geschah
    .filter(e => e.was !== 'Zuletzt geändert' || !alle.some(a => a !== e && a.datum === e.datum))
    .sort((a, b) => b.zeit - a.zeit)
}

export default function FeaturePanel(props) {
  if (!props.feature) return null
  // key: ein anderes Objekt beginnt zugeklappt
  return <Detailfeld key={props.feature.id} {...props} />
}

function Detailfeld({
  feature, project, isMobile, isAdmin, canCapture = false, eingebettet = false,
  onClose, onEdit, onDelete, onUpdateProperties, onGoProject,
  linkedPlans = [], onOpenPlan, onReport, alleObjekte = [],
}) {
  const navigate = useNavigate()
  const [mehr, setMehr] = useState(false)
  const [zeile, setZeile] = useState(null)          // aufgeklappte Zeile unter „Mehr“
  const [schutzOffen, setSchutzOffen] = useState(false)
  const [kontrolle, setKontrolle] = useState(null)  // null = zu, sonst ISO-Datum im Formular

  // Was aufklappt, rückt ins Bild: am Telefon läge es sonst unter dem Rand des Blatts.
  const mehrRef = useRef(null)
  useEffect(() => {
    if (!mehr) return
    const ziel = (zeile && mehrRef.current?.querySelector(`[data-test="zeile-${zeile}"]`)) || mehrRef.current
    ziel?.scrollIntoView?.({ block: zeile ? 'nearest' : 'start', behavior: 'smooth' })
  }, [mehr, zeile])

  const p = feature.properties || {}
  const isTree = feature.feature_type === 'tree'
  const info = TYPE_INFO[feature.feature_type] || { Icon: Circle, label: feature.feature_type }
  const hoch = isMobile ? 44 : 36
  const vital = isTree && p.vitalitaet !== undefined && p.vitalitaet !== '' ? VITAL_INFO[p.vitalitaet] : null
  // Dreiwertig, nicht `!!`: ein nie erhobenes Merkmal ist kein „nein". Sonst
  // rechnet die Anzeige bei einem mehrstämmigen Baum gegen die falsche
  // Schwelle, ohne dass irgendwo steht, dass geraten wurde.
  const stammform = p.mehrstaemmig === true || p.mehrstaemmig === 'mehrstaemmig' ? true
    : p.mehrstaemmig === false || p.mehrstaemmig === 'einstaemmig' ? false
      : null
  const schutz = isTree
    ? schutzschwelleErreicht({
        stammumfangCm: Number(p.stammumfang_cm) || null,
        mehrstaemmig: stammform,
        staerksterStammCm: Number(p.staerkster_stamm_cm) || null,
      })
    : null
  const m = geomMeasures(feature.geometry)
  const canFloralis = (feature.feature_type === 'bed' || feature.feature_type === 'area') && m?.area_m2 > 0
  const extraProps = Object.entries(p).filter(([k, v]) => !KNOWN_KEYS.has(k) && v != null && v !== '' && typeof v !== 'object')
  const bezugBeet = bezugDesBeets(feature, alleObjekte)
  const bezugFlaeche = bezugBeet ? null : beeteInFlaeche(feature, alleObjekte)
  const licht = LICHT_KLASSEN[p.sonnenanalyse?.licht]
  const regen = p.starkregen ? AMPEL[p.starkregen.ampel] : null
  const inBerlin = !!m?.centroid && isInBerlin(m.centroid.lat, m.centroid.lng)
  const fotos = (p.photos || []).length
  const istFlaeche = ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)
  const haupt = hauptknopf({ isTree, canFloralis, canCapture, project })

  // ── Kopf ──────────────────────────────────────────────────────────────
  const nummer = isTree ? p.baumnummer : null
  const eigenName = feature.label && feature.label !== nummer && feature.label !== p.baumart_deutsch ? feature.label : null
  const titel = isTree
    ? [nummer, eigenName].filter(Boolean).join(' · ') || p.baumart_deutsch || 'Baum'
    : feature.label || info.label
  const artZeile = isTree
    ? (nummer || eigenName) && p.baumart_deutsch ? p.baumart_deutsch : (p.baumart_deutsch ? null : 'Art nicht erfasst')
    : (feature.label ? info.label : null)

  // ── Kennwerte: höchstens fünf, in der Reihenfolge ihrer Bedeutung ─────
  const kennwerte = []
  if (isTree) {
    if (zahl(p.stammumfang_cm)) kennwerte.push({
      label: 'Stammumfang', wert: zahl(p.stammumfang_cm), einheit: 'cm',
      zusatz: p.umfang_unter_kronenansatz ? 'unter dem Kronenansatz'
        : p.umfang_messhoehe_cm ? `in ${p.umfang_messhoehe_cm} cm Höhe` : 'Messhöhe unbekannt',
    })
    if (zahl(p.baumhoehe_m)) kennwerte.push({ label: 'Höhe', wert: zahl(p.baumhoehe_m), einheit: 'm' })
    if (zahl(p.kronendurchmesser_m)) kennwerte.push({ label: 'Krone', wert: zahl(p.kronendurchmesser_m), einheit: 'm', zusatz: 'Durchmesser' })
    if (vital) kennwerte.push({ label: 'Vitalität', wert: vital.kurz, zusatz: vital.bezeichnung, breit: vital.bezeichnung.length > 34 })
    kennwerte.push(tag(p.letzte_kontrolle)
      ? { label: 'Letzte Kontrolle', wert: tag(p.letzte_kontrolle), test: 'kennwert-kontrolle' }
      : { label: 'Letzte Kontrolle', wert: 'noch keine eingetragen', klein: true, leise: true, test: 'kennwert-kontrolle' })
  } else {
    if (m?.area_m2 > 0) kennwerte.push({ label: 'Fläche', wert: fmtArea(m.area_m2) })
    if (m?.perimeter_m > 0) kennwerte.push({ label: 'Umfang', wert: fmtLen(m.perimeter_m) })
    if (m?.length_m > 0) kennwerte.push({ label: 'Länge', wert: fmtLen(m.length_m) })
    if (bezugFlaeche?.beete.length) {
      kennwerte.push({ label: 'Beete darin', wert: `${bezugFlaeche.beete.length}`, zusatz: bezugFlaeche.teilweise ? `${bezugFlaeche.teilweise} am Rand` : null, bezug: true })
      kennwerte.push({ label: 'Bepflanzt', wert: fmtArea(bezugFlaeche.beetM2), zusatz: `${Math.round(bezugFlaeche.anteil * 100)} % der Fläche`, bezug: true })
    }
    if (licht) kennwerte.push({ label: 'Licht', wert: licht.label, klein: true, nach: true })
    if (regen) kennwerte.push({ label: 'Starkregen', wert: regen.label, klein: true, nach: true, breit: regen.label.length > 18 })
    if (linkedPlans.length) kennwerte.push({ label: 'Pflanzpläne', wert: `${linkedPlans.length}`, nach: true })
  }
  // Höchstens fünf; bleibt einer allein in der Zeile, nimmt er die ganze Breite.
  const gezeigt = kennwerte.slice(0, 5)
  let spalte = 0
  gezeigt.forEach((k, i) => {
    if (k.breit) { spalte = 0; return }
    if (spalte === 0 && (i === gezeigt.length - 1 || gezeigt[i + 1].breit)) { gezeigt[i] = { ...k, breit: true }; return }
    spalte = 1 - spalte
  })
  const ereignisse = verlauf(feature)

  const alleMasse = [
    m?.area_m2 > 0 && ['Fläche', fmtArea(m.area_m2)],
    m?.perimeter_m > 0 && ['Umfang', fmtLen(m.perimeter_m)],
    m?.length_m > 0 && ['Länge', fmtLen(m.length_m)],
    isTree && zahl(p.stammumfang_cm) && [
      p.umfang_unter_kronenansatz ? 'Stammumfang (unter Kronenansatz)'
        : p.umfang_messhoehe_cm ? `Stammumfang (${p.umfang_messhoehe_cm} cm Höhe)` : 'Stammumfang (Messhöhe unbekannt)',
      `${zahl(p.stammumfang_cm)} cm`],
    isTree && zahl(p.staerkster_stamm_cm) && ['Stärkster Stamm', `${zahl(p.staerkster_stamm_cm)} cm`],
    isTree && stammform != null && ['Stammform', stammform ? 'mehrstämmig' : 'einstämmig'],
    isTree && zahl(p.bhd_cm) && [p.bhd_messhoehe_m ? `BHD (${zahl(p.bhd_messhoehe_m)} m Höhe)` : 'BHD (Messhöhe fehlt)', `${zahl(p.bhd_cm)} cm`],
    isTree && zahl(p.baumhoehe_m) && ['Höhe', `${zahl(p.baumhoehe_m)} m`],
    isTree && zahl(p.kronendurchmesser_m) && ['Krone Ø', `${zahl(p.kronendurchmesser_m)} m`],
    isTree && zahl(p.kronenansatz_m) && ['Kronenansatz', `${zahl(p.kronenansatz_m)} m`],
    isTree && p.pflanzjahr && ['Pflanzjahr', p.pflanzjahr],
    isTree && p.baumart_latein && ['Botanisch', p.baumart_latein],
    m?.centroid && ['Koordinaten', fmtLatLng(m.centroid)],
  ].filter(Boolean)

  const angaben = [
    p.notizen && ['Notizen', p.notizen],
    p.standorttyp && ['Standort', STANDORT_LABELS[p.standorttyp] || p.standorttyp],
    p.baummarke && ['Baummarke', p.baummarke],
    p.schaedlinge && ['Schädlinge', p.schaedlinge],
    ...extraProps.map(([k, v]) => [feldLabel(k), wertLabel(v)]),
  ].filter(Boolean)
  const hatAltangabe = extraProps.some(([k]) => k in FELD_LABELS && FELD_LABELS[k].includes('Altangabe'))

  // Die Karte reicht noch `onPlanInFlorales` herein; das führte in die alte
  // Flächenplanung (/planning/karte) und wird hier bewusst nicht mehr benutzt.
  const nachFlorales = () => navigate(FLORALES_PFAD, { state: floralesUebergabe(feature) })
  const kontrolleSpeichern = () => {
    if (!kontrolle) return
    onUpdateProperties?.({ letzte_kontrolle: kontrolle })
    setKontrolle(null)
  }
  const umschalten = k => setZeile(z => (z === k ? null : k))

  const hauptStil = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', minHeight: 44,
    padding: '10px 14px', borderRadius: 8, border: `1px solid ${A}`, background: A, color: ON_A,
    cursor: 'pointer', fontSize: 14, fontWeight: 600, fontFamily: SANS,
  }
  const zweitStil = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: hoch, padding: '6px 14px',
    borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: FG, cursor: 'pointer', fontSize: 13, fontFamily: SANS,
  }

  return (
    <div className="lu-fade-in" data-test="objekt-detail" style={eingebettet ? {
      // Im Inspector der BIOME-Schale: angedockt, ohne eigenen Rahmen/Schatten
      position: 'sticky', top: 0, height: 'calc(100dvh - 56px)', maxHeight: '100%',
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    } : {
      position: 'absolute', zIndex: 1200,
      ...(isMobile
        // Blatt: so hoch wie sein Inhalt, höchstens zwei Drittel; die Karte bleibt sichtbar
        ? { left: 0, right: 0, bottom: 0, maxHeight: '66%', borderRadius: '14px 14px 0 0' }
        // Schwebend: so hoch wie sein Inhalt, höchstens die Kartenhöhe
        : { top: 12, right: 12, maxHeight: 'calc(100% - 24px)', width: 340, borderRadius: 12 }),
      background: SURFACE, border: `1px solid ${BORDER}`,
      boxShadow: ELEV[3],
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      {/* 1 · Kopf */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 12px 12px 16px', flexShrink: 0 }}>
        <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 8, background: A14, color: A, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <info.Icon size={19} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div data-test="detail-titel" style={{ fontSize: 16, fontWeight: 600, color: FG, lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titel}</div>
          {(artZeile || (isTree && p.baumart_latein)) && (
            <div style={{ fontSize: 13, color: FG, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {artZeile}
              {isTree && p.baumart_latein && <span style={{ fontStyle: 'italic', color: MUTED }}>{artZeile ? ' · ' : ''}{p.baumart_latein}</span>}
            </div>
          )}
          <div style={{ fontSize: 12, color: MUTED, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {project ? project.name : 'Ohne Projekt'}
          </div>
        </div>
        <button onClick={onClose} aria-label="Schließen" className="lu-btn-ghost"
          style={{ width: hoch, height: hoch, borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <X size={16} />
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', padding: '0 16px', paddingBottom: isMobile ? 'calc(14px + env(safe-area-inset-bottom))' : 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 2 · Kennwerte */}
        {gezeigt.length > 0 && (
          <div data-test="detail-kennwerte" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {gezeigt.filter(k => !k.bezug && !k.nach).map(k => <Kennwert key={k.label} {...k} />)}
            {gezeigt.some(k => k.bezug) && (
              <div data-test="flaechenbezug" style={{ display: 'contents' }}>
                {gezeigt.filter(k => k.bezug).map(k => <Kennwert key={k.label} {...k} />)}
              </div>
            )}
            {gezeigt.filter(k => k.nach).map(k => <Kennwert key={k.label} {...k} />)}
          </div>
        )}

        {/* Lage des Beets zur Projektfläche, aus der Geometrie abgeleitet */}
        {bezugBeet && (() => {
          const name = bezugBeet.flaeche?.label || 'Projektfläche'
          const t = {
            innen: { farbe: OK, text: `liegt in „${name}“` },
            teilweise: { farbe: WARN, text: `ragt über den Rand von „${name}“` },
            aussen: { farbe: WARN, text: 'liegt außerhalb der Projektfläche dieses Projekts' },
            keine_projektflaeche: { farbe: MUTED, text: 'für dieses Projekt ist keine Projektfläche gezeichnet' },
          }[bezugBeet.status]
          return (
            <div data-test="flaechenbezug" style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: FG }}>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: t.farbe, flexShrink: 0 }} />
              <span>{t.text}</span>
            </div>
          )
        })()}

        {/* Umfangsschwelle: eine Zeile, Begründung zum Aufklappen. Berechnet,
            als Berechnung gekennzeichnet, keine Rechtsauskunft. */}
        {schutz && (
          <div data-test="detail-schutz" style={{ border: `1px solid ${BORDER}`, borderRadius: 8 }}>
            <button type="button" onClick={() => setSchutzOffen(o => !o)} aria-expanded={schutzOffen}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: hoch, padding: '6px 10px', background: 'transparent', border: 'none', color: FG, cursor: 'pointer', fontSize: 13, fontFamily: SANS, textAlign: 'left' }}>
              <Scale size={15} color={MUTED} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                Umfangsschwelle nach BaumSchVO {schutz.status === 'unbestimmbar' ? 'nicht bestimmbar' : schutz.status === 'erreicht' ? 'erreicht' : 'nicht erreicht'}
              </span>
              <ChevronDown size={15} color={MUTED} style={{ flexShrink: 0, transform: schutzOffen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
            </button>
            {schutzOffen && (
              <div style={{ padding: '0 10px 10px 33px', fontSize: 12, lineHeight: 1.5, color: MUTED }}>
                {schutz.status === 'unbestimmbar' ? schutz.grund : (
                  <>
                    <span style={{ fontFamily: MONO, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em' }}>berechnet · </span>
                    {schutz.verglichenCm} cm gegen Schwelle {schutz.schwelleCm} cm
                    {stammform ? ' (stärkster Stamm bei Mehrstämmigkeit)' : ' (einstämmig)'}. Der tatsächliche
                    Schutz hängt zusätzlich von der Baumart und den Ausnahmen in § 2 Abs. 3 ab.
                    Das ist keine Rechtsauskunft.{' '}
                    <a href={schutz.quelle.url} target="_blank" rel="noreferrer" style={{ color: A }}>{schutz.quelle.kurzname}</a>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3 · Hauptknopf */}
        {haupt === 'kontrolle' && kontrolle === null && (
          <button type="button" data-test="detail-hauptknopf" onClick={() => setKontrolle(heuteIso())} style={hauptStil}>
            <ClipboardCheck size={17} /> Kontrolle eintragen
          </button>
        )}
        {haupt === 'kontrolle' && kontrolle !== null && (
          <div data-test="detail-kontrolle" style={{ border: `1px solid ${BORDER}`, borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: FG }}>Datum der Kontrolle</label>
            <DateInput value={kontrolle} onChange={setKontrolle} max={heuteIso()} style={{ minHeight: 44 }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" data-test="detail-kontrolle-speichern" onClick={kontrolleSpeichern} disabled={!kontrolle || kontrolle > heuteIso()}
                style={{ ...hauptStil, flex: 1, width: 'auto', opacity: !kontrolle || kontrolle > heuteIso() ? 0.5 : 1 }}>
                <Check size={16} /> Speichern
              </button>
              <button type="button" onClick={() => setKontrolle(null)} style={{ ...zweitStil, minHeight: 44 }}>Abbrechen</button>
            </div>
            {/* Am Ort der Eingabe steht, was mit „Kontrolle“ gemeint ist. */}
            <div style={{ fontSize: 12, lineHeight: 1.5, color: MUTED }}>{KONTROLLE_HINWEIS}</div>
          </div>
        )}
        {haupt === 'florales' && (
          <button type="button" data-test="detail-hauptknopf" onClick={nachFlorales} style={hauptStil}>
            <Flower2 size={17} /> In Florales™ planen
          </button>
        )}
        {haupt === 'bearbeiten' && (
          <button type="button" data-test="detail-hauptknopf" onClick={onEdit} style={hauptStil}>
            <Pencil size={16} /> Bearbeiten
          </button>
        )}
        {haupt === 'projekt' && (
          <button type="button" data-test="detail-hauptknopf" onClick={onGoProject} style={hauptStil}>
            <FolderOpen size={17} /> Projekt öffnen
          </button>
        )}

        {/* 4 · Angaben: Notizen und freie Felder */}
        {angaben.length > 0 && (
          <div data-test="detail-angaben" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {angaben.map(([k, v]) => <Row key={k} k={k} v={v} />)}
            {hatAltangabe && (
              <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.45 }}>
                Altangaben stammen aus früheren Erfassungen ohne Verfahren und ohne Person; die Skalen dazu sind entfernt.
              </div>
            )}
          </div>
        )}

        {/* 5 · Verlauf */}
        {ereignisse.length > 0 && (
          <div data-test="detail-verlauf">
            <Ueberschrift>Verlauf</Ueberschrift>
            {ereignisse.slice(0, 4).map(e => (
              <div key={e.was} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '2px 0', color: FG }}>
                <span style={{ fontFamily: MONO, fontSize: 12, color: MUTED, minWidth: 78, fontVariantNumeric: 'tabular-nums' }}>{e.datum}</span>
                <span>{e.was}</span>
              </div>
            ))}
          </div>
        )}

        {/* Fotos: bei Flächen direkt sichtbar, mehrere auf einmal wählbar */}
        {istFlaeche && (
          <div data-test="detail-fotos">
            <Ueberschrift>Fotos</Ueberschrift>
            <FeaturePhotos feature={feature} isAdmin={isAdmin} canCapture={canCapture} onUpdateProperties={onUpdateProperties} hoch={hoch} />
          </div>
        )}

        {/* 6 · Mehr: Werkzeuge und Verwaltung */}
        <div ref={mehrRef} style={{ borderTop: `1px solid ${BORDER}`, margin: '0 -16px', padding: '0 16px' }}>
          <button type="button" data-test="detail-mehr" onClick={() => setMehr(o => !o)} aria-expanded={mehr}
            style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '6px 0', background: 'transparent', border: 'none', color: FG, cursor: 'pointer', fontSize: 14, fontWeight: 600, fontFamily: SANS, textAlign: 'left' }}>
            <Ellipsis size={17} color={MUTED} />
            <span style={{ flex: 1 }}>Mehr</span>
            <span style={{ fontSize: 12, fontWeight: 400, color: MUTED }}>{mehr ? '' : 'Analysen, Fotos, Bearbeiten'}</span>
            <ChevronDown size={16} color={MUTED} style={{ transform: mehr ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>

          {mehr && (
            <div data-test="detail-mehr-inhalt" style={{ display: 'flex', flexDirection: 'column' }}>
              {m?.centroid && (
                <Zeile Icon={Sun} titel="Sonne und Licht" stand={licht ? licht.label : 'nicht berechnet'} offen={zeile === 'sonne'} onClick={() => umschalten('sonne')} hoch={hoch} test="zeile-sonne">
                  <SunAnalysis feature={feature} centroid={m.centroid} flaecheM2={m.area_m2 || 0} canCapture={canCapture} onUpdateProperties={onUpdateProperties} hoch={hoch} />
                </Zeile>
              )}
              {inBerlin && (
                <Zeile Icon={CloudRain} titel="Starkregen" stand={regen ? regen.label : 'nicht geprüft'} offen={zeile === 'regen'} onClick={() => umschalten('regen')} hoch={hoch} test="zeile-regen">
                  <RainCheck feature={feature} centroid={m.centroid} canCapture={canCapture} onUpdateProperties={onUpdateProperties} hoch={hoch} />
                </Zeile>
              )}
              {onReport && m?.centroid && (
                <Zeile Icon={FileText} titel="Klima-Steckbrief öffnen" onClick={onReport} hoch={hoch} test="zeile-steckbrief" />
              )}
              {linkedPlans.length > 0 && (
                <Zeile Icon={Flower2} titel="Pflanzpläne" stand={`${linkedPlans.length}`} offen={zeile === 'plaene'} onClick={() => umschalten('plaene')} hoch={hoch} test="zeile-plaene">
                  {linkedPlans.map(pp => (
                    <button key={pp.id} type="button" onClick={() => onOpenPlan?.(pp)}
                      style={{ ...zweitStil, width: '100%', justifyContent: 'flex-start', marginBottom: 6 }}>
                      <Sprout size={15} color={A} style={{ flexShrink: 0 }} />
                      <span style={{ flex: 1, textAlign: 'left', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pp.titel}</span>
                      <span style={{ fontSize: 12, color: MUTED, whiteSpace: 'nowrap' }}>{PLAN_STATUS_LABELS[pp.status] || pp.status} · {pp.positionen?.length || 0} Arten</span>
                    </button>
                  ))}
                </Zeile>
              )}
{!istFlaeche && (
                              <Zeile Icon={Camera} titel="Fotos" stand={fotos ? `${fotos}` : 'keine'} offen={zeile === 'fotos'} onClick={() => umschalten('fotos')} hoch={hoch} test="zeile-fotos">
                <FeaturePhotos feature={feature} isAdmin={isAdmin} canCapture={canCapture} onUpdateProperties={onUpdateProperties} hoch={hoch} />
              </Zeile>
              )}
              {alleMasse.length > 0 && (
                <Zeile Icon={Ruler} titel="Alle Maße" offen={zeile === 'masse'} onClick={() => umschalten('masse')} hoch={hoch} test="zeile-masse">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {alleMasse.map(([k, v]) => <Row key={k} k={k} v={v} mono />)}
                  </div>
                </Zeile>
              )}
              {isTree && (
                <Zeile Icon={Info} titel="Hinweise zu Kontrolle und Vitalität" offen={zeile === 'hinweise'} onClick={() => umschalten('hinweise')} hoch={hoch} test="zeile-hinweise">
                  <div style={{ fontSize: 12, lineHeight: 1.5, color: MUTED, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div>{KONTROLLE_HINWEIS}</div>
                    <div>
                      Vitalitätsstufe: {ROLOFF_VS.abgrenzung}{' '}
                      <a href={ROLOFF_VS.quelle.url} target="_blank" rel="noreferrer" style={{ color: A }}>{ROLOFF_VS.quelle.kurzname}</a>
                    </div>
                  </div>
                </Zeile>
              )}
              {canCapture && haupt !== 'bearbeiten' && (
                <Zeile Icon={Pencil} titel="Bearbeiten" onClick={onEdit} hoch={hoch} test="zeile-bearbeiten" />
              )}
              {project && haupt !== 'projekt' && (
                <Zeile Icon={FolderOpen} titel="Projekt öffnen" stand={project.name} onClick={onGoProject} hoch={hoch} test="zeile-projekt" />
              )}
              {isAdmin && (
                <Zeile Icon={Trash2} titel={`${info.label} löschen`} onClick={onDelete} hoch={hoch} farbe={DANGER} test="zeile-loeschen" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Ueberschrift({ children }) {
  return <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>{children}</div>
}

function Kennwert({ label, wert, einheit, zusatz, breit, klein, leise, test }) {
  return (
    <div data-test={test} style={{ background: SURFACE_2, borderRadius: 8, padding: '8px 10px', minWidth: 0, gridColumn: breit ? '1 / -1' : undefined }}>
      <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: klein ? 14 : 17, fontWeight: 600, color: leise ? MUTED : FG, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
        {wert}{einheit ? <span style={{ fontSize: 12, color: MUTED, fontWeight: 400 }}> {einheit}</span> : null}
      </div>
      {zusatz && <div style={{ fontSize: 11, color: MUTED, lineHeight: 1.35, marginTop: 1 }}>{zusatz}</div>}
    </div>
  )
}

/** Eine Zeile unter „Mehr“: mit Kindern klappt sie auf, ohne Kinder löst sie direkt aus. */
function Zeile({ Icon, titel, stand, offen, onClick, hoch, farbe = FG, test, children }) {
  const klappt = children != null
  return (
    <div data-test={test} style={{ borderTop: `1px solid ${BORDER}` }}>
      <button type="button" onClick={onClick} aria-expanded={klappt ? !!offen : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: hoch, padding: '6px 0', background: 'transparent', border: 'none', color: farbe, cursor: 'pointer', fontSize: 13, fontFamily: SANS, textAlign: 'left' }}>
        <Icon size={16} color={farbe === FG ? MUTED : farbe} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0 }}>{titel}</span>
        {stand && <span style={{ fontSize: 12, color: MUTED, maxWidth: '45%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stand}</span>}
        {klappt && <ChevronDown size={15} color={MUTED} style={{ flexShrink: 0, transform: offen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />}
      </button>
      {klappt && offen && <div style={{ padding: '2px 0 12px' }}>{children}</div>}
    </div>
  )
}

function Row({ k, v, mono }) {
  return (
    <div style={{ display: 'flex', gap: 10, fontSize: 13 }}>
      <span style={{ fontSize: 12, color: MUTED, width: 118, flexShrink: 0, paddingTop: 1 }}>{k}</span>
      <span style={{ color: FG, flex: 1, minWidth: 0, wordBreak: 'break-word', whiteSpace: 'pre-wrap', fontFamily: mono ? MONO : undefined, fontSize: mono ? 12 : undefined }}>{v}</span>
    </div>
  )
}
