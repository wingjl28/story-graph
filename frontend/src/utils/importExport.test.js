import test from 'node:test'
import assert from 'node:assert/strict'
import { buildExportData, validateImportData, executeImport } from './importExport.js'
import { api } from '../api.js'

test('export/import preserves schedules and remaps layer references to new IDs', async () => {
  const source = { nodes: [{ data: { id: '4', label: 'Review', type: 'Task', type_id: 3, schedule: { start: -1, duration: 0 }, metadata: {}, tags: [] } }], edges: [] }
  const data = JSON.parse(JSON.stringify(buildExportData(source, [{ id: 3, name: 'Task' }], [], [], 'Test', [{ name: 'Work', color: '#38bdf8', type_ids: [3], node_ids: [4], excluded_node_ids: [] }])))
  assert.equal(validateImportData(data, [], [], []).valid, true)
  const originals = { createNodeType: api.createNodeType, createNode: api.createNode, createLayer: api.createLayer }
  const saved = {}
  api.createNodeType = async () => ({ id: 13 })
  api.createNode = async payload => { saved.node = payload; return { id: 14 } }
  api.createLayer = async (sid, payload) => { saved.layer = payload; assert.equal(sid, 8); return { id: 15 } }
  try {
    const result = await executeImport(data, 8, [], [], [], () => {})
    assert.deepEqual(result.errors, [])
    assert.deepEqual(saved.node.schedule, { start: -1, duration: 0 })
    assert.deepEqual(saved.layer.type_ids, [13])
    assert.deepEqual(saved.layer.node_ids, [14])
  } finally { Object.assign(api, originals) }
})

test('invalid schedules and unresolved layer members are reported before import', () => {
  const data = { nodeTypes: [{ name: 'Task' }], tags: [], relationships: [], nodes: [{ name: 'Review', type: 'Task', schedule: { start: 0, duration: -3 } }], layers: [{ name: 'Missing', types: ['Task'], nodes: ['No such node'], excludedNodes: [] }] }
  const result = validateImportData(data, [], [], [])
  assert.equal(result.valid, false)
  assert.equal(result.errors.length, 2)
})
