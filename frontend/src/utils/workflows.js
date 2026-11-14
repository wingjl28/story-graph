export function matchesSearch(node, query) {
  const tokens = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const text = [node.label, node.type, node.description, ...(node.tags || []).map(t => t.name), JSON.stringify(node.metadata || {})].join(' ').toLocaleLowerCase()
  return tokens.every(token => text.includes(token))
}

export function belongsToLayer(node, layer) {
  const id = Number(node.id)
  if (layer.excluded_node_ids.includes(id)) return false
  return layer.node_ids.includes(id) || layer.type_ids.includes(Number(node.type_id))
}

// Hiding any matching layer masks a node, even if another matching layer is visible.
export function maskedByLayers(node, layers, hidden, solo) {
  const memberships = layers.filter(layer => belongsToLayer(node, layer))
  return memberships.some(layer => hidden.has(layer.id)) ||
    (solo.size > 0 && !memberships.some(layer => solo.has(layer.id)))
}

export function ganttRows(nodes) {
  return nodes.filter(n => n.schedule && Number.isFinite(n.schedule.start) && Number.isFinite(n.schedule.duration) && n.schedule.duration >= 0)
    .map(n => ({ ...n, start: n.schedule.start, end: n.schedule.start + n.schedule.duration }))
    .sort((a, b) => a.start - b.start || a.label.localeCompare(b.label))
}

export function ganttBounds(rows) {
  const min = Math.min(0, ...rows.map(r => r.start))
  const max = Math.max(min + 1, ...rows.map(r => r.end))
  return { min, max, span: max - min }
}
