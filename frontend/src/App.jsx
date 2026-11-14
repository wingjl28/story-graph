import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useAuth } from 'react-oidc-context'
import GraphView from './components/GraphView'
import Sidebar from './components/Sidebar'
import NodePanel from './components/NodePanel'
import EdgePanel from './components/EdgePanel'
import AddNodeModal from './components/AddNodeModal'
import AddRelationshipModal from './components/AddRelationshipModal'
import SettingsModal from './components/SettingsModal'
import MultiSelectPanel from './components/MultiSelectPanel'
import ContextMenu from './components/ContextMenu'
import Timeline from './components/Timeline'
import QuickTagMenu from './components/QuickTagMenu'
import QuickRelBar from './components/QuickRelBar'
import LoginGate from './components/LoginGate'
import ShareDialog from './components/ShareDialog'
import LayerManager from './components/LayerManager'
import { FeedbackPanel, AssistantPanel } from './components/WorkflowPanels'
import { matchesSearch, maskedByLayers } from './utils/workflows'
import { api, setAuthToken, setOnAuthError } from './api'
import { AUTH_ENABLED } from './auth/authConfig.js'
import { wildcardMatch } from './utils'
import './App.css'

/**
 * AuthBridge: only rendered when AUTH_ENABLED (i.e. inside AuthProvider).
 * Wires the OIDC user's id_token into api.js and registers the 401 handler.
 * Passes auth state back up via callback props so App can use it.
 */
function AuthBridge({ onUserChange }) {
  const auth = useAuth()

  useEffect(() => {
    setAuthToken(auth.user?.id_token ?? null)
    onUserChange(auth.user ?? null, auth)
  }, [auth.user]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setOnAuthError(() => auth.signinRedirect())
    return () => setOnAuthError(null)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

export default function App() {
  const [authUser, setAuthUser] = useState(null)
  const [authObj, setAuthObj] = useState(null)

  const handleUserChange = useCallback((user, auth) => {
    setAuthUser(user)
    setAuthObj(auth)
  }, [])

  const [showShareDialog, setShowShareDialog] = useState(false)

  const [nodeTypes, setNodeTypes] = useState([])
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] })
  const [selected, setSelected] = useState(null)
  const [nodeRelationships, setNodeRelationships] = useState([])
  const [focusNodeId, setFocusNodeId] = useState(null)
  const [hiddenNodeIds, setHiddenNodeIds] = useState(new Set())

  const [filters, setFilters] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [layers, setLayers] = useState([])
  const [hiddenLayers, setHiddenLayers] = useState(new Set())
  const [soloLayers, setSoloLayers] = useState(new Set())
  const [showLayers, setShowLayers] = useState(false)
  const [workflowPanel, setWorkflowPanel] = useState(null)
  const [filterTypes, setFilterTypes] = useState(new Set())
  const [filterTagNames, setFilterTagNames] = useState(new Set())
  const [filterIncludeConnected, setFilterIncludeConnected] = useState(false)
  const [hiddenTypes, setHiddenTypes] = useState(new Set())
  const [hiddenRelLabels, setHiddenRelLabels] = useState(new Set())
  const [hiddenTagNames, setHiddenTagNames] = useState(new Set())
  // Solo sets: when non-empty, only these items are shown (others hidden)
  const [soloTypes, setSoloTypes] = useState(new Set())
  const [soloRelLabels, setSoloRelLabels] = useState(new Set())
  const [soloNodeIds, setSoloNodeIds] = useState(new Set())
  const [soloTagNames, setSoloTagNames] = useState(new Set())
  const [allTags, setAllTags] = useState([])
  const [pendingNodePosition, setPendingNodePosition] = useState(null)
  const [bgContextMenu, setBgContextMenu] = useState(null)
  const [showSettings, setShowSettings] = useState(false)
  const [storyGraphs, setStoryGraphs] = useState([])
  const [activeGraphId, setActiveGraphId] = useState(1)
  const reloadLayers = useCallback(async () => {
    setLayers(await api.getLayers(activeGraphId))
  }, [activeGraphId])
  useEffect(() => {
    if (!storyGraphs.some(g => g.id === activeGraphId) || (AUTH_ENABLED && !authUser)) return
    let cancelled = false
    api.getLayers(activeGraphId).then(rows => { if (!cancelled) setLayers(rows) }).catch(e => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [activeGraphId, storyGraphs, authUser])
  useEffect(() => {
    setSearchQuery(''); setLayers([]); setHiddenLayers(new Set()); setSoloLayers(new Set()); setShowLayers(false); setWorkflowPanel(null)
  }, [activeGraphId])
  const toggleLayer = (id, solo = false) => {
    const update = prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next }
    if (solo) { setSoloLayers(update); setHiddenLayers(prev => new Set([...prev].filter(x => x !== id))) }
    else { setHiddenLayers(update); setSoloLayers(prev => new Set([...prev].filter(x => x !== id))) }
  }
  const [showNewGraph, setShowNewGraph] = useState(false)
  const [taggingNode, setTaggingNode] = useState(null)

  const [showTimeline, setShowTimeline] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showAddNode, setShowAddNode] = useState(false)
  const [showAddRel, setShowAddRel] = useState(false)
  const [editingNode, setEditingNode] = useState(null)
  const [multiSelectedNodeIds, setMultiSelectedNodeIds] = useState([])
  const [selectionMode, setSelectionMode] = useState('normal')
  const [quickRelMode, setQuickRelMode] = useState(false)
  const [quickRelPos, setQuickRelPos] = useState(null)
  const [quickRelFromIds, setQuickRelFromIds] = useState([])
  const [quickRelToIds, setQuickRelToIds] = useState([])

  const [contextMenu, setContextMenu] = useState(null) // { type: 'node'|'edge', data, x, y }
  const [error, setError] = useState(null)
  const graphRef = useRef(null)
  const quickRelRef = useRef(null)

  // Autocomplete pools derived from live graph data
  const existingRelLabels = useMemo(
    () => [...new Set(graphData.edges.map((e) => e.data.label))].sort(),
    [graphData.edges],
  )
  const existingNodeMetaKeys = useMemo(() => {
    const keys = new Set()
    graphData.nodes.forEach((n) => Object.keys(n.data.metadata || {}).forEach((k) => keys.add(k)))
    return [...keys].sort()
  }, [graphData.nodes])
  const existingRelMetaKeys = useMemo(() => {
    const keys = new Set()
    graphData.edges.forEach((e) => Object.keys(e.data.metadata || {}).forEach((k) => keys.add(k)))
    return [...keys].sort()
  }, [graphData.edges])

  // Nodes hidden by the active filters (type filter + text/scope + tag filter + solo states)
  const filterHiddenNodeIds = useMemo(() => {
    const ids = new Set()
    const activeNodeFilters = filters.filter(f => f.text && f.searchNodes)

    // Build set of node IDs that participate in solo'd rel labels
    let relSoloNodeIds = null
    if (soloRelLabels.size > 0) {
      relSoloNodeIds = new Set()
      graphData.edges.forEach(({ data: e }) => {
        if (soloRelLabels.has(e.label)) {
          relSoloNodeIds.add(String(e.source))
          relSoloNodeIds.add(String(e.target))
        }
      })
    }

    // When filtering (hiding) rels, also hide nodes with no visible rels
    const hiddenRelNodeIds = new Set()
    if (hiddenRelLabels.size > 0) {
      const nodesWithVisibleRel = new Set()
      graphData.edges.forEach(({ data: e }) => {
        if (!hiddenRelLabels.has(e.label)) {
          nodesWithVisibleRel.add(String(e.source))
          nodesWithVisibleRel.add(String(e.target))
        }
      })
      if (graphData.edges.length > 0) {
        graphData.nodes.forEach(({ data: n }) => {
          const hasAnyRel = graphData.edges.some(({ data: e }) =>
            String(e.source) === String(n.id) || String(e.target) === String(n.id)
          )
          if (hasAnyRel && !nodesWithVisibleRel.has(String(n.id))) {
            hiddenRelNodeIds.add(String(n.id))
          }
        })
      }
    }

    graphData.nodes.forEach(({ data: n }) => {
      const nid = String(n.id)
      // Solo node filter: if any nodes are solo'd, hide all others
      if (soloNodeIds.size > 0 && !soloNodeIds.has(nid)) { ids.add(nid); return }
      // Solo type filter
      if (soloTypes.size > 0 && !soloTypes.has(n.type)) { ids.add(nid); return }
      // Solo tag filter
      if (soloTagNames.size > 0 && !n.tags?.some(t => soloTagNames.has(t.name))) { ids.add(nid); return }
      // Solo rel filter: only show nodes connected by solo'd rels
      if (relSoloNodeIds && !relSoloNodeIds.has(nid)) { ids.add(nid); return }
      // Hidden type
      if (hiddenTypes.has(n.type)) { ids.add(nid); return }
      // Hidden tag
      if (hiddenTagNames.size > 0 && n.tags?.some(t => hiddenTagNames.has(t.name))) { ids.add(nid); return }
      // Hidden rel nodes
      if (hiddenRelNodeIds.has(nid)) { ids.add(nid); return }
      // Type filter: only show nodes matching filtered types
      if (filterTypes.size > 0 && !filterTypes.has(n.type)) { ids.add(nid); return }
      // Tag filter: only show nodes that have at least one filtered tag
      if (filterTagNames.size > 0 && !n.tags?.some(t => filterTagNames.has(t.name))) { ids.add(nid); return }
      // Text filters
      if (!matchesSearch(n, searchQuery)) { ids.add(nid); return }
      for (const f of activeNodeFilters) {
        if (!wildcardMatch(f.text, n.label)) { ids.add(nid); break }
      }
    })

    // "Include connected" — if any positive filter is active and the toggle
    // is on, un-hide nodes that are direct neighbors of any visible node.
    const hasActiveFilter =
      filterTypes.size > 0 || filterTagNames.size > 0 || activeNodeFilters.length > 0 || searchQuery.trim()
    if (filterIncludeConnected && hasActiveFilter && ids.size > 0) {
      const allIds = graphData.nodes.map(({ data: n }) => String(n.id))
      const visibleIds = new Set(allIds.filter(id => !ids.has(id)))
      const neighbors = new Set()
      graphData.edges.forEach(({ data: e }) => {
        const s = String(e.source), t = String(e.target)
        if (visibleIds.has(s) && !visibleIds.has(t)) neighbors.add(t)
        if (visibleIds.has(t) && !visibleIds.has(s)) neighbors.add(s)
      })
      neighbors.forEach(id => ids.delete(id))
    }
    return ids
  }, [graphData.nodes, graphData.edges, filters, hiddenTypes, hiddenTagNames, soloTypes, soloRelLabels, soloNodeIds, soloTagNames, hiddenRelLabels, filterTypes, filterTagNames, filterIncludeConnected, searchQuery])

  // Edges hidden by the active filters (rel text filter + solo state)
  const filterHiddenEdgeIds = useMemo(() => {
    const ids = new Set()
    const activeRelFilters = filters.filter(f => f.text && f.searchRels)
    graphData.edges.forEach(({ data: e }) => {
      // Solo rel filter
      if (soloRelLabels.size > 0 && !soloRelLabels.has(e.label)) { ids.add(e.id); return }
      // Text filters
      if (activeRelFilters.some(f => !wildcardMatch(f.text, e.label))) { ids.add(e.id) }
    })
    return ids
  }, [graphData.edges, filters, soloRelLabels])

  // Combined: manual hides + filter hides
  const allHiddenNodeIds = useMemo(
    () => new Set([...hiddenNodeIds, ...filterHiddenNodeIds, ...graphData.nodes.filter(({ data }) => maskedByLayers(data, layers, hiddenLayers, soloLayers)).map(({ data }) => String(data.id))]),
    [hiddenNodeIds, filterHiddenNodeIds, graphData.nodes, layers, hiddenLayers, soloLayers],
  )

  const allHiddenEdgeIds = useMemo(() => {
    const byLabel = new Set(
      graphData.edges.filter(e => hiddenRelLabels.has(e.data.label)).map(e => String(e.data.id))
    )
    if (byLabel.size === 0 && filterHiddenEdgeIds.size === 0) return new Set()
    return new Set([...byLabel, ...filterHiddenEdgeIds])
  }, [graphData.edges, hiddenRelLabels, filterHiddenEdgeIds])

  const loadGraph = useCallback(async (gid) => {
    try {
      setGraphData(await api.getGraph(gid ?? activeGraphId))
    } catch (e) {
      setError(e.message)
    }
  }, [activeGraphId])

  const loadStoryGraphs = useCallback(async () => {
    try {
      const graphs = await api.getStoryGraphs()
      setStoryGraphs(graphs)
      if (graphs.length > 0 && !graphs.find(g => g.id === activeGraphId)) {
        setActiveGraphId(graphs[0].id)
      }
    } catch (e) {
      setError(e.message)
    }
  }, [activeGraphId])

  const loadNodeTypes = useCallback(async (gid) => {
    try {
      setNodeTypes(await api.getNodeTypes(gid ?? activeGraphId))
    } catch (e) {
      setError(e.message)
    }
  }, [activeGraphId])

  const loadTags = useCallback(async (gid) => {
    try {
      setAllTags(await api.getTags(gid ?? activeGraphId))
    } catch (e) {
      setError(e.message)
    }
  }, [activeGraphId])

  // Initial data load:
  // 1. In prod (AUTH_ENABLED), wait until OIDC callback completes and
  //    AuthBridge has pushed the id_token into api.js. Without this guard,
  //    these fetches fire on mount BEFORE the token is attached -> 401s.
  // 2. Load story_graphs first; only fetch per-story data if at least one
  //    exists. A brand-new user has zero stories and the legacy default
  //    activeGraphId=1 would 404 every per-story call.
  useEffect(() => {
    if (AUTH_ENABLED && !authUser) return
    let cancelled = false
    ;(async () => {
      try {
        const graphs = await api.getStoryGraphs()
        if (cancelled) return
        setStoryGraphs(graphs)
        if (graphs.length === 0) return // empty state -> sidebar "+ New Story"
        const gid = graphs.find((g) => g.id === activeGraphId)?.id ?? graphs[0].id
        if (gid !== activeGraphId) setActiveGraphId(gid)
        const [graph, types, tags] = await Promise.all([
          api.getGraph(gid),
          api.getNodeTypes(gid),
          api.getTags(gid),
        ])
        if (cancelled) return
        setGraphData(graph)
        setNodeTypes(types)
        setAllTags(tags)
      } catch (e) {
        if (!cancelled) setError(e.message)
      }
    })()
    return () => { cancelled = true }
  }, [authUser]) // eslint-disable-line react-hooks/exhaustive-deps

  const refreshNodeRels = useCallback(async (nodeId) => {
    try {
      setNodeRelationships(await api.getNodeRelationships(nodeId))
    } catch (e) {
      setError(e.message)
    }
  }, [])

  // ── Selection ──────────────────────────────────────────────
  const handleNodeClick = useCallback(async (nodeData) => {
    if (quickRelMode && quickRelRef.current) {
      quickRelRef.current.handleNodeClick(nodeData.id)
      return
    }
    setContextMenu(null)
    setMultiSelectedNodeIds([])
    setSelected({ type: 'node', id: nodeData.id, data: nodeData })
    await refreshNodeRels(nodeData.id)
  }, [refreshNodeRels, quickRelMode])

  const handleEdgeClick = useCallback((edgeData) => {
    setContextMenu(null)
    setMultiSelectedNodeIds([])
    setSelected({ type: 'edge', id: edgeData.id, data: edgeData })
    setNodeRelationships([])
  }, [])

  const handleBgClick = useCallback(() => {
    setContextMenu(null)
    setBgContextMenu(null)
    setSelected(null)
    setMultiSelectedNodeIds([])
    setNodeRelationships([])
  }, [])

  const handleSelectionChange = useCallback((ids) => {
    setMultiSelectedNodeIds(ids)
    if (ids.length > 0) {
      setSelected(null)
      setNodeRelationships([])
    }
  }, [])

  const handleNodeFocus = useCallback((nodeId) => {
    setFocusNodeId(nodeId)
    const nodeEl = graphData.nodes.find((n) => n.data.id === nodeId)
    if (nodeEl) handleNodeClick(nodeEl.data)
  }, [graphData.nodes, handleNodeClick])

  const handleNodeRightClick = useCallback((nodeData, x, y) => {
    setBgContextMenu(null)
    setContextMenu({ type: 'node', data: nodeData, x, y })
    setSelected({ type: 'node', id: nodeData.id, data: nodeData })
    refreshNodeRels(nodeData.id)
  }, [refreshNodeRels])

  const handleEdgeRightClick = useCallback((edgeData, x, y) => {
    setBgContextMenu(null)
    setContextMenu({ type: 'edge', data: edgeData, x, y })
    setSelected({ type: 'edge', id: edgeData.id, data: edgeData })
    setNodeRelationships([])
  }, [])

  const handleBgRightClick = useCallback((screenX, screenY, graphX, graphY) => {
    setBgContextMenu({ x: screenX, y: screenY, graphX, graphY })
  }, [])

  // ── Filter / Hide ─────────────────────────────────────────
  const unhideAll = useCallback(() => {
    setSearchQuery('')
    setHiddenLayers(new Set())
    setSoloLayers(new Set())
    setHiddenNodeIds(new Set())
    setHiddenRelLabels(new Set())
    setFilters([])
    setHiddenTypes(new Set())
    setHiddenTagNames(new Set())
    setSoloTypes(new Set())
    setSoloRelLabels(new Set())
    setSoloNodeIds(new Set())
    setSoloTagNames(new Set())
    setFilterTypes(new Set())
    setFilterTagNames(new Set())
  }, [])

  const addFilter = useCallback(() => {
    setFilters(prev => [...prev, { id: Date.now(), text: '', searchNodes: true, searchRels: false }])
  }, [])
  const updateFilter = useCallback((id, updates) => {
    setFilters(prev => prev.map(f => f.id === id ? { ...f, ...updates } : f))
  }, [])
  const removeFilter = useCallback((id) => {
    setFilters(prev => prev.filter(f => f.id !== id))
  }, [])
  const toggleFilterType = useCallback((typeName) => {
    setFilterTypes(prev => {
      const next = new Set(prev)
      if (next.has(typeName)) next.delete(typeName)
      else next.add(typeName)
      return next
    })
  }, [])
  const toggleFilterTagName = useCallback((tagName) => {
    setFilterTagNames(prev => {
      const next = new Set(prev)
      if (next.has(tagName)) next.delete(tagName)
      else next.add(tagName)
      return next
    })
  }, [])
  const clearTypeTagFilters = useCallback(() => {
    setFilterTypes(new Set())
    setFilterTagNames(new Set())
  }, [])
  const soloType = useCallback((name) => {
    setSoloTypes(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
    setHiddenTypes(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const hideType = useCallback((name) => {
    setHiddenTypes(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
    setSoloTypes(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const showType = useCallback((name) => {
    setHiddenTypes(prev => { const n = new Set(prev); n.delete(name); return n })
    setSoloTypes(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const soloRelLabel = useCallback((label) => {
    setSoloRelLabels(prev => { const n = new Set(prev); n.has(label) ? n.delete(label) : n.add(label); return n })
    setHiddenRelLabels(prev => { const n = new Set(prev); n.delete(label); return n })
  }, [])
  const hideRelLabel = useCallback((label) => {
    setHiddenRelLabels(prev => { const n = new Set(prev); n.has(label) ? n.delete(label) : n.add(label); return n })
    setSoloRelLabels(prev => { const n = new Set(prev); n.delete(label); return n })
  }, [])
  const showRelLabel = useCallback((label) => {
    setHiddenRelLabels(prev => { const n = new Set(prev); n.delete(label); return n })
    setSoloRelLabels(prev => { const n = new Set(prev); n.delete(label); return n })
  }, [])
  const hideAllNodes = useCallback(() => {
    setHiddenNodeIds(new Set(graphData.nodes.map(n => String(n.data.id))))
    setSoloNodeIds(new Set())
  }, [graphData.nodes])
  const unhideAllNodes = useCallback(() => { setHiddenNodeIds(new Set()); setSoloNodeIds(new Set()) }, [])
  const hideAllRelLabels = useCallback(() => {
    const labels = [...new Set(graphData.edges.map(e => e.data.label))]
    setHiddenRelLabels(new Set(labels))
    setSoloRelLabels(new Set())
  }, [graphData.edges])
  const unhideAllRelLabels = useCallback(() => { setHiddenRelLabels(new Set()); setSoloRelLabels(new Set()) }, [])
  const hideAllTypes = useCallback(() => {
    setHiddenTypes(new Set(nodeTypes.map(t => t.name)))
    setSoloTypes(new Set())
  }, [nodeTypes])
  const unhideAllTypes = useCallback(() => { setHiddenTypes(new Set()); setSoloTypes(new Set()) }, [])
  const soloTagName = useCallback((name) => {
    setSoloTagNames(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
    setHiddenTagNames(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const hideTagName = useCallback((name) => {
    setHiddenTagNames(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
    setSoloTagNames(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const showTagName = useCallback((name) => {
    setHiddenTagNames(prev => { const n = new Set(prev); n.delete(name); return n })
    setSoloTagNames(prev => { const n = new Set(prev); n.delete(name); return n })
  }, [])
  const hideAllTagNames = useCallback(() => { setHiddenTagNames(new Set(allTags.map(t => t.name))); setSoloTagNames(new Set()) }, [allTags])
  const unhideAllTagNames = useCallback(() => { setHiddenTagNames(new Set()); setSoloTagNames(new Set()) }, [])

  const handleSwitchGraph = useCallback(async (gid) => {
    graphRef.current?.resetGraph()
    setActiveGraphId(gid)
    setSelected(null)
    setNodeRelationships([])
    setMultiSelectedNodeIds([])
    setHiddenNodeIds(new Set())
    setHiddenRelLabels(new Set())
    setHiddenTagNames(new Set())
    setHiddenTypes(new Set())
    setSoloTypes(new Set())
    setSoloRelLabels(new Set())
    setSoloNodeIds(new Set())
    setSoloTagNames(new Set())
    setFilters([])
    setFilterTypes(new Set())
    setFilterTagNames(new Set())
    try {
      const [graphData] = await Promise.all([
        api.getGraph(gid),
        loadNodeTypes(gid),
        loadTags(gid),
      ])
      setGraphData(graphData)
    } catch (e) {
      setError(e.message)
    }
  }, [loadNodeTypes, loadTags])

  const handleNewGraph = useCallback(async () => {
    const title = window.prompt('New story graph name:')
    if (!title?.trim()) return
    try {
      const g = await api.createStoryGraph({ title: title.trim() })
      await loadStoryGraphs()
      await handleSwitchGraph(g.id)
    } catch (e) {
      setError(e.message)
    }
  }, [loadStoryGraphs, handleSwitchGraph])

  const handleRenameGraph = useCallback(async (gid) => {
    const graph = storyGraphs.find(g => g.id === gid)
    const newTitle = window.prompt('Rename story:', graph?.title || '')
    if (!newTitle?.trim() || newTitle.trim() === graph?.title) return
    try {
      await api.updateStoryGraph(gid, { title: newTitle.trim() })
      await loadStoryGraphs()
    } catch (e) {
      setError(e.message)
    }
  }, [storyGraphs, loadStoryGraphs])

  const handleDeleteGraph = useCallback(async (gid) => {
    const graph = storyGraphs.find(g => g.id === gid)
    if (!window.confirm(`Delete "${graph?.title}"? All nodes in this story will be deleted.`)) return
    try {
      await api.deleteStoryGraph(gid)
      const remaining = storyGraphs.filter(g => g.id !== gid)
      const nextId = remaining[0]?.id ?? 1
      await loadStoryGraphs()
      await handleSwitchGraph(nextId)
    } catch (e) {
      setError(e.message)
    }
  }, [storyGraphs, loadStoryGraphs, handleSwitchGraph])

  const handleTagCreated = useCallback((newTag) => {
    setAllTags(prev => [...prev, newTag])
  }, [])

  const handleTagChanged = useCallback(async () => {
    await loadGraph()
    await loadTags()
    if (selected?.type === 'node') await refreshNodeRels(selected.id)
    // Refresh tagging node data from graph
    if (taggingNode) {
      // Data will refresh via loadGraph, node data will be stale in taggingNode
      // so we just keep the menu open - it reads from allTags which is updated
    }
  }, [loadGraph, loadTags, selected, refreshNodeRels, taggingNode])

  const handleAlignNodes = useCallback((alignment) => {
    graphRef.current?.alignNodes(multiSelectedNodeIds, alignment)
  }, [multiSelectedNodeIds])

  const handleBulkHide = useCallback(() => {
    setHiddenNodeIds((prev) => {
      const next = new Set(prev)
      multiSelectedNodeIds.forEach((id) => next.add(String(id)))
      return next
    })
    setMultiSelectedNodeIds([])
    graphRef.current?.clearSelection()
  }, [multiSelectedNodeIds])

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${multiSelectedNodeIds.length} nodes and all their relationships?`)) return
    try {
      for (const id of multiSelectedNodeIds) {
        await api.deleteNode(parseInt(id))
      }
      setMultiSelectedNodeIds([])
      setSelected(null)
      setNodeRelationships([])
      await loadGraph()
    } catch (e) {
      setError(e.message)
    }
  }

  const soloNode = useCallback((nodeId) => {
    const id = String(nodeId)
    setSoloNodeIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
    setHiddenNodeIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }, [])
  const hideNode = useCallback((nodeId) => {
    const id = String(nodeId)
    setHiddenNodeIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
    setSoloNodeIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }, [])
  const showNode = useCallback((nodeId) => {
    const id = String(nodeId)
    setHiddenNodeIds(prev => { const n = new Set(prev); n.delete(id); return n })
    setSoloNodeIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }, [])

  // ── Mutations ─────────────────────────────────────────────
  const afterNodeSaved = async (keepOpen = false, createdNode = null) => {
    if (createdNode && pendingNodePosition) {
      graphRef.current?.setPendingPosition(createdNode.id, pendingNodePosition)
      setPendingNodePosition(null)
    }
    await loadGraph()
    if (!keepOpen) {
      setShowAddNode(false)
      setEditingNode(null)
      setBgContextMenu(null)
    }
  }

  const afterRelSaved = async (keepOpen = false) => {
    await loadGraph()
    if (selected?.type === 'node') await refreshNodeRels(selected.id)
    if (!keepOpen) setShowAddRel(false)
  }

  const handleDeleteNode = async () => {
    if (!window.confirm('Delete this node and all its relationships?')) return
    try {
      await api.deleteNode(parseInt(selected.id))
      setSelected(null)
      setNodeRelationships([])
      await loadGraph()
    } catch (e) {
      setError(e.message)
    }
  }

  const handleDeleteEdge = async () => {
    try {
      await api.deleteRelationship(selected.data.rel_id)
      if (selected.data.bidir_rel_id) {
        await api.deleteRelationship(selected.data.bidir_rel_id)
      }
      setSelected(null)
      await loadGraph()
    } catch (e) {
      setError(e.message)
    }
  }

  const handleRelationshipDelete = async (relId) => {
    try {
      await api.deleteRelationship(relId)
      await loadGraph()
      if (selected?.type === 'node') await refreshNodeRels(selected.id)
    } catch (e) {
      setError(e.message)
    }
  }

  const handleEdgeSaved = async () => {
    await loadGraph()
    if (selected?.type === 'node') await refreshNodeRels(selected.id)
  }

  const handleSwapRelationship = async (relId) => {
    try {
      await api.swapRelationship(relId)
      await loadGraph()
      if (selected?.type === 'node') await refreshNodeRels(selected.id)
    } catch (e) {
      setError(e.message)
    }
  }

  // Build context menu items based on type
  const ctxData = contextMenu?.data
  const ctxIsNode = contextMenu?.type === 'node'
  const ctxIsHidden = ctxIsNode && hiddenNodeIds.has(String(ctxData?.id))

  return (
    <LoginGate>
      {AUTH_ENABLED && <AuthBridge onUserChange={handleUserChange} />}
      <div className="app">
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
      )}

      <Sidebar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        layers={layers}
        hiddenLayers={hiddenLayers}
        soloLayers={soloLayers}
        onToggleLayer={toggleLayer}
        onManageLayers={() => setShowLayers(true)}
        onFeedback={() => setWorkflowPanel('feedback')}
        onAssistant={() => setWorkflowPanel('assistant')}
        nodeTypes={nodeTypes}
        graphData={graphData}
        selectedNodeId={selected?.type === 'node' ? selected.id : null}
        onAddNode={() => setShowAddNode(true)}
        onAddRelationship={() => setShowAddRel(true)}
        onShowTimeline={() => setShowTimeline(true)}
        onOpenSettings={() => setShowSettings(true)}
        hiddenNodeIds={hiddenNodeIds}
        allHiddenNodeIds={allHiddenNodeIds}
        onSoloNode={soloNode}
        onHideNode={hideNode}
        onShowNode={showNode}
        onHideAllNodes={hideAllNodes}
        onUnhideAllNodes={unhideAllNodes}
        hiddenRelLabels={hiddenRelLabels}
        soloRelLabels={soloRelLabels}
        onSoloRelLabel={soloRelLabel}
        onHideRelLabel={hideRelLabel}
        onShowRelLabel={showRelLabel}
        onHideAllRelLabels={hideAllRelLabels}
        onUnhideAllRelLabels={unhideAllRelLabels}
        hiddenTypes={hiddenTypes}
        soloTypes={soloTypes}
        onSoloType={soloType}
        onHideType={hideType}
        onShowType={showType}
        onHideAllTypes={hideAllTypes}
        onUnhideAllTypes={unhideAllTypes}
        allTags={allTags}
        hiddenTagNames={hiddenTagNames}
        soloTagNames={soloTagNames}
        onSoloTagName={soloTagName}
        onHideTagName={hideTagName}
        onShowTagName={showTagName}
        onHideAllTagNames={hideAllTagNames}
        onUnhideAllTagNames={unhideAllTagNames}
        soloNodeIds={soloNodeIds}
        filters={filters}
        onAddFilter={addFilter}
        onUpdateFilter={updateFilter}
        onRemoveFilter={removeFilter}
        filterTypes={filterTypes}
        filterTagNames={filterTagNames}
        onToggleFilterType={toggleFilterType}
        onToggleFilterTagName={toggleFilterTagName}
        onClearTypeTagFilters={clearTypeTagFilters}
        filterIncludeConnected={filterIncludeConnected}
        onToggleFilterIncludeConnected={() => setFilterIncludeConnected(v => !v)}
        open={sidebarOpen}
        onCollapse={() => setSidebarOpen(false)}
        onNodeFocus={handleNodeFocus}
        storyGraphs={storyGraphs}
        activeGraphId={activeGraphId}
        onSwitchGraph={handleSwitchGraph}
        onNewGraph={handleNewGraph}
        onRenameGraph={handleRenameGraph}
        onDeleteGraph={handleDeleteGraph}
        onShare={() => setShowShareDialog(true)}
        userEmail={AUTH_ENABLED ? authUser?.profile?.email : undefined}
        onSignOut={AUTH_ENABLED ? () => authObj?.removeUser() : undefined}
        onOpenTypeManager={() => setShowSettings(true)}
        onQuickRel={(e) => { setQuickRelPos({ x: e.clientX + 12, y: e.clientY - 20 }); setQuickRelMode(true) }}
      />

      <main className="graph-area">
        <button
          className={`sidebar-toggle-btn${sidebarOpen ? ' hidden-desktop' : ''}`}
          onClick={() => setSidebarOpen((v) => !v)}
          title="Open sidebar"
        >
          ☰
        </button>

        {error && (
          <div className="error-banner">
            {error}
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <GraphView
          ref={graphRef}
          graphData={graphData}
          onNodeClick={handleNodeClick}
          onEdgeClick={handleEdgeClick}
          onBgClick={handleBgClick}
          onNodeRightClick={handleNodeRightClick}
          onEdgeRightClick={handleEdgeRightClick}
          onBgRightClick={handleBgRightClick}
          selectedId={selected?.id}
          focusNodeId={focusNodeId}
          onFocusConsumed={() => setFocusNodeId(null)}
          hiddenNodeIds={allHiddenNodeIds}
          hiddenEdgeIds={allHiddenEdgeIds}
          onSelectionChange={handleSelectionChange}
          selectionMode={selectionMode}
          multiSelectActive={multiSelectedNodeIds.length > 1}
          onBoxSelectDone={() => setSelectionMode('normal')}
          onBoxSelectToggle={() => setSelectionMode(m => m === 'box' ? 'normal' : 'box')}
          quickRelFromIds={quickRelMode ? quickRelFromIds : null}
          quickRelToIds={quickRelMode ? quickRelToIds : null}
          graphId={activeGraphId}
          loadPositions={async (gid) => {
            try { return await api.getPositions(gid) } catch { return {} }
          }}
          savePositions={async (gid, positions) => {
            try { await api.savePositions(gid, positions) } catch { /* silent */ }
          }}
        />

        {quickRelMode && (
          <QuickRelBar
            ref={quickRelRef}
            nodes={graphData.nodes.map(n => n.data)}
            existingLabels={existingRelLabels}
            selectedNodeId={selected?.type === 'node' ? selected.id : null}
            initialFromIds={multiSelectedNodeIds.length > 0 ? multiSelectedNodeIds : undefined}
            initialPosition={quickRelPos}
            onFromToChange={({ fromIds, toIds }) => {
              setQuickRelFromIds(fromIds)
              setQuickRelToIds(toIds)
            }}
            onDone={async (count) => {
              setQuickRelMode(false)
              setQuickRelPos(null)
              setQuickRelFromIds([])
              setQuickRelToIds([])
              await loadGraph()
            }}
            onCancel={() => {
              setQuickRelMode(false)
              setQuickRelPos(null)
              setQuickRelFromIds([])
              setQuickRelToIds([])
            }}
          />
        )}

      </main>
      {storyGraphs.some(g => g.id === activeGraphId) && <>
        <FeedbackPanel key={`feedback-${activeGraphId}`} graphId={activeGraphId} open={workflowPanel === 'feedback'} onMinimize={() => setWorkflowPanel(null)} />
        <AssistantPanel key={`assistant-${activeGraphId}`} graphId={activeGraphId} selectedIds={multiSelectedNodeIds.length ? multiSelectedNodeIds : selected?.type === 'node' ? [selected.id] : []} open={workflowPanel === 'assistant'} onMinimize={() => setWorkflowPanel(null)} />
      </>}
      {showLayers && <LayerManager graphId={activeGraphId} layers={layers} nodeTypes={nodeTypes} nodes={graphData.nodes.map(n => n.data)} onChanged={async () => { await reloadLayers(); setHiddenLayers(new Set()); setSoloLayers(new Set()) }} onClose={() => setShowLayers(false)} />}

      {multiSelectedNodeIds.length > 1 && (
        <MultiSelectPanel
          selectedIds={multiSelectedNodeIds}
          graphData={graphData}
          onClose={() => {
            setMultiSelectedNodeIds([])
            graphRef.current?.clearSelection()
          }}
          onAddRelationship={() => setShowAddRel(true)}
          onHideAll={handleBulkHide}
          onDeleteAll={handleBulkDelete}
          onAlign={handleAlignNodes}
        />
      )}

      {selected?.type === 'node' && multiSelectedNodeIds.length <= 1 && (
        <NodePanel
          nodeData={selected.data}
          relationships={nodeRelationships}
          onEdit={() => { setContextMenu(null); setEditingNode(selected.data) }}
          onAddRelationship={() => { setContextMenu(null); setShowAddRel(true) }}
          onDelete={handleDeleteNode}
          onRelationshipDelete={handleRelationshipDelete}
          onRelationshipSwap={handleSwapRelationship}
          onClose={() => { setSelected(null); setNodeRelationships([]) }}
          isHidden={allHiddenNodeIds.has(String(selected.id))}
          onToggleHide={() => allHiddenNodeIds.has(String(selected.id)) ? showNode(selected.id) : hideNode(selected.id)}
        />
      )}

      {selected?.type === 'edge' && (
        <EdgePanel
          edgeData={selected.data}
          onDelete={handleDeleteEdge}
          onClose={() => setSelected(null)}
          onSaved={handleEdgeSaved}
          existingLabels={existingRelLabels}
          existingMetaKeys={existingRelMetaKeys}
        />
      )}

      {(showAddNode || editingNode) && (
        <AddNodeModal
          nodeTypes={nodeTypes}
          allTags={allTags}
          initialData={editingNode}
          existingMetaKeys={existingNodeMetaKeys}
          existingRelLabels={existingRelLabels}
          nodes={graphData.nodes.map(n => n.data)}
          onSave={afterNodeSaved}
          onClose={() => { setShowAddNode(false); setEditingNode(null) }}
          onTagCreated={handleTagCreated}
          onTypeCreated={loadNodeTypes}
          graphId={activeGraphId}
        />
      )}

      {showAddRel && (
        <AddRelationshipModal
          nodes={graphData.nodes.map((n) => n.data)}
          sourceId={selected?.type === 'node' ? selected.id : null}
          sourceIds={multiSelectedNodeIds.length > 1 ? multiSelectedNodeIds : undefined}
          existingLabels={existingRelLabels}
          existingMetaKeys={existingRelMetaKeys}
          onSave={afterRelSaved}
          onClose={() => setShowAddRel(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          nodeTypes={nodeTypes}
          onUpdateTypes={async () => { await loadNodeTypes(); await loadGraph() }}
          onClose={() => setShowSettings(false)}
          onUpdateGraph={loadGraph}
          activeGraphId={activeGraphId}
          graphData={graphData}
          allTags={allTags}
          storyTitle={storyGraphs?.find(g => g.id === activeGraphId)?.title}
          onImportComplete={async () => { await loadGraph(); await loadNodeTypes(); await loadTags(); await reloadLayers() }}
        />
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          title={ctxIsNode ? ctxData.label : ctxData.label}
          subtitle={ctxIsNode ? ctxData.type : `${ctxData.source_name} → ${ctxData.target_name}`}
          items={ctxIsNode ? [
            { label: '+ Rel', onClick: () => setShowAddRel(true) },
            { label: '⚡ Quick Rel', onClick: () => { setQuickRelPos({ x: contextMenu.x, y: contextMenu.y }); setQuickRelMode(true); setContextMenu(null) } },
            { label: '+ Tag', onClick: () => { setTaggingNode({ data: ctxData, x: contextMenu.x, y: contextMenu.y }); setContextMenu(null) } },
            { label: 'Edit', onClick: () => setEditingNode(ctxData) },
            { label: ctxIsHidden ? 'Unhide from graph' : 'Hide from graph', onClick: () => ctxIsHidden ? showNode(ctxData.id) : hideNode(ctxData.id) },
            ...(multiSelectedNodeIds.length >= 2 ? [
              'divider',
              { label: '↔ Align V-Centers', onClick: () => { handleAlignNodes('center-v'); setContextMenu(null) }},
              { label: '↕ Align H-Centers', onClick: () => { handleAlignNodes('center-h'); setContextMenu(null) }},
              ...(multiSelectedNodeIds.length >= 3 ? [
                { label: '↕ Distribute Vertically', onClick: () => { handleAlignNodes('dist-v'); setContextMenu(null) }},
                { label: '↔ Distribute Horizontally', onClick: () => { handleAlignNodes('dist-h'); setContextMenu(null) }},
              ] : []),
            ] : []),
            'divider',
            { label: 'Delete', onClick: handleDeleteNode, danger: true },
          ] : [
            { label: '↕ Swap Direction', onClick: () => handleSwapRelationship(ctxData.rel_id) },
            'divider',
            { label: 'Delete', onClick: handleDeleteEdge, danger: true },
          ]}
          onClose={() => setContextMenu(null)}
        />
      )}

      {bgContextMenu && (
        <ContextMenu
          x={bgContextMenu.x}
          y={bgContextMenu.y}
          title="Canvas"
          items={[
            { label: '+ Add Node Here', onClick: () => { setPendingNodePosition({ x: bgContextMenu.graphX, y: bgContextMenu.graphY }); setShowAddNode(true); setBgContextMenu(null) }},
            { label: '⊞ Fit All', onClick: () => { graphRef.current?.fitGraph(); setBgContextMenu(null) }},
            { label: '⟲ Relayout', onClick: () => { graphRef.current?.relayout(); setBgContextMenu(null) }},
            { label: selectionMode === 'box' ? '✓ Box Select (on)' : '⬚ Box Select', onClick: () => { setSelectionMode(m => m === 'box' ? 'normal' : 'box'); setBgContextMenu(null) }},
            ...(multiSelectedNodeIds.length >= 2 ? [
              'divider',
              { label: '⟺ Align Vertically', onClick: () => { handleAlignNodes('center-v'); setBgContextMenu(null) }},
              { label: '⟺ Align Horizontally', onClick: () => { handleAlignNodes('center-h'); setBgContextMenu(null) }},
              ...(multiSelectedNodeIds.length >= 3 ? [
                { label: '↕ Distribute Vertically', onClick: () => { handleAlignNodes('dist-v'); setBgContextMenu(null) }},
                { label: '↔ Distribute Horizontally', onClick: () => { handleAlignNodes('dist-h'); setBgContextMenu(null) }},
              ] : []),
            ] : []),
          ]}
          onClose={() => setBgContextMenu(null)}
        />
      )}

      {showTimeline && (
        <Timeline
          graphData={{ nodes: graphData.nodes.filter(n => !allHiddenNodeIds.has(String(n.data.id))), edges: graphData.edges.filter(e => !allHiddenNodeIds.has(String(e.data.source)) && !allHiddenNodeIds.has(String(e.data.target)) && !allHiddenEdgeIds.has(String(e.data.id))) }}
          onEditNode={node => { setShowTimeline(false); setEditingNode(node) }}
          onClose={() => setShowTimeline(false)}
          focusNodeIds={
            multiSelectedNodeIds.length > 0
              ? multiSelectedNodeIds
              : (selected?.type === 'node' ? [selected.id] : [])
          }
        />
      )}

      {taggingNode && (() => {
        const liveNode = graphData.nodes.find(n => String(n.data.id) === String(taggingNode.data.id))
        const nodeData = liveNode?.data ?? taggingNode.data
        return (
          <QuickTagMenu
            node={nodeData}
            allTags={allTags}
            x={taggingNode.x}
            y={taggingNode.y}
            onClose={() => setTaggingNode(null)}
            onChanged={handleTagChanged}
          />
        )
      })()}

      {showShareDialog && (
        <ShareDialog
          graphId={activeGraphId}
          onClose={() => setShowShareDialog(false)}
        />
      )}
      </div>
    </LoginGate>
  )
}
