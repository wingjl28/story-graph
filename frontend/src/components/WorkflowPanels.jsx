import { useEffect, useState } from 'react'
import { api } from '../api'

const statuses = { open: 'Open', in_progress: 'In progress', next_release: 'Next release', resolved: 'Resolved', wont_fix: "Won’t fix" }

export function FeedbackPanel({ graphId, open, onMinimize }) {
  const [tab, setTab] = useState('new')
  const [draft, setDraft] = useState({ kind: 'enhancement', summary: '', details: '', area: 'Graph' })
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function reload() { setRows(await api.getFeedback(graphId)) }
  useEffect(() => { if (open) reload().catch(e => setError(e.message)) }, [open, graphId])
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('')
    try { await api.createFeedback(graphId, draft); setDraft({ kind: 'enhancement', summary: '', details: '', area: 'Graph' }); await reload(); setTab('list') }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <aside className="workflow-panel" hidden={!open} aria-label="Feedback">
    <header><h2>Feedback</h2><button className="btn btn-ghost" onClick={onMinimize} aria-label="Minimize feedback">−</button></header>
    <div className="workflow-actions"><button className={`btn ${tab === 'new' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('new')}>New report</button><button className={`btn ${tab === 'list' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('list')}>Submissions ({rows.length})</button></div>
    <p className="workflow-muted">Shared with this story’s collaborators. Minimize to keep your draft while you work.</p>
    {error && <p className="workflow-error" role="alert">{error}</p>}
    {tab === 'new' ? <form onSubmit={submit} className="workflow-form">
      <label>Kind<select className="form-select" value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value })}>{['defect', 'enhancement', 'feature'].map(k => <option key={k}>{k}</option>)}</select></label>
      <label>Area<input className="form-input" maxLength={120} value={draft.area} onChange={e => setDraft({ ...draft, area: e.target.value })} list="feedback-areas" /><datalist id="feedback-areas">{['Graph', 'Sidebar', 'Timeline', 'Layers', 'AI assistant', 'Import/export'].map(a => <option key={a}>{a}</option>)}</datalist></label>
      <label>Summary<input required className="form-input" maxLength={200} value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} /></label>
      <label>Details<textarea className="form-textarea" maxLength={10000} rows={5} placeholder="What happened? What did you expect?" value={draft.details} onChange={e => setDraft({ ...draft, details: e.target.value })} /></label>
      <button className="btn btn-primary" disabled={busy || !draft.summary.trim()}>{busy ? 'Submitting…' : 'Submit feedback'}</button>
    </form> : <><label>Status<select className="form-select" value={filter} onChange={e => setFilter(e.target.value)}><option value="">All statuses</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {rows.filter(r => !filter || r.status === filter).map(r => <FeedbackItem key={r.id} row={r} graphId={graphId} reload={reload} />)}
      {!rows.some(r => !filter || r.status === filter) && <p className="workflow-muted">No submissions with this status.</p>}
    </>}
  </aside>
}

function FeedbackItem({ row, graphId, reload }) {
  const [note, setNote] = useState('')
  const [status, setStatus] = useState(row.status)
  const [resolution, setResolution] = useState(row.resolution)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action) {
    setBusy(true); setError('')
    try { await action(); await reload() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <details className="feedback-item"><summary>#{row.id} · {row.summary}<small>{row.kind} · {statuses[row.status]}</small></summary>
    <p className="workflow-pre">{row.details}</p><small>{row.area} · {new Date(row.created_at).toLocaleString()}</small>
    <form className="workflow-form" onSubmit={e => { e.preventDefault(); run(() => api.updateFeedback(graphId, row.id, { status, resolution })) }}>
      <label>Status (editors)<select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>{Object.entries(statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Resolution<textarea className="form-textarea" maxLength={10000} value={resolution} onChange={e => setResolution(e.target.value)} /></label>
      <button className="btn btn-secondary" disabled={busy}>Update status</button>
    </form>
    {(row.notes || []).map((n, i) => <blockquote key={i}><p className="workflow-pre">{n.body}</p><small>User {n.author_id} · {new Date(n.at).toLocaleString()}</small></blockquote>)}
    <form onSubmit={e => { e.preventDefault(); run(async () => { await api.addFeedbackNote(graphId, row.id, note); setNote('') }) }} className="workflow-form">
      <label>Add a note<textarea className="form-textarea" maxLength={5000} value={note} onChange={e => setNote(e.target.value)} /></label><button className="btn btn-secondary" disabled={busy || !note.trim()}>Add note</button>
    </form>{error && <p role="alert" className="workflow-error">{error}</p>}
  </details>
}

export function AssistantPanel({ graphId, selectedIds, open, onMinimize }) {
  const [config, setConfig] = useState(null)
  const [messages, setMessages] = useState([])
  const [question, setQuestion] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [context, setContext] = useState(null)
  useEffect(() => { if (open) api.assistantStatus(graphId).then(setConfig).catch(e => setError(e.message)) }, [open, graphId])
  async function submit(e) {
    e.preventDefault(); if (busy || !question.trim()) return
    setBusy(true); setError('')
    const next = [...messages, { role: 'user', content: question.trim() }].slice(-19)
    try {
      const reply = await api.askAssistant(graphId, { messages: next, node_ids: selectedIds.slice(0, 100).map(Number) })
      setMessages([...next, { role: 'assistant', content: reply.answer }]); setQuestion(''); setContext(reply)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <aside className="workflow-panel" hidden={!open} aria-label="AI assistant">
    <header><h2>AI assistant</h2><button className="btn btn-ghost" onClick={onMinimize} aria-label="Minimize AI assistant">−</button></header>
    <p className="workflow-muted">Ask about this story, connections, or schedules. Answers use {selectedIds.length ? 'the selected nodes' : 'up to 100 nodes'} and their connections. Graph context is sent to the configured AI provider when you send a question.</p>
    {config && !config.configured && <p className="workflow-notice">AI is not configured on this server. Set STORY_GRAPH_AI_ENABLED=true, OPENAI_API_KEY, and OPENAI_MODEL on the backend to enable answers.</p>}
    <div className="assistant-messages" aria-live="polite">{messages.map((m, i) => <div className={`assistant-message ${m.role}`} key={i}><strong>{m.role === 'user' ? 'You' : 'Assistant'}</strong><p className="workflow-pre">{m.content}</p></div>)}{busy && <p>Thinking…</p>}</div>
    {context && <small>{context.context_nodes} of {context.total_nodes} nodes included. Suggestions do not edit the graph.</small>}
    {error && <p className="workflow-error" role="alert">{error}</p>}
    <form onSubmit={submit} className="workflow-form"><label>Your question<textarea className="form-textarea" maxLength={6000} rows={3} placeholder="Summarize the selected nodes and their connections…" value={question} onChange={e => setQuestion(e.target.value)} /></label>
      <div className="workflow-actions"><button className="btn btn-primary" disabled={busy || !config?.configured || !question.trim()}>Send</button><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setMessages([]); setContext(null) }}>Clear chat</button></div>
    </form>
  </aside>
}
