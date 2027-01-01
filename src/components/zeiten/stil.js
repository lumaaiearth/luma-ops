// Feldstile der Zeiten-Seite (aus TimePage.jsx übernommen).
import { SURFACE, BORDER, FG, MUTED } from '../../lib/theme.js'

export const INPUT = {
  background: SURFACE, border: `1px solid ${BORDER}`,
  borderRadius: 6, padding: '9px 12px', color: FG,
  fontFamily: "'Geist', sans-serif", fontSize: 13, outline: 'none', width: '100%',
}
export const LABEL = {
  fontFamily: "'Geist Mono', monospace", fontSize: 10, color: MUTED,
  letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 5, display: 'block',
}
