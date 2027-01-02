// Rahmen einer Kachel in der Zentrale: ruhige Fläche, kleiner Titel, optional
// ein Textknopf rechts. Inhalt und Daten kommen von außen.
import { SURFACE, BORDER, FG, MUTED, TEXT, SPACE, RADIUS, ELEV } from '../../lib/theme.js'

export default function Kachel({ titel, zusatz, aktion, children, style, innen, ...rest }) {
  return (
    <section style={{
      background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.lg, boxShadow: ELEV[1],
      display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden', ...style,
    }} {...rest}>
      {(titel || aktion) && (
        <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: SPACE[3], padding: `${SPACE[4]} ${SPACE[4]} 0` }}>
          <h2 style={{ margin: 0, fontSize: TEXT.base, fontWeight: 600, color: FG, letterSpacing: '-0.01em' }}>
            {titel}
            {zusatz && <span style={{ fontWeight: 400, color: MUTED }}> · {zusatz}</span>}
          </h2>
          {aktion}
        </header>
      )}
      <div style={{ padding: SPACE[4], flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', ...innen }}>{children}</div>
    </section>
  )
}

/** Ein Satz statt eines leeren Diagramms. */
export function Leersatz({ children, style, ...rest }) {
  return <p style={{ margin: 0, fontSize: TEXT.sm, lineHeight: 1.5, color: MUTED, maxWidth: 460, ...style }} {...rest}>{children}</p>
}

/** Rahmen für Diagramm-Tooltips: Wert führt, Farbe steht als Strich daneben. */
export function TooltipRahmen({ titel, zeilen }) {
  return (
    <div style={{ background: 'var(--luma-card)', border: `1px solid ${BORDER}`, borderRadius: RADIUS.md, padding: `${SPACE[2]} ${SPACE[3]}`, boxShadow: ELEV[2], minWidth: 150 }}>
      <div style={{ fontSize: TEXT.xs, color: MUTED, marginBottom: SPACE[1] }}>{titel}</div>
      {zeilen.filter(Boolean).map(z => (
        <div key={z.name} style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], marginTop: 2 }}>
          <span style={{ width: 10, height: 2, borderRadius: 1, background: z.farbe, flexShrink: 0 }} />
          <span className="lu-num" style={{ fontSize: TEXT.sm, fontWeight: 600, color: FG }}>{z.wert}</span>
          <span style={{ fontSize: TEXT.xs, color: MUTED }}>{z.name}</span>
        </div>
      ))}
    </div>
  )
}

/** Nur für Vorlesehilfen sichtbar (Tabellenfassung eines Diagramms). */
export const NUR_VORLESEN = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
