import { useState } from 'react'
import { ganttBounds, ganttRows } from '../utils/workflows'

export default function RelativeTimeline({ nodes, onEditNode }) {
  const [unit, setUnit] = useState('days')
  const [origin, setOrigin] = useState('')
  const rows = ganttRows(nodes)
  const { min, span } = ganttBounds(rows)
  const divisor = unit === 'weeks' ? 7 : 1
  const label = day => {
    if (origin) {
      const date = new Date(`${origin}T00:00:00Z`)
      date.setUTCDate(date.getUTCDate() + day)
      return date.toISOString().slice(0, 10)
    }
    return `${unit === 'weeks' ? 'Week' : 'Day'} ${Number((day / divisor).toFixed(2))}`
  }
  return <div className="timeline-scroll relative-timeline">
    <div className="workflow-actions"><label>Scale <select className="form-select" value={unit} onChange={e => setUnit(e.target.value)}><option value="days">Days</option><option value="weeks">Weeks</option></select></label><label>Optional day-zero date <input className="form-input" type="date" value={origin} onChange={e => setOrigin(e.target.value)} /></label></div>
    <p className="workflow-muted">Offsets are measured from Day 0. Duration 0 marks a milestone. Edit a node to schedule it; type does not restrict scheduling.</p>
    {!rows.length ? <p className="timeline-empty">No relative schedules yet. Enable “Relative schedule” when adding or editing a node.</p> : <div className="gantt">
      <div className="gantt-row gantt-heading"><span>Node / duration</span><div className="gantt-axis">{[0, .25, .5, .75, 1].map(f => <span key={f} style={{ left: `${f * 100}%` }}>{label(min + span * f)}</span>)}</div></div>
      {rows.map(n => <div className="gantt-row" key={n.id}><button className="gantt-name" onClick={() => onEditNode(n)} title="Edit schedule">{n.label}<small>{n.schedule.duration} days · {label(n.start)}</small></button><div className="gantt-track"><button aria-label={`${n.label}: ${label(n.start)} to ${label(n.end)}`} className={`gantt-bar${n.schedule.duration === 0 ? ' milestone' : ''}`} style={{ left: `${(n.start - min) / span * 100}%`, width: n.schedule.duration ? `${n.schedule.duration / span * 100}%` : undefined, background: n.color }} title={`${n.label}: ${label(n.start)} → ${label(n.end)}`} onClick={() => onEditNode(n)} /></div></div>)}
    </div>}
  </div>
}
