// Lage eines Standorts als Skizze: die eingezeichneten Flächen, Beete, Bäume
// und Sensoren lagerichtig, mit Maßstab und Nordpfeil. Ohne Kartenkacheln –
// es geht kein Standort an einen Kartendienst, und die Skizze steht sofort da.
// Gibt es keine Geometrie, bleibt nur der Punkt mit seinen Koordinaten.
import { useEffect, useRef, useState } from 'react'
import { A, BORDER, MUTED, SURFACE_2, tint } from '../../lib/theme.js'
import { MONO } from '../ui.jsx'
import { geometryParts } from '../../lib/mapSnapshot.js'

const RAND = 34

function massstab(meterJePx) {
  const ziel = meterJePx * 90
  const stufen = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
  const m = stufen.filter(s => s <= ziel).pop() || 1
  return { m, px: m / meterJePx, text: m >= 1000 ? `${m / 1000} km` : `${m} m` }
}

const ko = (v, pos, neg) => `${Math.abs(Number(v)).toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}° ${Number(v) >= 0 ? pos : neg}`

/**
 * @param {object} p
 * @param {Array<{feature_type:string, geometry:object}>} [p.flaechen]  map_features oder {feature_type:'area', geometry}
 * @param {Array<{lat:number,lng:number}>} [p.sensoren]
 * @param {number} [p.lat]
 * @param {number} [p.lng]
 * @param {{laub:string, wasser:string}} p.farben
 */
export default function Lageskizze({ flaechen = [], sensoren = [], lat, lng, farben, style }) {
  // Die Skizze füllt ihre Fläche in echten Pixeln: so sitzen Maßstab und
  // Nordpfeil immer im Bild, egal wie hoch die Kachel daneben wird.
  const halter = useRef(null)
  const [{ B, H }, setGroesse] = useState({ B: 400, H: 300 })
  useEffect(() => {
    const el = halter.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => {
      const b = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height)
      if (b > 40 && h > 40) setGroesse(alt => (alt.B === b && alt.H === h ? alt : { B: b, H: h }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const zeichnen = flaechen.filter(f => ['area', 'bed', 'tree'].includes(f.feature_type) && f.geometry)
  const messpunkte = sensoren.filter(s => s.lat != null && s.lng != null && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)))
  const punkte = []
  for (const f of zeichnen) for (const teil of geometryParts(f.geometry)) for (const ring of teil) for (const c of ring) punkte.push(c)
  for (const s of messpunkte) punkte.push([Number(s.lng), Number(s.lat)])
  const hatMitte = lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
  if (!punkte.length && !hatMitte) return null
  if (!punkte.length) punkte.push([Number(lng), Number(lat)])

  const lats = punkte.map(p => p[1]), lngs = punkte.map(p => p[0])
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2, lng0 = (Math.min(...lngs) + Math.max(...lngs)) / 2
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540
  // Mindestens 60 m Ausschnitt, damit ein einzelner Punkt nicht unendlich vergrößert wird.
  const breiteM = Math.max(60, (Math.max(...lngs) - Math.min(...lngs)) * kx)
  const hoeheM = Math.max(45, (Math.max(...lats) - Math.min(...lats)) * ky)
  const meterJePx = Math.max(breiteM / Math.max(40, B - 2 * RAND), hoeheM / Math.max(40, H - 2 * RAND))
  const xy = ([x, y]) => [B / 2 + ((x - lng0) * kx) / meterJePx, H / 2 - ((y - lat0) * ky) / meterJePx]
  const pfad = (geometry) => geometryParts(geometry).map(teil => teil.map(ring => ring.map((c, i) => `${i ? 'L' : 'M'}${xy(c).map(v => v.toFixed(1)).join(' ')}`).join('') + 'Z').join('')).join('')
  const ms = massstab(meterJePx)
  const raster = Math.max(20, ms.px)
  const linien = []
  for (let x = (B / 2) % raster; x < B; x += raster) linien.push(`M${x.toFixed(1)} 0V${H}`)
  for (let y = (H / 2) % raster; y < H; y += raster) linien.push(`M0 ${y.toFixed(1)}H${B}`)
  const nurPunkt = !zeichnen.length && !messpunkte.length
  const mitte = nurPunkt ? xy([Number(lng), Number(lat)]) : null
  const schrift = { font: `500 9px ${MONO}`, fill: MUTED, letterSpacing: '0.04em' }

  return (
    <div ref={halter} style={{ position: 'relative', width: '100%', height: '100%', minHeight: 180, overflow: 'hidden', ...style }}>
      <svg width={B} height={H} viewBox={`0 0 ${B} ${H}`} role="img"
        aria-label={nurPunkt ? 'Lage als Punkt mit Koordinaten' : 'Lageskizze mit den eingezeichneten Flächen'}
        style={{ display: 'block', position: 'absolute', inset: 0, background: SURFACE_2 }}>
        <path d={linien.join('')} stroke={BORDER} strokeWidth="0.6" fill="none" />
        {zeichnen.filter(f => f.feature_type === 'area').map((f, i) => (
          <path key={`a${i}`} d={pfad(f.geometry)} fill={tint(A, 7)} stroke={A} strokeWidth="1.4" fillRule="evenodd" strokeLinejoin="round" />
        ))}
        {zeichnen.filter(f => f.feature_type === 'bed').map((f, i) => (
          <path key={`b${i}`} d={pfad(f.geometry)} fill={tint(farben.laub, 45)} stroke={farben.laub} strokeWidth="1" fillRule="evenodd" strokeLinejoin="round" />
        ))}
        {zeichnen.filter(f => f.feature_type === 'tree').map((f, i) => {
          const [x, y] = xy(geometryParts(f.geometry)[0][0][0])
          return <circle key={`t${i}`} cx={x} cy={y} r="4.5" fill={farben.laub} stroke={SURFACE_2} strokeWidth="1.5" />
        })}
        {messpunkte.map((s, i) => {
          const [x, y] = xy([Number(s.lng), Number(s.lat)])
          return <g key={`s${i}`}><circle cx={x} cy={y} r="6" fill={SURFACE_2} stroke={farben.wasser} strokeWidth="1.5" /><circle cx={x} cy={y} r="2" fill={farben.wasser} /></g>
        })}
        {mitte && (
          <g stroke={A} strokeWidth="1.2" fill="none">
            <circle cx={mitte[0]} cy={mitte[1]} r="9" />
            <path d={`M${mitte[0] - 18} ${mitte[1]}H${mitte[0] - 4}M${mitte[0] + 4} ${mitte[1]}H${mitte[0] + 18}M${mitte[0]} ${mitte[1] - 18}V${mitte[1] - 4}M${mitte[0]} ${mitte[1] + 4}V${mitte[1] + 18}`} />
          </g>
        )}
        {/* Maßstab und Nord, in Mono wie auf den Plänen */}
        <g transform={`translate(14 ${H - 14})`}>
          <path d={`M0 -5V0H${ms.px.toFixed(1)}V-5`} stroke={A} strokeWidth="1.2" fill="none" />
          <text x={ms.px / 2} y="-8" textAnchor="middle" style={schrift}>{ms.text.toUpperCase()}</text>
        </g>
        <g transform={`translate(${B - 22} 24)`}>
          <path d="M0 -10L5 6L0 2L-5 6Z" fill={A} />
          <text y="18" textAnchor="middle" style={schrift}>N</text>
        </g>
        {hatMitte && <text x={B - 14} y={H - 14} textAnchor="end" style={schrift}>{ko(lat, 'N', 'S')} · {ko(lng, 'O', 'W')}</text>}
      </svg>
    </div>
  )
}
