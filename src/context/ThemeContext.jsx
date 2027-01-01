import { createContext, useContext, useState, useEffect } from 'react'

// ────────────────────────────────────────────────────────────────
// Zwei Themes der LUMA Corporate Identity (seit Januar 2027).
// Jedes Theme definiert drei Flächenebenen, damit Inhalte eine
// Tiefenordnung bekommen (vorher waren surface und card identisch —
// Karten hoben sich nur durch eine 1px-Linie vom Hintergrund ab):
//
//   bg         Seitenhintergrund (liegt hinten)
//   surface    Karten & Panels (angehoben)
//   surface-2  eingelassen: Tabellenkopf, Hover-Zeile, Inset-Blöcke
//   card       Overlays & Modals (ganz vorn)
// ────────────────────────────────────────────────────────────────

// Semantische Statusfarben: dunkle Themes teilen sich einen Satz,
// das helle Theme braucht kräftigere Töne für ausreichend Kontrast.
const SEMANTIC_DARK = {
  '--luma-ok':     '#22EAA7',
  '--luma-warn':   '#F5A623',
  '--luma-danger': '#F87171',
  '--luma-info':   '#6EA8C0',
  '--luma-on-a':   '#001219',   // Textfarbe auf Akzentflächen (helles Grün → dunkler Text)
}
const SEMANTIC_LIGHT = {
  '--luma-ok':     '#0C8A50',
  '--luma-warn':   '#B45309',
  '--luma-danger': '#DC2626',
  '--luma-info':   '#33678A',
  '--luma-on-a':   '#ffffff',   // dunkles Grün → weißer Text
}

// Elevation pro Schema: auf dunklem Grund trägt Schatten wenig, dort
// macht die hellere Fläche die Tiefe; auf hellem Grund umgekehrt.
const ELEV_DARK = {
  '--lu-elev-1': '0 1px 2px rgba(0,0,0,0.30)',
  '--lu-elev-2': '0 4px 14px rgba(0,0,0,0.40)',
  '--lu-elev-3': '0 24px 64px rgba(0,0,0,0.60)',
}
const ELEV_LIGHT = {
  '--lu-elev-1': '0 1px 2px rgba(16,24,40,0.06)',
  '--lu-elev-2': '0 4px 14px rgba(16,24,40,0.10)',
  '--lu-elev-3': '0 24px 60px rgba(16,24,40,0.18)',
}

// Semantik für die LUMA-Themes: Töne aus dem Farbsystem der CI (Tanne, Creme, Sand plus
// die Akzentreihe), so abgedunkelt bzw. aufgehellt, dass Text darauf 4,5:1 erreicht.
const SEMANTIC_LUMA_HELL = {
  '--luma-ok':     '#3F6B3A',
  '--luma-warn':   '#8A5A00',
  '--luma-danger': '#B5402A',
  '--luma-info':   '#2A7079',
  '--luma-on-a':   '#F2EDE1',   // Creme auf Tanne
}
const SEMANTIC_LUMA_DUNKEL = {
  '--luma-ok':     '#98BE60',
  '--luma-warn':   '#F0B32D',
  '--luma-danger': '#E8836B',
  '--luma-info':   '#7FC3CB',
  '--luma-on-a':   '#1F3D2E',   // Tanne auf Creme
}

// Seit Januar 2027 gibt es nur noch die zwei Themes der Corporate Identity.
// Grundfarben: Tanne #1F3D2E, Creme #F2EDE1, Sand #D9CDB8, Schwarz #111111, Weiß.
export const THEMES = [
  {
    id: 'luma',
    name: 'LUMA Hell',
    hint: 'Creme und Tanne · Standard',
    preview: ['#F2EDE1', '#1F3D2E'],
    scheme: 'light',
    vars: {
      '--luma-a':             '#1F3D2E',
      '--luma-bg':            '#F2EDE1',
      '--luma-surface':       '#FFFFFF',
      '--luma-surface-2':     '#F7F3EA',
      '--luma-card':          '#FFFFFF',
      '--luma-border':        'rgba(31,61,46,0.16)',
      '--luma-border-strong': 'rgba(31,61,46,0.32)',
      '--luma-fg':            '#111111',
      '--luma-muted':         'rgba(17,17,17,0.66)',
      '--luma-faint':         'rgba(17,17,17,0.42)',
      ...SEMANTIC_LUMA_HELL,
      ...ELEV_LIGHT,
    },
  },
  {
    id: 'luma-dunkel',
    name: 'LUMA Dunkel',
    hint: 'Tanne und Creme · für draußen bei wenig Licht',
    preview: ['#14271E', '#F2EDE1'],
    scheme: 'dark',
    vars: {
      '--luma-a':             '#F2EDE1',
      '--luma-bg':            '#14271E',
      '--luma-surface':       '#1F3D2E',
      '--luma-surface-2':     '#274A38',
      '--luma-card':          '#234434',
      '--luma-border':        'rgba(242,237,225,0.16)',
      '--luma-border-strong': 'rgba(242,237,225,0.30)',
      '--luma-fg':            '#F2EDE1',
      '--luma-muted':         'rgba(242,237,225,0.70)',
      '--luma-faint':         'rgba(242,237,225,0.45)',
      ...SEMANTIC_LUMA_DUNKEL,
      ...ELEV_DARK,
    },
  },
]

// Entfallene Themes auf das nächstliegende verbliebene abbilden —
// sonst landen bestehende Nutzer stumm auf dem Standard.
const RETIRED = {
  navy: 'luma-dunkel', ocean: 'luma-dunkel', violet: 'luma-dunkel', graphite: 'luma-dunkel', sunset: 'luma-dunkel',
  forest: 'luma-dunkel', terminal: 'luma-dunkel', sky: 'luma', light: 'luma', sand: 'luma',
}

const DEFAULT_THEME = 'luma'

function readStoredTheme() {
  let stored = null
  try { stored = localStorage.getItem('luma-theme') } catch { /* Storage gesperrt */ }
  if (!stored) return DEFAULT_THEME
  if (THEMES.some(t => t.id === stored)) return stored
  return RETIRED[stored] || DEFAULT_THEME
}

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(readStoredTheme)

  const theme = THEMES.find(t => t.id === themeId) || THEMES[0]

  useEffect(() => {
    const root = document.documentElement
    Object.entries(theme.vars).forEach(([k, v]) => root.style.setProperty(k, v))
    // native Controls (Selects, Scrollbars, Date-Picker) folgen dem Theme
    root.style.colorScheme = theme.scheme || 'dark'
    try { localStorage.setItem('luma-theme', theme.id) } catch { /* Storage gesperrt */ }
  }, [themeId, theme])

  function setTheme(id) { setThemeId(id) }

  // isLight kommt aus dem Schema, nicht aus einem Vergleich mit 'light' —
  // sonst gilt „Sand" fälschlich als dunkles Theme.
  const isLight = theme.scheme === 'light'

  return (
    <ThemeContext.Provider value={{ themeId: theme.id, theme, setTheme, themes: THEMES, isLight }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
