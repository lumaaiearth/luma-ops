import { useState, useEffect } from 'react'
import { FolderOpen, Plus, Trash2, ExternalLink, Pencil } from 'lucide-react'
import { SURFACE, BORDER, FG, MUTED, SPACE, RADIUS, TEXT } from '../lib/theme.js'
import { sb, sbUpsert, sbDelete } from '../lib/supabase.js'
import { Seite, PageHeader, Button, EmptyState, ListeLaedt, Modal, ModalActions, INPUT_STYLE, LABEL_STYLE } from '../components/ui.jsx'
import { speicherFehler } from '../lib/melden.js'
import { useBreakpoint } from '../lib/useBreakpoint.js'

const DEFAULT_FOLDERS = [
  {
    id: 'main-luma',
    name: 'LUMA Hauptordner',
    url: 'https://drive.google.com/drive/folders/1wBwCP2TXxjHitRmH_NZQZMEhrOfxcHSp',
    description: 'Assets, Remote-Sensing, Projektfotos',
  },
]

export default function DrivePage() {
  const [folders, setFolders] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [modal, setModal] = useState(null) // null | { id: null=add | 'id'=edit }
  const [form, setForm] = useState({ name: '', url: '', description: '' })

  // Load from Supabase, fall back to localStorage seed
  useEffect(() => {
    sb.from('drive_folders').select('*').order('created_at').then(({ data, error }) => {
      if (data?.length) {
        setFolders(data)
      } else {
        // First load: migrate localStorage data or use defaults
        const local = (() => {
          try { return JSON.parse(localStorage.getItem('luma_drive_folders') || 'null') } catch { return null }
        })()
        const seed = local || DEFAULT_FOLDERS
        setFolders(seed)
        if (!error) {
          // Seed into DB
          sbUpsert('drive_folders', seed.map(f => ({ ...f, files: f.files || [], updated_at: new Date().toISOString() }))).catch(e => console.error('[Drive] seed', e?.message || e))
        }
      }
      setLoaded(true)
    })
  }, [])

  function openAdd() {
    setForm({ name: '', url: '', description: '' })
    setModal({ id: null })
  }

  function openEdit(folder) {
    setForm({ name: folder.name, url: folder.url || '', description: folder.description || '' })
    setModal({ id: folder.id })
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) return
    if (modal.id) {
      const updated = { name: form.name.trim(), url: form.url.trim(), description: form.description.trim(), updated_at: new Date().toISOString() }
      const alt = folders.find(f => f.id === modal.id)
      setFolders(prev => prev.map(f => f.id === modal.id ? { ...f, ...updated } : f))
      sb.from('drive_folders').update(updated).eq('id', modal.id).then(res => {
        if (res?.error) speicherFehler(res.error, () => { if (alt) setFolders(prev => prev.map(f => f.id === alt.id ? alt : f)) })
      })
    } else {
      const folder = { id: Date.now().toString(), name: form.name.trim(), url: form.url.trim(), description: form.description.trim(), files: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      setFolders(prev => [...prev, folder])
      sbUpsert('drive_folders', [folder]).catch(e => speicherFehler(e, () => setFolders(prev => prev.filter(f => f.id !== folder.id))))
    }
    setModal(null)
  }

  function handleDelete(id) {
    const alt = folders.find(f => f.id === id)
    if (!window.confirm(`„${alt?.name || 'Ordner'}“ aus der Liste entfernen? Der Ordner in Google Drive bleibt bestehen.`)) return
    setFolders(prev => prev.filter(f => f.id !== id))
    sbDelete('drive_folders', id).catch(e => speicherFehler(e, () => { if (alt) setFolders(prev => [...prev, alt]) }))
  }

  const bp = useBreakpoint()
  const isMobile = bp === 'xs' || bp === 'sm'

  const isEditing = modal?.id != null

  return (
    <Seite isMobile={isMobile}>
      <PageHeader title="Drive-Ordner" isMobile={isMobile}
        sub="Die Ordner in Google Drive, die ihr am häufigsten braucht."
        actions={folders.length > 0 ? <Button icon={Plus} onClick={openAdd}>{isMobile ? 'Neu' : 'Ordner hinzufügen'}</Button> : null} />

      {!loaded && <ListeLaedt zeilen={3} />}

      {loaded && folders.length === 0 && (
        <EmptyState icon={FolderOpen} title="Noch kein Ordner verknüpft"
          hint="Hier stehen Verknüpfungen zu euren Ordnern in Google Drive, damit niemand suchen muss. Für die erste brauchst du nur einen Namen und den Link zum Ordner."
          action={<Button icon={Plus} onClick={openAdd}>Ersten Ordner hinzufügen</Button>} />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE[2] }}>
        {folders.map(folder => (
          <div key={folder.id} className="lu-card"
            style={{ display: 'flex', alignItems: 'center', gap: SPACE[3], padding: `${SPACE[3]} ${SPACE[4]}`, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: RADIUS.md, flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
            <FolderOpen size={18} color={MUTED} style={{ flexShrink: 0 }} />
            <div style={{ flex: isMobile ? '1 1 calc(100% - 40px)' : 1, minWidth: 0 }}>
              <div style={{ fontSize: TEXT.md, fontWeight: 500, color: FG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder.name}</div>
              {folder.description && (
                <div style={{ fontSize: TEXT.sm, color: MUTED, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder.description}</div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: SPACE[2], flexShrink: 0, marginLeft: 'auto' }}>
              {folder.url && (
                <a href={folder.url} target="_blank" rel="noopener noreferrer" className="lu-btn-ghost lu-tap"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: SPACE[2], padding: '7px 14px', borderRadius: RADIUS.md, border: `1px solid ${BORDER}`, color: FG, textDecoration: 'none', fontSize: TEXT.base, fontWeight: 500 }}>
                  <ExternalLink size={13} /> Öffnen
                </a>
              )}
              <button onClick={() => openEdit(folder)} title="Bearbeiten" aria-label={`${folder.name} bearbeiten`} className="lu-btn-ghost lu-tap-icon"
                style={{ width: 32, height: 32, borderRadius: RADIUS.md, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Pencil size={13} />
              </button>
              <button onClick={() => handleDelete(folder.id)} title="Aus der Liste entfernen" aria-label={`${folder.name} entfernen`} className="lu-btn-danger lu-tap-icon"
                style={{ width: 32, height: 32, borderRadius: RADIUS.md, background: 'transparent', border: `1px solid ${BORDER}`, cursor: 'pointer', color: MUTED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <Modal title={isEditing ? 'Ordner bearbeiten' : 'Ordner hinzufügen'} onClose={() => setModal(null)} maxWidth={440}>
          <form onSubmit={handleSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={LABEL_STYLE}>Name</label>
              <input style={INPUT_STYLE} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="z. B. BEW Marzahn Fotos" required autoFocus />
            </div>
            <div>
              <label style={LABEL_STYLE}>Link zum Ordner in Google Drive</label>
              <input style={INPUT_STYLE} type="url" value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://drive.google.com/drive/folders/…" required />
            </div>
            <div>
              <label style={LABEL_STYLE}>Beschreibung (freiwillig)</label>
              <input style={INPUT_STYLE} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Was liegt darin?" />
            </div>
            <ModalActions onCancel={() => setModal(null)} submitLabel={isEditing ? 'Speichern' : 'Hinzufügen'} />
          </form>
        </Modal>
      )}
    </Seite>
  )
}
