import { useState } from 'react'
import { api } from '../api'
import { belongsToLayer } from '../utils/workflows'

const blank = () => ({ name: '', color: '#38bdf8', type_ids: [], node_ids: [], excluded_node_ids: [] })

export default function LayerManager({ graphId, layers, nodeTypes, nodes, onChanged, onClose }) {
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(blank)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toggleType = id => setDraft(d => ({ ...d, type_ids: d.type_ids.includes(id) ? d.type_ids.filter(x => x !== id) : [...d.type_ids, id] }))
  const assign = (id, mode) => setDraft(d => ({ ...d,
    node_ids: [...d.node_ids.filter(x => x !== id), ...(mode === 'include' ? [id] : [])],
    excluded_node_ids: [...d.excluded_node_ids.filter(x => x !== id), ...(mode === 'exclude' ? [id] : [])],
  }))
  async function save(e) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      // Prune IDs removed from the graph since this layer was last edited.
      const nodeIds = new Set(nodes.map(n => Number(n.id)))
      const typeIds = new Set(nodeTypes.map(t => t.id))
      const payload = { ...draft, type_ids: draft.type_ids.filter(id => typeIds.has(id)), node_ids: draft.node_ids.filter(id => nodeIds.has(id)), excluded_node_ids: draft.excluded_node_ids.filter(id => nodeIds.has(id)) }
      if (editing) await api.updateLayer(graphId, editing, payload)
      else await api.createLayer(graphId, payload)
      await onChanged(); setEditing(null); setDraft(blank())
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function remove(layer) {
    if (!window.confirm(`Delete layer "${layer.name}"? Its nodes will remain.`)) return
    setBusy(true); setError('')
    try { await api.deleteLayer(graphId, layer.id); await onChanged(); if (editing === layer.id) { setEditing(null); setDraft(blank()) } }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <div className="modal-overlay"><section className="modal workflow-modal" role="dialog" aria-modal="true" aria-label="Manage layers">
    <div className="modal-header"><h2>Layers</h2><button className="panel-close" onClick={onClose} aria-label="Close layers">×</button></div>
    <div className="modal-body">
      <p className="workflow-muted">Group types and individual nodes into reusable masks. Nodes can belong to more than one layer.</p>
      <div className="layer-list">{layers.map(l => <div className="layer-row" key={l.id}>
        <span className="type-dot" style={{ background: l.color }} /><span>{l.name} · {nodes.filter(n => belongsToLayer(n, l)).length}</span>
        <button disabled={busy} className="btn btn-ghost btn-sm" onClick={() => { setEditing(l.id); const { id, ...data } = l; setDraft(data) }}>Edit</button>
        <button disabled={busy} className="btn btn-ghost btn-sm" onClick={() => remove(l)}>Delete</button>
      </div>)}</div>
      <form onSubmit={save} className="workflow-form">
        <h3>{editing ? 'Edit layer' : 'New layer'}</h3>
        <label>Name<input required maxLength={120} className="form-input" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label>Color <input type="color" value={draft.color} onChange={e => setDraft({ ...draft, color: e.target.value })} /></label>
        <fieldset><legend>Default types</legend><div className="workflow-chips">{nodeTypes.map(t => <label key={t.id}><input type="checkbox" checked={draft.type_ids.includes(t.id)} onChange={() => toggleType(t.id)} /> {t.name}</label>)}</div></fieldset>
        <label>Find nodes<input className="form-input" placeholder="Search names…" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <p className="workflow-muted">Auto follows the type defaults. Include and exclude override them for individual nodes.</p>
        <div className="layer-members">{nodes.filter(n => n.label.toLowerCase().includes(query.toLowerCase())).map(n => <label key={n.id} className="layer-row"><span>{n.label}</span>
          <select className="form-select" aria-label={`Layer membership for ${n.label}`} value={draft.excluded_node_ids.includes(Number(n.id)) ? 'exclude' : draft.node_ids.includes(Number(n.id)) ? 'include' : 'auto'} onChange={e => assign(Number(n.id), e.target.value)}>
            <option value="auto">Auto ({draft.type_ids.includes(n.type_id) ? 'included' : 'not included'})</option><option value="include">Include</option><option value="exclude">Exclude</option>
          </select></label>)}</div>
        {error && <p role="alert" className="workflow-error">{error}</p>}
        <div className="workflow-actions"><button className="btn btn-primary" disabled={busy || !draft.name.trim()}>{busy ? 'Saving…' : 'Save layer'}</button>{editing && <button type="button" className="btn btn-ghost" onClick={() => { setEditing(null); setDraft(blank()) }}>New layer</button>}</div>
      </form>
    </div>
  </section></div>
}
