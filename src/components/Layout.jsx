import { useState, useEffect, useRef } from 'react'
import LumaLogo, { LumaZeichen } from './LumaLogo.jsx'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { LayoutDashboard, CalendarDays, Radio, Users, Settings, LogOut, Clock, Map, Database, FolderOpen, MoreHorizontal, BarChart2, Flower2, ListTodo, UserCircle, Search, PanelLeftOpen, PanelLeftClose, Radar, Sprout, Thermometer, TreeDeciduous, ClipboardList, Receipt } from 'lucide-react'
import { A, BG, SURFACE, BORDER, FG, MUTED, A14 } from '../lib/theme.js'
import { Avatar, MONO, SANS } from './ui.jsx'
import GlobalSearch from './GlobalSearch.jsx'

// Navigation: vier Gruppen, so wenige Einträge wie möglich (Vergleichsstudie 1.1.2027, Maßnahme 1).
// Baumkataster liegt in BIOME™ (Umschalter Karte/Bestand), das Klima-Dashboard bei den Sensoren.
const NAV_GROUPS = [
  {
    label: 'Heute',
    items: [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
      // Offene Aufgaben bewusst ÜBER den Einsätzen (Wunsch Malte, 2026-07)
      { to: '/tasks',     icon: ListTodo,        label: 'Offene Aufgaben', short: 'Aufgaben' },
      // Einsätze-Hub bündelt Liste + Kalender + Wochenplan (Umschalter im Hub)
      { to: '/einsaetze', icon: CalendarDays,    label: 'Einsätze' },
      { to: '/time',      icon: Clock,           label: 'Zeiten' },
    ],
  },
  {
    label: 'Werkzeuge',
    items: [
      { to: '/biome',    icon: Map,     label: 'BIOME™' },
      { to: '/planning', icon: Flower2, label: 'Florales™' },
      { to: '/mana',     icon: Radar,   label: 'MANA™' },
    ],
  },
  {
    label: 'Standorte',
    items: [
      // Pflegeplanung: Pläne, Kapazität, Plan/Ist, Angebote (docs/PFLEGEPLANUNG_KONZEPT.md)
      { to: '/pflege',  icon: Sprout,    label: 'Pflege' },
      { to: '/sensors', icon: Radio,     label: 'Sensoren' },
      { to: '/analyse', icon: BarChart2, label: 'Analysen' },
    ],
  },
  {
    label: 'Verwaltung',
    items: [
      { to: '/data',  icon: Database,   label: 'Stammdaten' },
      { to: '/team',  icon: Users,      label: 'Team' },
      // Abrechnung: nur Geschäftsführung (Entscheidung 1.1.2027). Später auch Auszahlungen,
      // Subunternehmer und Lieferanten, deshalb ein eigener Punkt statt eines Knopfs in „Zeiten“.
      { to: '/abrechnung', icon: Receipt, label: 'Abrechnung', nurAdmin: true },
      { to: '/drive', icon: FolderOpen, label: 'Drive' },
    ],
  },
]

const NAV_FLAT = NAV_GROUPS.flatMap(g => g.items)

// Navigation nach Rolle: Punkte mit `nurAdmin` sieht nur die Geschäftsführung.
// Gruppen, in denen danach nichts mehr steht, fallen ganz weg.
function navFuer(isAdmin) {
  return NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(i => isAdmin || !i.nurAdmin) }))
    .filter(g => g.items.length > 0)
}

// Mobile Bottom-Bar: Dashboard · Einsätze · Aufgaben; Rest im „Mehr"-Drawer
// „Zeiten“ gehört fest dazu: Stunden trägt das Team täglich ein.
const BOTTOM_NAV = [NAV_FLAT[0], NAV_FLAT[1], NAV_FLAT[2], NAV_FLAT.find(i => i.to === '/time')].filter(Boolean)

function SidebarLink({ to, icon: Icon, label, onNavigate }) {
  return (
    <NavLink to={to} onClick={onNavigate}
      className={({ isActive }) => `lu-nav${isActive ? ' active' : ''}`}
      style={({ isActive }) => ({
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '9px 12px', borderRadius: 6,
        textDecoration: 'none',
        fontFamily: SANS,
        fontSize: 14, fontWeight: isActive ? 500 : 400,
        color: isActive ? A : MUTED,
        background: isActive ? A14 : 'transparent',
      })}>
      <Icon size={16} />
      {label}
    </NavLink>
  )
}

/** Icon-Rail-Eintrag (Desktop): quadratisches Icon mit Tooltip rechts */
function RailLink({ to, icon: Icon, label }) {
  return (
    <NavLink to={to} data-tip={label} aria-label={label}
      className={({ isActive }) => `lu-tip lu-rail-link${isActive ? ' active' : ''}`}
      style={({ isActive }) => ({
        // Höhe folgt der Fensterhöhe, damit bei 800 px (MacBook Air) alle Punkte sichtbar bleiben
        width: 42, height: 'clamp(28px, 3.7vh, 42px)', borderRadius: 13, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        textDecoration: 'none',
        color: isActive ? A : MUTED,
        background: isActive ? A14 : 'transparent',
      })}>
      <Icon size={19} />
    </NavLink>
  )
}

export default function Layout({ children, fullHeight = false }) {
  const { user, profile, displayName, logout, isAdmin } = useAuth()
  const initials = displayName ? displayName.slice(0, 2).toUpperCase() : '?'
  const gruppen = navFuer(isAdmin)
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef(null)
  // Desktop-Navigation auf-/zuklappbar: aufgeklappt mit Menünamen (220px),
  // zugeklappt als Icon-Rail (68px). Zustand bleibt gespeichert.
  const [navExpanded, setNavExpanded] = useState(() => {
    try { return localStorage.getItem('luma_nav_expanded') === '1' } catch { return false }
  })
  function toggleNav() {
    setNavExpanded(v => {
      try { localStorage.setItem('luma_nav_expanded', v ? '0' : '1') } catch {}
      return !v
    })
  }

  // Avatar-Menü schließt bei Klick außerhalb
  useEffect(() => {
    if (!userMenuOpen) return
    const h = e => { if (!userMenuRef.current?.contains(e.target)) setUserMenuOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [userMenuOpen])

  function handleLogout() {
    logout()
    navigate('/login')
  }

  const closeMobile = () => setMobileOpen(false)

  // Desktop: kompakte Icon-Rail im Stil moderner Dashboards
  const rail = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', background: SURFACE, borderRight: `1px solid ${BORDER}`, padding: '14px 0 12px', gap: 4 }}>
      {/* Brand-Mark */}
      <NavLink to="/dashboard" title="LUMA Ops" style={{ width: 42, height: 42, borderRadius: 14, background: A, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginBottom: 8, flexShrink: 0 }}>
        <LumaZeichen size={24} style={{ color: 'var(--luma-on-a)' }} />
      </NavLink>

      {/* Menü aufklappen */}
      <button onClick={toggleNav} data-tip="Menü aufklappen" aria-label="Menü aufklappen" className="lu-tip lu-rail-link"
        style={{ width: 42, height: 42, borderRadius: 13, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <PanelLeftOpen size={18} />
      </button>

      {/* Globale Suche (Cmd+K) */}
      <button onClick={() => window.__lumaSearch?.()} data-tip="Suchen  ⌘K" aria-label="Suchen" className="lu-tip lu-rail-link"
        style={{ width: 42, height: 42, borderRadius: 13, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginBottom: 6 }}>
        <Search size={18} />
      </button>

      {/* Nav-Gruppen als Icon-Stapel mit Trennlinien */}
      <nav style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'clamp(0px, 0.4vh, 4px)', overflowY: 'auto', paddingBottom: 4 }}>
        {gruppen.map((group, gi) => (
          <div key={group.label} style={{ display: 'contents' }}>
            {gi > 0 && <div style={{ width: 26, height: 1, background: BORDER, margin: '5px 0', flexShrink: 0 }} />}
            {group.items.map(item => <RailLink key={item.to} {...item} />)}
          </div>
        ))}
      </nav>

      <div style={{ width: 26, height: 1, background: BORDER, margin: '4px 0', flexShrink: 0 }} />
      {isAdmin && <RailLink to="/settings" icon={Settings} label="Einstellungen" />}

      {/* Avatar → Konto-Menü (überall erreichbar) */}
      <div ref={userMenuRef} style={{ position: 'relative', marginTop: 6 }}>
        <button onClick={() => setUserMenuOpen(v => !v)} aria-label="Konto-Menü" data-tip={userMenuOpen ? undefined : `${displayName}${profile?.rolle ? ` · ${profile.rolle}` : ''}`}
          className={userMenuOpen ? '' : 'lu-tip'}
          style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', borderRadius: '50%', display: 'flex' }}>
          <Avatar initials={initials} size={36} src={profile?.avatar_url || null} />
        </button>
        {userMenuOpen && (
          <div className="lu-fade-in" style={{ position: 'absolute', left: 52, bottom: 0, width: 210, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.35)', padding: 6, zIndex: 700 }}>
            <div style={{ padding: '8px 12px', borderBottom: `1px solid ${BORDER}`, marginBottom: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</div>
              <div style={{ fontFamily: MONO, fontSize: 9, color: MUTED }}>{profile?.rolle || ''}</div>
            </div>
            {[
              { icon: UserCircle, label: 'Mein Profil', onClick: () => { setUserMenuOpen(false); navigate('/profile') } },
              // Einstellungen sind der Geschäftsführung vorbehalten; die Seite weist alle anderen ohnehin ab.
              isAdmin && { icon: Settings, label: 'Einstellungen', onClick: () => { setUserMenuOpen(false); navigate('/settings') } },
              { icon: LogOut, label: 'Abmelden', onClick: handleLogout },
            ].filter(Boolean).map(item => (
              <button key={item.label} onClick={item.onClick} className="lu-nav"
                style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '8px 12px', borderRadius: 8, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: SANS, textAlign: 'left' }}>
                <item.icon size={15} /> {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  const renderSidebar = (desktop = false) => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: SURFACE, borderRight: `1px solid ${BORDER}` }}>
      {/* Brand */}
      <div style={{ padding: desktop ? '18px 14px 14px 20px' : '24px 20px 20px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <LumaLogo size={26} zusatz="Ops" />
        </div>
        {desktop && (
          <button onClick={toggleNav} title="Menü zuklappen" aria-label="Menü zuklappen" className="lu-rail-link"
            style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <PanelLeftClose size={17} />
          </button>
        )}
      </div>

      {/* Suche (nur Desktop-Variante — mobil gibt es die Topbar-Suche) */}
      {desktop && (
        <button onClick={() => window.__lumaSearch?.()} className="lu-btn-ghost"
          style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 10px 0', padding: '8px 12px', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', fontSize: 13, fontFamily: SANS }}>
          <Search size={14} /> Suchen… <span style={{ marginLeft: 'auto', fontFamily: MONO, fontSize: 9, opacity: 0.7 }}>⌘K</span>
        </button>
      )}

      {/* Nav — gruppiert */}
      <nav style={{ flex: 1, padding: '10px 8px', overflowY: 'auto' }}>
        {gruppen.map(group => (
          <div key={group.label} style={{ marginBottom: 14 }}>
            <div style={{ fontFamily: MONO, fontSize: 9, color: MUTED, letterSpacing: '0.16em', textTransform: 'uppercase', padding: '4px 12px 6px', opacity: 0.75 }}>
              {group.label}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {group.items.map(item => (
                <SidebarLink key={item.to} {...item} onNavigate={closeMobile} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Einstellungen + User */}
      <div style={{ padding: '10px 8px', borderTop: `1px solid ${BORDER}` }}>
        {isAdmin && <SidebarLink to="/settings" icon={Settings} label="Einstellungen" onNavigate={closeMobile} />}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginTop: 4 }}>
          <div onClick={() => { closeMobile(); navigate('/profile') }} style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }} title="Mein Profil">
            <Avatar initials={initials} size={28} src={profile?.avatar_url || null} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: FG, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName}</div>
              <div style={{ fontFamily: MONO, fontSize: 10, color: MUTED }}>{profile?.rolle}</div>
            </div>
          </div>
          <button onClick={handleLogout} title="Abmelden" className="lu-nav"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 6, background: 'transparent', border: 'none', cursor: 'pointer', color: MUTED, flexShrink: 0 }}>
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="luma-root" style={{ display: 'flex', overflow: 'hidden', background: BG }}>
      <style>{`
        /* body ist fixiert (index.html) → 100% entspricht exakt dem sichtbaren
           Viewport. 100vh/100dvh maßen in der WKWebView teils zu hoch und
           erzeugten die Layout-Lücke unter der Bottom-Nav. */
        .luma-root { height: 100%; }
        @media (max-width: 768px) {
          .desktop-sidebar { display: none !important; }
          /* Obere Leiste unter die iOS-Statusleiste/Notch schieben (Safe Area) */
          .mobile-topbar { display: flex !important; padding-top: calc(10px + env(safe-area-inset-top)) !important; }
          .mobile-bottom-nav { display: flex !important; }
          .main-content { padding-bottom: calc(60px + env(safe-area-inset-bottom)); }
          /* Vollbild-Seiten (Karte/Kalender) haben keine Topbar → Safe Area hier */
          .main-content.mc-full { padding-top: env(safe-area-inset-top); }
        }
        @media (min-width: 769px) {
          .mobile-topbar { display: none !important; }
          .mobile-bottom-nav { display: none !important; }
        }
      `}</style>

      {/* Desktop: aufgeklappte Sidebar mit Menünamen ODER kompakte Icon-Rail */}
      <div className="desktop-sidebar" style={{ width: navExpanded ? 220 : 68, flexShrink: 0, display: 'flex', flexDirection: 'column', transition: 'width 0.15s ease' }}>
        {navExpanded ? renderSidebar(true) : rail}
      </div>

      {/* Mobile full-menu overlay */}
      {mobileOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1100 }} onClick={closeMobile}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.65)' }} />
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 220 }} onClick={e => e.stopPropagation()}>
            {renderSidebar(false)}
          </div>
        </div>
      )}

      {/* Main area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
        {/* Mobile topbar — hidden on fullHeight pages (they have their own controls) */}
        {!fullHeight && (
          <div className="mobile-topbar" style={{ display: 'none', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderBottom: `1px solid ${BORDER}`, background: SURFACE, flexShrink: 0 }}>
            <LumaLogo size={22} zusatz="Ops" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={() => window.__lumaSearch?.()} aria-label="Suchen" style={{ width: 32, height: 32, borderRadius: 9, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Search size={16} />
              </button>
              <button onClick={() => navigate('/profile')} aria-label="Mein Profil" style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', borderRadius: '50%', display: 'flex' }}>
                <Avatar initials={initials} size={28} src={profile?.avatar_url || null} />
              </button>
            </div>
          </div>
        )}

        <main id="inhalt" className={`main-content lu-fade-in${fullHeight ? ' mc-full' : ''}`} style={{ flex: 1, overflowY: fullHeight ? 'hidden' : 'auto', display: fullHeight ? 'flex' : 'block', flexDirection: 'column' }}>
          {children}
        </main>

        {/* Mobile bottom navigation */}
        <div className="mobile-bottom-nav" style={{
          display: 'none', alignItems: 'center', justifyContent: 'space-around',
          borderTop: `1px solid ${BORDER}`, background: SURFACE,
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1000,
          height: 'calc(60px + env(safe-area-inset-bottom))',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}>
          {BOTTOM_NAV.map(({ to, icon: Icon, label, short }) => (
            <NavLink key={to} to={to}
              style={({ isActive }) => ({
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                padding: '6px 12px', borderRadius: 8, textDecoration: 'none',
                color: isActive ? A : MUTED, flex: 1,
                fontFamily: SANS,
              })}>
              {({ isActive }) => (
                <>
                  <Icon size={20} />
                  <span style={{ fontSize: 10, fontWeight: isActive ? 500 : 400 }}>{short || label}</span>
                </>
              )}
            </NavLink>
          ))}
          {/* More button */}
          <button onClick={() => setMobileOpen(true)}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '6px 12px', background: 'transparent', border: 'none', color: MUTED, flex: 1, cursor: 'pointer', fontFamily: SANS }}>
            <MoreHorizontal size={20} />
            <span style={{ fontSize: 10 }}>Mehr</span>
          </button>
        </div>
      </div>

      {/* Globale Suche — auf jeder Seite per Cmd+K / „/" erreichbar */}
      <GlobalSearch />
    </div>
  )
}

export { A, BG, SURFACE, BORDER, FG, MUTED } from '../lib/theme.js'
