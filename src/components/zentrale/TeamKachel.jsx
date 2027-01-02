// Team: wer diese Woche wie viele Stunden gebucht hat und wer heute wo
// eingeteilt ist. Die Stunden aller sieht nur die Geschäftsführung; alle
// anderen sehen an dieser Stelle ihre eigene Woche. Geld kommt nicht vor.
import { BORDER, FG, MUTED, SURFACE_2, TEXT, SPACE, RADIUS } from '../../lib/theme.js'
import { Avatar } from '../ui.jsx'
import { avatarFor } from '../../lib/people.js'
import Kachel, { Leersatz } from './Kachel.jsx'
import { stunden } from './format.js'

const uhr = (t) => String(t || '').slice(0, 5)
const kopf = { fontSize: TEXT.xs, fontWeight: 600, color: MUTED, margin: `0 0 ${SPACE[2]}` }

function Person({ person, size = 22 }) {
  return <Avatar initials={person?.initials || '?'} color={person?.color} size={size} title={person?.name} src={avatarFor(person?.id)} />
}

/**
 * @param {object} p
 * @param {boolean} p.alle                  true: Stunden je Person (Geschäftsführung)
 * @param {Array<{id:string,stunden:number}>} p.jePerson
 * @param {Array<{tag:string,stunden:number}>} p.jeTag      eigene Woche, Mo–So
 * @param {Array<{id:string,jobs:object[]}>} p.heute
 * @param {(id:string)=>object|null} p.personVon
 * @param {(id:string)=>string} p.projektName
 */
export default function TeamKachel({ alle, jePerson = [], jeTag = [], heute = [], heuteIso, personVon, projektName, farben }) {
  const groesste = Math.max(1, ...jePerson.map(p => p.stunden))
  const eigeneSumme = jeTag.reduce((s, t) => s + t.stunden, 0)
  const tagMax = Math.max(1, ...jeTag.map(t => t.stunden))

  return (
    <Kachel titel="Team" data-test="zentrale-team">
      {alle ? (
        <div data-test="team-stunden">
          <h3 style={kopf}>Stunden diese Woche</h3>
          {jePerson.length === 0 ? <Leersatz>Diese Woche ist noch keine Zeit gebucht.</Leersatz> : (
            <div role="list" style={{ display: 'grid', gap: SPACE[2] }}>
              {jePerson.map(p => {
                const person = personVon(p.id)
                return (
                  <div role="listitem" key={p.id} data-test="team-balken" style={{ display: 'grid', gridTemplateColumns: '22px minmax(0, 76px) minmax(0, 1fr) auto', alignItems: 'center', gap: SPACE[2] }}>
                    <Person person={person} />
                    <span style={{ fontSize: TEXT.sm, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person?.name || 'Unbekannt'}</span>
                    <span style={{ height: 10, background: SURFACE_2, borderRadius: RADIUS.sm, overflow: 'hidden' }}>
                      <span style={{ display: 'block', height: '100%', width: `${Math.max(2, (p.stunden / groesste) * 100)}%`, background: farben.laub, borderRadius: `0 ${RADIUS.sm} ${RADIUS.sm} 0` }} />
                    </span>
                    <span style={{ fontSize: TEXT.sm, fontWeight: 600, color: FG, minWidth: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{stunden(p.stunden)}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div data-test="team-eigene-woche">
          <h3 style={kopf}>Deine Woche</h3>
          {eigeneSumme === 0 ? <Leersatz>Du hast diese Woche noch keine Zeit gebucht.</Leersatz> : (
            <>
              <div style={{ fontSize: 32, fontWeight: 500, letterSpacing: '-0.04em', lineHeight: 1, color: FG }}>{stunden(eigeneSumme)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: SPACE[1], alignItems: 'end', height: 64, marginTop: SPACE[3] }}>
                {jeTag.map(t => (
                  <div key={t.tag} title={stunden(t.stunden)} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
                    <span style={{ display: 'block', height: `${(t.stunden / tagMax) * 100}%`, minHeight: t.stunden > 0 ? 3 : 1, background: t.stunden > 0 ? farben.laub : BORDER, borderRadius: `${RADIUS.sm} ${RADIUS.sm} 0 0` }} />
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: SPACE[1], marginTop: SPACE[1] }}>
                {jeTag.map(t => (
                  <span key={t.tag} style={{ fontSize: TEXT['2xs'], textAlign: 'center', color: t.tag === heuteIso ? FG : MUTED, fontWeight: t.tag === heuteIso ? 600 : 400 }}>
                    {new Date(t.tag + 'T00:00:00').toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div data-test="team-heute" style={{ marginTop: SPACE[4], paddingTop: SPACE[3], borderTop: `1px solid ${BORDER}` }}>
        <h3 style={kopf}>Heute im Einsatz</h3>
        {heute.length === 0 ? <Leersatz>Heute ist niemand eingeteilt.</Leersatz> : (
          <div style={{ display: 'grid', gap: SPACE[2] }}>
            {heute.map(h => {
              const person = personVon(h.id)
              return (
                <div key={h.id} style={{ display: 'flex', alignItems: 'flex-start', gap: SPACE[2] }}>
                  <Person person={person} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: TEXT.sm, fontWeight: 600, color: FG }}>{person?.name || 'Unbekannt'}</div>
                    {h.jobs.map(j => (
                      <div key={j.id} style={{ fontSize: TEXT.xs, color: MUTED, lineHeight: 1.4 }}>
                        {[projektName(j.project_id), j.start_time ? `${uhr(j.start_time)}${j.end_time ? `–${uhr(j.end_time)}` : ''} Uhr` : null].filter(Boolean).join(' · ') || 'ohne Projekt'}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Kachel>
  )
}
