import { useNavigate } from 'react-router-dom'
import { A, SURFACE, SURFACE_2, BORDER, FG, MUTED, SPACE, TEXT, RADIUS } from '../lib/theme.js'
import { TrendingUp, Leaf, Bug, FlaskConical, ChevronRight, Droplets, TreePine } from 'lucide-react'
import { Seite, PageHeader, SectionLabel, EmptyState } from '../components/ui.jsx'
import { useBreakpoint } from '../lib/useBreakpoint.js'

const ANALYSES = [
  {
    id: 'eps-markt-2025',
    title: 'EPS Markt & Wettbewerb',
    subtitle: 'Eichenprozessionsspinner Bekämpfung',
    region: 'Berlin-Brandenburg',
    date: 'Juni 2025',
    tags: ['Marktanalyse', 'Wettbewerb', 'Strategie'],
    icon: Bug,
    kpis: [
      { label: 'Aktive Anbieter', value: '30–50' },
      { label: 'Marktwachstum p.a.', value: '+12%' },
      { label: 'Ø Preis/Baum Bt', value: '€20–45' },
    ],
    description: 'Vollständige Analyse des EPS-Markts: Wettbewerber, Preismodelle, Methoden (mechanisch, biologisch, chemisch) und strategische Empfehlungen für LUMA.',
    route: '/analyse/eps-markt-2025',
  },
  {
    id: 'bodenbiodiversitaet',
    title: 'Bodenbiodiversität für Stadtbäume',
    subtitle: 'Lebendiger Boden, resiliente Bäume',
    region: 'Berlin & Deutschland',
    date: 'Juni 2026',
    tags: ['Bodenökologie', 'Stadtbäume', 'Klimaresilienz'],
    icon: TreePine,
    kpis: [
      { label: 'Stadtbäume gefährdet', value: '70 %' },
      { label: 'Biopore kostet', value: '< 100 €' },
      { label: 'Berliner Bäume', value: '439.000' },
    ],
    description: 'Warum Bodenbiodiversität der entscheidende Faktor für klimaresilientere Stadtbäume ist — und wie Bioporen, Mulch und Mykorrhiza helfen. Mit LUMA-Felddaten aus dem Preußenpark.',
    route: '/analyse/artikel/bodenbiodiversitaet',
  },
  {
    id: 'schwammstaedte',
    title: 'Schwammstädte & Bodeninfiltration',
    subtitle: 'Urbane Grünflächen gegen Starkregen',
    region: 'Berlin & Europa',
    date: 'Juni 2026',
    tags: ['Schwammstadt', 'Starkregen', 'Bodeninfiltration'],
    icon: Droplets,
    kpis: [
      { label: 'Versiegelung D', value: '45 %' },
      { label: 'Schäden 2024', value: '2,6 Mrd €' },
      { label: 'Infiltrationsverlust', value: '−90 %' },
    ],
    description: 'Wie Böden bei Extremregen versagen, was Schwammstädte leisten und warum Bioporen und Mulchen die kostengünstigsten Klimaanpassungsmaßnahmen sind. Berliner Regenwasseragentur & LUMA-Daten.',
    route: '/analyse/artikel/schwammstaedte',
  },
  {
    id: 'schwammstadt-bodeninfiltration-berlin',
    title: 'Die Schwammstadt — Wenn Böden wieder atmen lernen',
    subtitle: 'Berlins Kampf gegen Extremregen und urbane Überflutung',
    region: 'Berlin & Deutschland',
    date: 'Juni 2026',
    tags: ['Schwammstadt', 'Klimaanpassung', 'Bioporen', 'Berlin'],
    icon: Droplets,
    kpis: [
      { label: 'Berlin versiegelt', value: '33,9 %' },
      { label: 'Infiltrationsverbesserung', value: 'bis 400 %' },
      { label: 'Schaden 2024', value: '2,6 Mrd €' },
    ],
    description: 'Berlins Böden sind zu fast 34 Prozent versiegelt. Die Schwammstadt-Philosophie und Bodenverbesserung durch Bioporen, Mulchen und organische Substanz. Mit aktuellen Copernicus-Klimadaten 2025.',
    route: '/analyse/artikel/schwammstadt-bodeninfiltration-berlin',
  },
  {
    id: 'urbane-biodiversitaet-heimische-pflanzen',
    title: 'Heimische Pflanzen als Lebensader der Stadt',
    subtitle: 'Warum urbane Artenvielfalt nur mit standortgerechter Bepflanzung funktioniert',
    region: 'Berlin & Deutschland',
    date: 'Juni 2026',
    tags: ['Biodiversität', 'Heimische Pflanzen', 'Miyawaki', 'Insektenschutz'],
    icon: Leaf,
    kpis: [
      { label: 'Insektenbiomasse-Rückgang', value: '−76 %' },
      { label: 'Exklusiv auf heimischen Bäumen', value: '32 %' },
      { label: 'LUMA-Pflanzpalette', value: '73 Arten' },
    ],
    description: 'Während Europa 76 % seiner Fluginsekten verloren hat, reagiert das Stadtgrün noch mit ornamentalen Exoten. Heimische Pflanzen und die Miyawaki-Methode als evidenzbasierte Antwort.',
    route: '/analyse/artikel/urbane-biodiversitaet-heimische-pflanzen',
  },
  {
    id: 'eichenprozessionsspinner-biologische-bekaempfung',
    title: 'EPS ohne Gift',
    subtitle: 'Biologische Bekämpfung des Eichenprozessionsspinners mit Bacillus thuringiensis',
    region: 'Berlin & Deutschland',
    date: 'Juni 2026',
    tags: ['EPS', 'Bacillus thuringiensis', 'Biologische Bekämpfung', 'Stadtbäume'],
    icon: Bug,
    kpis: [
      { label: 'Btk Wirkungsgrad', value: '70–90 %' },
      { label: 'EPS Brennhaare/Nest', value: '700.000' },
      { label: 'Eichen gespritzt Bayern 2020', value: '>20.000' },
    ],
    description: 'Der EPS breitet sich klimabedingt weiter aus. Bacillus thuringiensis bietet 70–90 % Wirkungsgrad ohne Ökosystemschaden. Berlins Stufenmodell und LUMAs Bio-First-Ansatz als Marktchance.',
    route: '/analyse/artikel/eichenprozessionsspinner-biologische-bekaempfung',
  },
]

const COMING_SOON = [
  { title: 'Bienen & Bestäuber Markt', icon: Leaf, desc: 'Nachfrage, Förderprogramme, Stadtbegrünung' },
  { title: 'Baumpflege Preisspiegel', icon: TrendingUp, desc: 'Berliner Baumpflege-Markt & Preise' },
  { title: 'Pestizid-Alternativen', icon: FlaskConical, desc: 'Biologische Mittel, Zulassungen, Kosten' },
]

export default function AnalysePage() {
  const navigate = useNavigate()
  const bp = useBreakpoint()
  const isMobile = bp === 'xs' || bp === 'sm'

  return (
    <Seite isMobile={isMobile}>
      <PageHeader title="Analysen" isMobile={isMobile}
        sub="Studien zu Märkten, Wettbewerb und den Fachthemen von LUMA, zum Nachlesen und Weitergeben." />

      {ANALYSES.length === 0 ? (
        <EmptyState icon={TrendingUp} title="Noch keine Analysen"
          hint="Hier stehen fertige Studien mit ihren wichtigsten Zahlen. Eine neue erscheint, sobald sie veröffentlicht ist." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(320px, 1fr))', gap: SPACE[4], marginBottom: SPACE[7] }}>
          {ANALYSES.map(a => (
            <AnalysisCard key={a.id} analysis={a} onClick={() => navigate(a.route || `/analyse/${a.id}`)} />
          ))}
        </div>
      )}

      <SectionLabel style={{ marginBottom: SPACE[3] }}>In Vorbereitung</SectionLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE[2] }}>
        {COMING_SOON.map(c => {
          const Icon = c.icon
          return (
            <div key={c.title} style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], padding: `${SPACE[2]} ${SPACE[3]}`, color: MUTED, fontSize: TEXT.base }}>
              <Icon size={15} style={{ flexShrink: 0 }} />
              <span style={{ color: FG, fontWeight: 500 }}>{c.title}</span>
              <span style={{ fontSize: TEXT.sm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.desc}</span>
            </div>
          )
        })}
      </div>
    </Seite>
  )
}

function AnalysisCard({ analysis: a, onClick }) {
  const Icon = a.icon
  return (
    <div onClick={onClick} role="link" tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') onClick() }}
      className="lu-card lu-clickable"
      style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.lg, padding: SPACE[5], display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], marginBottom: SPACE[3] }}>
        <Icon size={18} color={A} style={{ flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: TEXT.lg, fontWeight: 600, color: FG, letterSpacing: '-0.01em' }}>{a.title}</div>
          <div style={{ fontSize: TEXT.xs, color: MUTED, marginTop: 2 }}>{a.region} · {a.date}</div>
        </div>
      </div>

      <p style={{ fontSize: TEXT.base, color: MUTED, lineHeight: 1.6, margin: `0 0 ${SPACE[4]}` }}>{a.description}</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: SPACE[2], marginBottom: SPACE[4], marginTop: 'auto' }}>
        {a.kpis.map(k => (
          <div key={k.label} style={{ background: SURFACE_2, borderRadius: RADIUS.md, padding: '10px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: TEXT.md, fontWeight: 600, color: FG, letterSpacing: '-0.01em' }}>{k.value}</div>
            <div style={{ fontSize: TEXT['2xs'], color: MUTED, marginTop: 2, lineHeight: 1.3 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2, color: A, fontSize: TEXT.base, fontWeight: 600 }}>
        Lesen <ChevronRight size={14} />
      </div>
    </div>
  )
}
