// Serien-Kartierung: kompaktes Kurzformular nach dem Setzen eines Baums.
// Speichern hält den Zeichenmodus aktiv → nächster Tap setzt den nächsten Baum.
import { useState, useRef, useEffect } from 'react'
import { X, ChevronsRight, Check, SlidersHorizontal, TreeDeciduous } from 'lucide-react'
import { A, SURFACE, BORDER, FG, MUTED, RADIUS, TEXT, SPACE, ELEV, tint } from '../lib/theme.js'
import { Button, INPUT_STYLE, LABEL_STYLE, MONO } from './ui.jsx'
import { TREE_SPECIES, speciesHistory, rememberSpecies, matchSpecies } from '../data/treeSpecies.js'

// Felder und Beschriftungen aus dem Baukasten; am Telefon 44 px hoch.
const LABEL = { ...LABEL_STYLE, marginBottom: SPACE[1], whiteSpace: 'nowrap' }

export default function TreeQuickForm({ project, suggestedNumber, savedCount = 0, isMobile, onSave, onFullForm, onDiscard, onExit }) {
  const [nummer, setNummer] = useState(suggestedNumber || '')
  const [art, setArt] = useState('')
  const [umfang, setUmfang] = useState('')
  const artRef = useRef(null)
  const history = speciesHistory()

  useEffect(() => { setNummer(suggestedNumber || '') }, [suggestedNumber])
  useEffect(() => { artRef.current?.focus() }, [])

  function collect() {
    const m = matchSpecies(art)
    const properties = {
      baumnummer: nummer || undefined,
      baumart_deutsch: m?.name || art || undefined,
      baumart_latein: m?.latin || undefined,
      stammumfang_cm: umfang || undefined,
      // Ohne Messhöhe ist der Umfang später nicht einzuordnen. Die
      // Schnellerfassung misst in 1,30 m; das steht jetzt im Datensatz.
      umfang_messhoehe_cm: umfang ? 130 : undefined,
    }
    if (m || art) rememberSpecies(m?.name || art, m?.latin || '')
    return { label: m?.name || art || nummer || 'Baum', properties }
  }

  function submit(e) {
    e?.preventDefault()
    onSave(collect())
    setArt(''); setUmfang('')  // Nummer wird vom Parent hochgezählt
    artRef.current?.focus()
  }

  const INPUT = { ...INPUT_STYLE, boxSizing: 'border-box', minHeight: isMobile ? 44 : undefined }

  return (
    <div className="lu-fade-in" data-test="baum-kurzformular" style={{
      position: 'absolute', zIndex: 1350,
      left: isMobile ? 0 : '50%', right: isMobile ? 0 : 'auto', bottom: isMobile ? 0 : 20,
      transform: isMobile ? 'none' : 'translateX(-50%)',
      width: isMobile ? '100%' : 460,
      background: SURFACE, border: `1px solid ${tint(A, 40)}`,
      borderRadius: isMobile ? `${RADIUS.xl} ${RADIUS.xl} 0 0` : RADIUS.lg,
      boxShadow: ELEV[3], padding: `${SPACE[3]} ${SPACE[4]}`,
      paddingBottom: isMobile ? `calc(${SPACE[3]} + env(safe-area-inset-bottom))` : SPACE[3],
    }}>
      {/* Kopf */}
      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], marginBottom: SPACE[3] }}>
        <TreeDeciduous size={18} style={{ color: A, flexShrink: 0 }} aria-hidden="true" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: TEXT.base, fontWeight: 600, color: FG }}>Baum erfassen</div>
          <div style={{ fontSize: TEXT.xs, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {project?.name}{savedCount > 0 ? ` · ${savedCount} in dieser Serie` : ''}
          </div>
        </div>
        <button type="button" onClick={onExit} title="Serie beenden" aria-label="Serie beenden" className="lu-btn-ghost lu-tap-icon"
          style={{ width: isMobile ? 44 : 30, height: isMobile ? 44 : 30, borderRadius: RADIUS.md, border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <X size={15} />
        </button>
      </div>

      <form onSubmit={submit}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '88px minmax(0, 1fr) 96px' : '96px minmax(0, 1fr) 110px', gap: SPACE[2], marginBottom: SPACE[3] }}>
          <div>
            <label style={LABEL} htmlFor="luma-quick-nummer">Nummer</label>
            <input id="luma-quick-nummer" style={{ ...INPUT, fontFamily: MONO }} value={nummer} onChange={e => setNummer(e.target.value)} />
          </div>
          <div>
            <label style={LABEL} htmlFor="luma-quick-art">Baumart</label>
            <input id="luma-quick-art" ref={artRef} style={INPUT} value={art} onChange={e => setArt(e.target.value)}
              placeholder="z. B. Stieleiche" list="luma-quick-species" autoComplete="off" />
            <datalist id="luma-quick-species">
              {history.map((s, i) => <option key={`h-${i}`} value={s.name}>{s.latin}</option>)}
              {TREE_SPECIES.map(s => <option key={s.latin} value={s.name}>{s.latin}</option>)}
            </datalist>
          </div>
          <div>
            <label style={LABEL} htmlFor="luma-quick-umfang" title="Stammumfang in Zentimetern, gemessen in 1,30 m Höhe">Umfang in cm</label>
            <input id="luma-quick-umfang" style={INPUT} type="number" inputMode="numeric" value={umfang} onChange={e => setUmfang(e.target.value)} placeholder="in 1,30 m"
              title="Stammumfang in Zentimetern, gemessen in 1,30 m Höhe" />
          </div>
        </div>

        {/* Zuletzt verwendete Arten: ein Tipp genügt */}
        {history.length > 0 && (
          <div style={{ display: 'flex', gap: SPACE[2], flexWrap: 'wrap', marginBottom: SPACE[3] }}>
            {history.slice(0, 4).map((s, i) => {
              const an = art === s.name
              return (
                <button key={i} type="button" onClick={() => setArt(s.name)} className="lu-chip lu-tap" aria-pressed={an}
                  style={{ padding: '4px 11px', borderRadius: RADIUS.sm, border: `1px solid ${an ? tint(A, 45) : BORDER}`, background: an ? tint(A, 12) : 'transparent', color: an ? A : MUTED, cursor: 'pointer', fontSize: TEXT.sm, fontWeight: an ? 600 : 500, fontFamily: 'inherit' }}>
                  {s.name}
                </button>
              )
            })}
          </div>
        )}

        <div style={{ display: 'flex', gap: SPACE[2] }}>
          <Button type="submit" icon={Check} style={{ flex: 1 }}>
            Speichern <ChevronsRight size={13} style={{ opacity: 0.6 }} aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" icon={SlidersHorizontal} onClick={() => onFullForm(collect())} title="Alle Angaben zum Baum ausfüllen">
            {isMobile ? 'Mehr' : 'Mehr Angaben'}
          </Button>
          <Button type="button" variant="ghost" onClick={onDiscard} title="Diesen Punkt verwerfen">
            Verwerfen
          </Button>
        </div>
      </form>
    </div>
  )
}
