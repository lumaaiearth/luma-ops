// Abrechnung: eigener Punkt in der Navigation der Geschäftsführung
// (Entscheidung Malte, 1.1.2027). Bisher lag der Bereich unter
// /time?bereich=abrechnung; die alte Adresse leitet hierher weiter.
//
// Die Seite ist in Abschnitte nach Gegenüber geordnet. Heute gibt es einen:
// „Kunden“ (Stunden und Material in Rechnung stellen, Berichte, Stundensätze).
// Später sollen Auszahlungen an Mitarbeitende und die Abrechnung von
// Subunternehmern und Materiallieferanten dazukommen; jeder bekommt dann einen
// eigenen Eintrag in ABSCHNITTE. Ab dem zweiten Abschnitt gehört darüber ein
// Umschalter, damit immer nur einer offen ist.
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useTime } from '../context/TimeContext.jsx'
import { Seite, PageHeader, SectionLabel } from '../components/ui.jsx'
import { SPACE } from '../lib/theme.js'
import { useIsMobile } from '../lib/useBreakpoint.js'
import { mehrzahl } from '../components/zeiten/format.js'
import Abrechnung from '../components/zeiten/Abrechnung.jsx'

const ABSCHNITTE = [
  { id: 'kunden', titel: 'Kunden', Inhalt: Abrechnung },
]

export default function AbrechnungPage() {
  const { isAdmin } = useAuth()
  const { entries } = useTime()
  const isMobile = useIsMobile(700)

  // Nur die Geschäftsführung. Alle anderen landen bei ihren Zeiten, auch über die direkte Adresse.
  if (!isAdmin) return <Navigate to="/time" replace />

  const offen = entries.filter(e => !e.invoice_id).length

  return (
    <Seite isMobile={isMobile}>
      <PageHeader title="Abrechnung" isMobile={isMobile}
        sub={entries.length > 0 && <span data-test="abrechnung-offen">{offen > 0 ? `${mehrzahl(offen, 'Zeiteintrag', 'Zeiteinträge')} noch nicht abgerechnet` : 'Alle Zeiteinträge sind abgerechnet.'}</span>} />
      {ABSCHNITTE.map(({ id, titel, Inhalt }) => (
        <section key={id} data-test={`abrechnung-${id}`} style={{ marginBottom: SPACE[6] }}>
          <SectionLabel style={{ marginBottom: SPACE[2] }}>{titel}</SectionLabel>
          <Inhalt />
        </section>
      ))}
    </Seite>
  )
}
