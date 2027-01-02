// „Zuletzt passiert“: groß der Ort mit dem jüngsten Ereignis, daneben der
// Verlauf der letzten Ereignisse über alle Orte.
import { CheckCircle2, Clock, ListChecks, Camera, TreeDeciduous, ClipboardCheck, PenLine, AlertTriangle, ChevronRight, MapPin } from 'lucide-react'
import { A, BORDER, FG, MUTED, SURFACE, SURFACE_2, WARN, DANGER, TEXT, SPACE, tint } from '../../lib/theme.js'
import { PanelLink } from '../ui.jsx'
import SpeicherBild from '../SpeicherBild.jsx'
import Kachel, { Leersatz } from './Kachel.jsx'
import Lageskizze from './Lageskizze.jsx'
import { wann, wannKurz, stunden, namen, anzahl } from './format.js'

const ZEICHEN = { einsatz: CheckCircle2, stunden: Clock, aufgabe: ListChecks, foto: Camera, baum: TreeDeciduous, kontrolle: ClipboardCheck, karte: PenLine, sensor: AlertTriangle }

/** Was geschah, in Teilen: „Stunden bestätigt“, „9 h“, „Heckenschnitt“ */
function wasGeschah(e) {
  return [e.titel, e.stunden ? stunden(e.stunden) : null, e.detail || null].filter(Boolean)
}
function werText(e, nameVon) {
  const liste = [...(e.werIds || []).map(nameVon), ...(e.werNamen || [])].filter(Boolean)
  if (!liste.length) return ''
  return e.werRolle === 'eingeteilt' ? `eingeteilt: ${namen(liste)}` : `von ${namen(liste)}`
}

/**
 * Die große Kachel.
 * @param {object} p
 * @param {object|null} p.ereignis   das jüngste Ereignis mit Ort
 * @param {{name:string, zeile?:string, lat?:number, lng?:number, flaechen?:object[], sensoren?:object[], link?:string, linkText?:string, fakten?:string[]}|null} p.ort
 * @param {string|null} [p.bild]     Foto zum Ort, falls es eines gibt
 */
export function ZuletztKachel({ ereignis, ort, bild, nameVon, farben, isMobile, onOeffnen, jetzt = new Date() }) {
  if (!ereignis || !ort) {
    return (
      <Kachel titel="Zuletzt passiert" data-test="zentrale-zuletzt">
        <Leersatz data-test="zuletzt-leer">Noch ist nichts passiert, das hier stehen könnte. Sobald ein Einsatz erledigt, Zeit gebucht oder ein Baum erfasst ist, erscheint es hier.</Leersatz>
      </Kachel>
    )
  }
  const Zeichen = ZEICHEN[ereignis.art] || CheckCircle2
  const teile = wasGeschah(ereignis)
  const wer = werText(ereignis, nameVon)
  const auffaellig = ereignis.art === 'sensor'
  const hatLage = (ort.flaechen || []).length > 0 || (ort.lat != null && ort.lng != null)

  return (
    <Kachel data-test="zentrale-zuletzt" innen={{ padding: 0, flexDirection: isMobile ? 'column-reverse' : 'row' }} style={{ minHeight: isMobile ? 0 : 300 }}>
      <div style={{ flex: '1 1 52%', minWidth: 0, padding: isMobile ? SPACE[4] : SPACE[5], display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: SPACE[2], fontSize: TEXT.sm, color: MUTED }}>
          <span style={{ fontWeight: 600, color: FG }}>Zuletzt passiert</span>
          <span data-test="zuletzt-wann">{wann(ereignis.ts, jetzt, ereignis.genau)}</span>
        </div>
        <h2 data-test="zuletzt-ort" style={{ margin: `${SPACE[3]} 0 0`, fontSize: isMobile ? 26 : 34, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1, color: FG, overflowWrap: 'anywhere' }}>
          {ort.name}
        </h2>
        {ort.zeile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[1], marginTop: SPACE[2], fontSize: TEXT.sm, color: MUTED }}>
            <MapPin size={13} style={{ flexShrink: 0 }} />{ort.zeile}
          </div>
        )}

        <div data-test="zuletzt-was" style={{ marginTop: SPACE[5], paddingTop: SPACE[3], borderTop: `1px solid ${BORDER}`, display: 'flex', gap: SPACE[3], alignItems: 'flex-start' }}>
          <span style={{ width: 32, height: 32, borderRadius: '50%', background: tint(auffaellig ? WARN : A, 10), color: auffaellig ? (ereignis.stufe === 'critical' ? DANGER : WARN) : A, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <Zeichen size={16} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: TEXT.lg, fontWeight: 600, color: FG, lineHeight: 1.3 }}>
              {teile[0]}{teile.length > 1 && <span style={{ fontWeight: 400 }}> · {teile.slice(1).join(' · ')}</span>}
            </div>
            {wer && <div style={{ fontSize: TEXT.sm, color: MUTED, marginTop: 2 }}>{wer}</div>}
          </div>
        </div>

        {ort.fakten?.length > 0 && (
          <div data-test="zuletzt-fakten" style={{ marginTop: SPACE[4], fontSize: TEXT.sm, color: MUTED, lineHeight: 1.5 }}>
            {ort.fakten.join(' · ')}
          </div>
        )}
        <div style={{ marginTop: 'auto', paddingTop: SPACE[4] }}>
          {ort.link && <PanelLink icon={ChevronRight} onClick={() => onOeffnen?.(ort.link)} style={{ fontSize: TEXT.sm }}>{ort.linkText || 'Zum Projekt'}</PanelLink>}
        </div>
      </div>

      {(bild || hatLage) && (
        <div style={{ flex: '1 1 48%', minWidth: 0, minHeight: isMobile ? 180 : 0, height: isMobile ? 180 : 'auto', position: 'relative', borderLeft: isMobile ? 'none' : `1px solid ${BORDER}`, borderBottom: isMobile ? `1px solid ${BORDER}` : 'none', background: SURFACE_2 }}>
          {bild
            ? <SpeicherBild src={bild} alt={`Foto: ${ort.name}`} data-test="zuletzt-foto" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            : <Lageskizze flaechen={ort.flaechen} sensoren={ort.sensoren} lat={ort.lat} lng={ort.lng} farben={farben} style={{ position: 'absolute', inset: 0 }} />}
        </div>
      )}
    </Kachel>
  )
}

/**
 * Der Verlauf: die letzten Ereignisse über alle Orte.
 * @param {object} p
 * @param {object[]} p.ereignisse   ohne das Ereignis der großen Kachel
 * @param {(ort:object|null)=>string} p.ortName
 */
export function VerlaufKachel({ ereignisse, ortName, nameVon, onOeffnen, max = 5, jetzt = new Date() }) {
  const liste = (ereignisse || []).slice(0, max)
  return (
    <Kachel titel="Verlauf" data-test="zentrale-verlauf" innen={{ paddingTop: SPACE[2], paddingBottom: SPACE[2] }}>
      {liste.length === 0 ? (
        <Leersatz data-test="verlauf-leer" style={{ paddingTop: SPACE[2] }}>Sonst ist bisher nichts festgehalten.</Leersatz>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {liste.map((e, i) => {
            const Zeichen = ZEICHEN[e.art] || CheckCircle2
            const teile = wasGeschah(e)
            const meta = [ortName(e.ort), werText(e, nameVon)].filter(Boolean).join(' · ')
            const farbe = e.art === 'sensor' ? (e.stufe === 'critical' ? DANGER : WARN) : MUTED
            return (
              <li key={e.id} data-test="verlauf-zeile" data-art={e.art} style={{ position: 'relative' }}>
                {/* Der Strich verbindet die Zeichen zu einer Zeitlinie */}
                {i < liste.length - 1 && <span aria-hidden="true" style={{ position: 'absolute', left: 11, top: 34, bottom: -10, width: 1, background: BORDER }} />}
                <button type="button" onClick={() => e.link && onOeffnen?.(e.link)} className="lu-tap"
                  style={{ all: 'unset', boxSizing: 'border-box', cursor: e.link ? 'pointer' : 'default', display: 'flex', gap: SPACE[3], width: '100%', padding: `${SPACE[2]} 0`, alignItems: 'flex-start' }}>
                  <span style={{ width: 24, height: 24, borderRadius: '50%', background: SURFACE, border: `1px solid ${BORDER}`, color: farbe, display: 'grid', placeItems: 'center', flexShrink: 0, position: 'relative' }}>
                    <Zeichen size={12} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: TEXT.base, color: FG, lineHeight: 1.35 }}>
                      <span style={{ fontWeight: 600 }}>{teile[0]}</span>{teile.length > 1 && <> · {teile.slice(1).join(' · ')}</>}
                    </span>
                    {meta && <span style={{ display: 'block', fontSize: TEXT.xs, color: MUTED, marginTop: 1 }}>{meta}</span>}
                  </span>
                  <span style={{ fontSize: TEXT.xs, color: MUTED, flexShrink: 0, paddingTop: 2, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{wannKurz(e.ts, jetzt, e.genau)}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </Kachel>
  )
}

/** Fakten zum Ort in Worten, nur was zählbar vorliegt. */
export function ortFakten({ geplant = 0, offeneAufgaben = 0, sensoren = 0, auffaellig = 0, baeume = 0 }) {
  return [
    geplant > 0 && `${anzahl(geplant, 'Einsatz', 'Einsätze')} geplant`,
    offeneAufgaben > 0 && `${anzahl(offeneAufgaben, 'Aufgabe', 'Aufgaben')} offen`,
    baeume > 0 && `${anzahl(baeume, 'Baum', 'Bäume')} im Kataster`,
    sensoren > 0 && (auffaellig > 0 ? `${anzahl(sensoren, 'Sensor', 'Sensoren')}, ${auffaellig} auffällig` : `${anzahl(sensoren, 'Sensor', 'Sensoren')} im Rahmen`),
  ].filter(Boolean)
}
