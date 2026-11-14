import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesSearch, belongsToLayer, maskedByLayers, ganttRows, ganttBounds } from './workflows.js'

const node = { id: '7', label: 'Verify enclosure', type_id: 2, type: 'Test', description: 'Water resistance', tags: [{ name: 'Safety' }], metadata: { standard: 'IP67' } }
const layer = { id: 1, type_ids: [2], node_ids: [], excluded_node_ids: [] }

test('search is case-insensitive, across fields, and requires every term', () => {
  assert.equal(matchesSearch(node, ' water SAFETY ip67 '), true)
  assert.equal(matchesSearch(node, 'water battery'), false)
  assert.equal(matchesSearch(node, '  '), true)
})
test('layers inherit types; explicit exclusion wins and inclusion permits other types', () => {
  assert.equal(belongsToLayer(node, layer), true)
  assert.equal(belongsToLayer(node, { ...layer, node_ids: [7], excluded_node_ids: [7] }), false)
  assert.equal(belongsToLayer(node, { ...layer, type_ids: [], node_ids: [7] }), true)
})
test('hidden layers mask even when another is solo; unassigned nodes hide in solo mode', () => {
  const other = { ...layer, id: 2 }
  assert.equal(maskedByLayers(node, [layer, other], new Set([1]), new Set([2])), true)
  assert.equal(maskedByLayers(node, [layer], new Set(), new Set([1])), false)
  assert.equal(maskedByLayers({ ...node, type_id: 5 }, [layer], new Set(), new Set([1])), true)
  assert.equal(maskedByLayers({ ...node, type_id: 5 }, [layer], new Set(), new Set()), false)
})
test('Gantt supports negative offsets, milestones and zero-span schedules', () => {
  const rows = ganttRows([{ ...node, schedule: { start: 0, duration: 0 } }, { ...node, id: '8', schedule: { start: -4, duration: 2 } }, { ...node, id: '9' }])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].start, -4)
  assert.equal(rows[0].end, -2)
  assert.equal(ganttBounds(rows).span, 4)
  assert.equal(ganttBounds([]).span, 1)
  assert.equal(ganttBounds([rows[1]]).span, 1)
})
