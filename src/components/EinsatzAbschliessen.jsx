// Einsatz abschließen: Stunden je Person auf den Einsatz buchen und ihn als
// erledigt markieren — in einem Schritt. Vorher schaltete der Knopf in der
// Einsatzliste nur den Status um; Zeit wurde getrennt (oder gar nicht) und
// ohne Bezug zum Einsatz erfasst. Stand 10/2026: 0 von 64 Zeiteinträgen mit
// Einsatz-Bezug.
import { useMemo, useState } from 'react'
import { useOps } from '../context/OpsContext.jsx'
import { useTime } from '../context/TimeContext.jsx'
import { findPerson } from '../lib/people.js'
import { vorschlagStunden } from '../lib/einsatzAbschluss.js'
import { FG, MUTED, BORDER } from '../lib/theme.js'
import { Modal, Button, DateInput, INPUT_STYLE, LABEL_STYLE } from './ui.jsx'

export default function EinsatzAbschliessen({ job, onClose }) {
  const { projects, setJobStatus } = useOps()
  const { entries, logTime } = useTime()

  const gebucht = useMemo(() => (entries || []).filter((e) => e.job_id === job.id), [entries, job.id])
  const summeGebucht = gebucht.reduce((s, e) => s + Number(e.hours || 0), 0)

  const [datum, setDatum] = useState(job.date)
  const [stunden, setStunden] = useState(() => vorschlagStunden(job, gebucht))
  const [taetigkeit, setTaetigkeit] = useState(job.title || '')

  const projekt = projects.find((p) => p.id === job.project_id)
  const personen = job.assigned_users || []
  const zuBuchen = Object.entries(stunden).filter(([, h]) => Number(h) > 0)
  const summe = zuBuchen.reduce((s, [, h]) => s + Number(h), 0)
  // Ein eingetragener Wert lässt sich auf alle übertragen, statt ihn je Person
  // noch einmal zu tippen.
  const ersterWert = personen.map((uid) => stunden[uid]).find((h) => Number(h) > 0)
  const ungleich = personen.length > 1 && ersterWert != null && personen.some((uid) => Number(stunden[uid]) !== Number(ersterWert))

  // Nichts zu buchen (niemand eingeteilt) oder schon gebucht und nichts Neues
  // eingetragen: dann bleibt ein Knopf, der den Einsatz als erledigt markiert.
  const nurMarkieren = personen.length === 0 || (summeGebucht > 0 && !zuBuchen.length)

  function abschliessen(e) {
    e.preventDefault()
    for (const [uid, h] of zuBuchen) {
      logTime({
        user_id: uid, project_id: job.project_id || null, job_id: job.id,
        date: datum, hours: Number(h), description: taetigkeit.trim() || job.title || 'Einsatz',
        start_time: job.start_time || null, end_time: job.end_time || null,
      })
    }
    setJobStatus(job.id, 'done')
    onClose()
  }

  function nurErledigt() {
    setJobStatus(job.id, 'done')
    onClose()
  }

  return (
    <Modal eyebrow="Einsatz abschließen" title={job.title || 'Einsatz'} onClose={onClose} maxWidth={480}>
      <form onSubmit={abschliessen} data-test="einsatz-abschluss" style={{ padding: '18px 24px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {projekt && <div style={{ fontSize: 13, color: MUTED }}>{projekt.name}</div>}

        <div>
          <span style={LABEL_STYLE}>Tag</span>
          <DateInput value={datum} onChange={setDatum} required />
        </div>

        <div>
          <span style={LABEL_STYLE}>Stunden je Person, mit An- und Abfahrt</span>
          {personen.length === 0 && (
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.5 }}>Für diesen Einsatz ist niemand eingeteilt, deshalb werden keine Stunden gebucht. Trag das Team am Einsatz ein oder erfasse die Zeit unter „Zeiten“.</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {personen.map((uid) => (
              <div key={uid} style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 10, alignItems: 'center' }}>
                <label htmlFor={`abschluss-h-${uid}`} style={{ fontSize: 14, color: FG }}>{findPerson(uid)?.name || uid}</label>
                <input id={`abschluss-h-${uid}`} type="number" inputMode="decimal" step="0.25" min="0" max="24"
                  value={stunden[uid] ?? ''} onChange={(e) => setStunden((s) => ({ ...s, [uid]: e.target.value }))}
                  style={{ ...INPUT_STYLE, textAlign: 'right' }} placeholder="Stunden" />
              </div>
            ))}
          </div>
          {ungleich && (
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
              <Button type="button" variant="ghost" size="sm"
                onClick={() => setStunden(Object.fromEntries(personen.map((uid) => [uid, ersterWert])))}>
                {Number(ersterWert).toLocaleString('de-DE')} h für alle
              </Button>
            </div>
          )}
          {summeGebucht > 0 && (
            <div data-test="abschluss-gebucht" style={{ fontSize: 12, color: MUTED, marginTop: 8 }}>
              Schon gebucht: {summeGebucht.toLocaleString('de-DE')} h. Trag nur ein, was noch dazukommt.
            </div>
          )}
        </div>

        <div>
          <label htmlFor="abschluss-taetigkeit" style={LABEL_STYLE}>Ausgeführte Arbeiten</label>
          <textarea id="abschluss-taetigkeit" rows={2} value={taetigkeit} onChange={(e) => setTaetigkeit(e.target.value)}
            style={{ ...INPUT_STYLE, resize: 'vertical' }}
            placeholder="z. B. Beikrautentfernung, Rasenmahd, Bewässerung" />
          <div style={{ fontSize: 11.5, color: MUTED, marginTop: 4 }}>Kann im Kundenportal erscheinen. Bitte nur die Arbeit beschreiben, keine internen Notizen.</div>
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: nurMarkieren ? 'flex-end' : 'space-between', flexWrap: 'wrap', borderTop: `1px solid ${BORDER}`, paddingTop: 14 }}>
          {nurMarkieren ? (
            <Button type="button" onClick={nurErledigt}>Als erledigt markieren</Button>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={nurErledigt}>Ohne Stunden abschließen</Button>
              <Button type="submit" disabled={!zuBuchen.length}>
                {zuBuchen.length ? `Abschließen und ${summe.toLocaleString('de-DE')} h buchen` : 'Abschließen und Stunden buchen'}
              </Button>
            </>
          )}
        </div>
      </form>
    </Modal>
  )
}
