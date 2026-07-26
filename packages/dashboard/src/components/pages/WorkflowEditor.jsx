import { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowLeft, Play, Save, CheckCircle, XCircle, Clock, AlertTriangle, Plus, ChevronLeft, ChevronRight, X, Zap, Power } from 'lucide-react';
import WorkflowGraph from '../canvas/WorkflowGraph';
import NodeConfigPanel from '../canvas/NodeConfigPanel';
import { usePolling } from '../../hooks';
import { relativeTime, fmt$$ } from '../../utils';

const BASE = '/api';

async function fetchWorkflow(id) {
  const r = await fetch(`${BASE}/workflows/${id}`);
  return r.json();
}

const RUN_STATUS_ICON = {
  completed: { icon: CheckCircle, color: 'text-green' },
  failed:    { icon: XCircle,     color: 'text-red' },
  running:   { icon: Clock,       color: 'text-accent' },
  cancelled: { icon: AlertTriangle, color: 'text-yellow' },
};

const NODE_CATALOG = [
  {
    category: 'Triggers', color: '#60a5fa', bg: 'rgba(96,165,250,0.1)',
    nodes: [
      { type: 'trigger/schedule', label: 'Schedule', emoji: '⏰', desc: 'Run on a cron schedule' },
      { type: 'trigger/webhook',  label: 'Webhook',  emoji: '🔗', desc: 'Trigger via HTTP' },
      { type: 'trigger/manual',   label: 'Manual',   emoji: '🔘', desc: 'Run manually' },
    ],
  },
  {
    category: 'AI', color: '#818cf8', bg: 'rgba(129,140,248,0.1)',
    nodes: [
      { type: 'ai/transform', label: 'Transform', emoji: '🤖', desc: 'Process with AI' },
      { type: 'ai/decide',    label: 'Decide',    emoji: '🧠', desc: 'AI decision making' },
      { type: 'ai/generate',  label: 'Generate',  emoji: '✨', desc: 'Generate content' },
      { type: 'ai/guard',     label: 'Guard',     emoji: '🛡', desc: 'Safety check' },
    ],
  },
  {
    category: 'Tools', color: '#34d399', bg: 'rgba(52,211,153,0.1)',
    nodes: [
      { type: 'tool/http',     label: 'HTTP',     emoji: '🌐', desc: 'Call an API' },
      { type: 'tool/email',    label: 'Email',    emoji: '📧', desc: 'Send email' },
      { type: 'tool/mcp',      label: 'MCP Tool', emoji: '🔧', desc: 'MCP integration' },
      { type: 'tool/database', label: 'Database', emoji: '🗃', desc: 'Query database' },
    ],
  },
  {
    category: 'Logic', color: '#fbbf24', bg: 'rgba(251,191,36,0.1)',
    nodes: [
      { type: 'logic/branch', label: 'Branch', emoji: '🔀', desc: 'Conditional split' },
      { type: 'logic/loop',   label: 'Loop',   emoji: '🔄', desc: 'Repeat steps' },
      { type: 'logic/output', label: 'Output', emoji: '📤', desc: 'Final output' },
    ],
  },
];

// ── DAG utilities ──────────────────────────────────────────────────
/** Returns true if adding src→tgt would create a cycle or is a duplicate */
function dagViolation(nodes, edges, srcId, tgtId) {
  if (srcId === tgtId) return 'self-loop';
  if (edges.some(e => e.source === srcId && e.target === tgtId)) return 'duplicate';
  // BFS from tgtId; if we reach srcId → cycle
  const adj = {};
  edges.forEach(e => { (adj[e.source] ??= []).push(e.target); });
  const visited = new Set([tgtId]);
  const queue = [tgtId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === srcId) return 'cycle';
    for (const nxt of (adj[cur] || [])) {
      if (!visited.has(nxt)) { visited.add(nxt); queue.push(nxt); }
    }
  }
  return null;
}

function humanCron(expr) {
  if (!expr) return null;
  const p = expr.trim().split(/\s+/);
  if (p.length < 5) return expr;
  const [min, hour, , , dow] = p;
  const h = parseInt(hour), m = parseInt(min);
  if (isNaN(h) || isNaN(m)) return expr;
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  const day = dow === '*' ? 'every day'
    : dow === '1-5' ? 'Mon–Fri'
    : dow === '0,6' || dow === '6,0' ? 'weekends'
    : `day ${dow}`;
  return `${time} · ${day}`;
}

function NodePalette({ onAdd, collapsed, onToggle, addAfterNodeId, addAfterNodeLabel, onCancelAddAfter }) {
  return (
    <div className="shrink-0 flex flex-col h-full"
      style={{
        width: collapsed ? 40 : 188,
        borderRight: '1px solid rgba(0,0,0,0.07)',
        background: 'rgba(255,255,255,0.88)',
        backdropFilter: 'blur(20px)',
        transition: 'width 0.2s ease',
        position: 'relative',
        zIndex: 10,
      }}>

      {/* CSS for palette button hover — avoids JS style manipulation */}
      <style>{`
        .palette-btn { display:flex; align-items:center; gap:8px; width:100%; padding:6px 8px; border-radius:9px; border:1px solid transparent; cursor:pointer; text-align:left; background:transparent; transition:all 0.12s; }
        .palette-btn:hover { background:rgba(0,0,0,0.05); border-color:rgba(0,0,0,0.1); }
        .palette-btn:active { transform:scale(0.97); background:rgba(0,0,0,0.08); }
        .palette-toggle { display:flex; align-items:center; justify-content:center; padding:4px; border-radius:6px; cursor:pointer; border:none; background:transparent; color:#aeaeb2; transition:all 0.12s; }
        .palette-toggle:hover { color:#1d1d1f; background:rgba(0,0,0,0.06); }
      `}</style>

      {/* Header */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 8px 8px', borderBottom:'1px solid rgba(0,0,0,0.06)' }}>
        {!collapsed && (
          <span style={{ fontSize:9, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'#aeaeb2', paddingLeft:4 }}>Add Node</span>
        )}
        <button className="palette-toggle" onClick={onToggle}
          title={collapsed ? 'Expand palette' : 'Collapse palette'}
          style={{ marginLeft: collapsed ? 'auto' : 'auto' }}>
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </div>

      {/* "Adding after" mode banner */}
      {!collapsed && addAfterNodeId && (
        <div style={{ margin:'6px 6px 0', padding:'6px 8px', borderRadius:9, background:'rgba(0,122,255,0.07)', border:'1px solid rgba(0,122,255,0.2)' }}>
          <p style={{ fontSize:9, color:'#007AFF', fontWeight:700, marginBottom:2 }}>ADDING AFTER</p>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:4 }}>
            <p style={{ fontSize:10, color:'#1d1d1f', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1 }}>{addAfterNodeLabel || 'Node'}</p>
            <button onClick={onCancelAddAfter} type="button" title="Cancel"
              style={{ color:'#aeaeb2', cursor:'pointer', border:'none', background:'transparent', padding:'2px', borderRadius:4, display:'flex', alignItems:'center' }}
              onMouseEnter={e => e.currentTarget.style.color='#1d1d1f'}
              onMouseLeave={e => e.currentTarget.style.color='#aeaeb2'}>
              <X size={10} />
            </button>
          </div>
        </div>
      )}

      {/* Expanded: node list */}
      {!collapsed && (
        <div style={{ flex:1, overflowY:'auto', padding:'8px 6px' }}>
          {NODE_CATALOG.map(({ category, color, nodes }) => {
            const cls = `palette-btn palette-btn-${category.toLowerCase()}`;
            return (
              <div key={category} style={{ marginBottom:12 }}>
                <p style={{ fontSize:9, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color, paddingLeft:4, marginBottom:4 }}>
                  {category}
                </p>
                {nodes.map(n => (
                  <button key={n.type} className={cls}
                    onClick={() => { onAdd(n); }}
                    type="button">
                    <span style={{ fontSize:14, lineHeight:1, flexShrink:0 }}>{n.emoji}</span>
                    <div style={{ minWidth:0 }}>
                      <p style={{ fontSize:11, fontWeight:600, color:'#1d1d1f', lineHeight:'1.2', marginBottom:1 }}>{n.label}</p>
                      <p style={{ fontSize:9, color:'#aeaeb2', lineHeight:'1.2' }}>{n.desc}</p>
                    </div>
                    <Plus size={10} style={{ color:'#aeaeb2', flexShrink:0, marginLeft:'auto', opacity:0.5 }} />
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsed: emoji-only buttons */}
      {collapsed && (
        <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', padding:'6px 0', gap:4, overflowY:'auto' }}>
          {NODE_CATALOG.flatMap(({ nodes }) =>
            nodes.map(n => (
              <button key={n.type} type="button"
                onClick={() => onAdd(n)}
                title={`Add ${n.label}: ${n.desc}`}
                style={{ fontSize:14, padding:'4px', borderRadius:6, cursor:'pointer', border:'1px solid transparent', background:'transparent', transition:'background 0.15s', display:'flex', alignItems:'center', justifyContent:'center' }}
                onMouseEnter={e => e.currentTarget.style.background='rgba(0,0,0,0.06)'}
                onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                {n.emoji}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function HintBar({ onDismiss, hasSelectedNode }) {
  const steps = [
    { num: '1', text: 'Click any node to configure it' },
    { num: '2', text: 'Add steps from the left panel' },
    { num: '3', text: 'Run to test · Toggle to schedule' },
  ];
  return (
    <div className="flex items-center gap-6 px-6 py-2 shrink-0"
      style={{ background: 'rgba(0,122,255,0.04)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
      <div className="flex items-center gap-1 shrink-0" style={{ color: '#007AFF' }}>
        <Zap className="h-3 w-3" />
        <span className="text-[10px] font-semibold">Quick start</span>
      </div>
      <div className="flex items-center gap-4 flex-1">
        {steps.map(s => (
          <div key={s.num} className="flex items-center gap-1.5">
            <span className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white shrink-0"
              style={{ background: '#007AFF' }}>{s.num}</span>
            <span className="text-[11px]" style={{ color: '#6e6e73' }}>{s.text}</span>
          </div>
        ))}
      </div>
      <button onClick={onDismiss} className="cursor-pointer transition-colors shrink-0" style={{ color: '#aeaeb2', background: 'none', border: 'none' }}
        onMouseEnter={e => e.currentTarget.style.color='#1d1d1f'} onMouseLeave={e => e.currentTarget.style.color='#aeaeb2'}>
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function WorkflowEditor({ workflowId, onBack }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [addAfterNodeId, setAddAfterNodeId] = useState(null); // "add after" mode
  const [dagError, setDagError] = useState(null);
  // Live run state updated via SSE
  const [liveNodeStatus, setLiveNodeStatus] = useState({}); // node_id → 'running'|'ok'|'error'|'skipped'
  const [liveRunStatus, setLiveRunStatus] = useState(null); // 'completed'|'failed'|'cancelled'
  const [bottomHeight, setBottomHeight] = useState(130); // px — resizable
  const graphInstanceRef = useRef(null);
  const sseRef = useRef(null);
  const resizingRef = useRef(false);
  const resizeStartY = useRef(0);
  const resizeStartH = useRef(0);

  const handleResizeMouseDown = useCallback((e) => {
    e.preventDefault();
    resizingRef.current = true;
    resizeStartY.current = e.clientY;
    resizeStartH.current = bottomHeight;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!resizingRef.current) return;
      const delta = resizeStartY.current - ev.clientY; // drag up = bigger panel
      const next = Math.max(60, Math.min(500, resizeStartH.current + delta));
      setBottomHeight(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [bottomHeight]);

  const fetchRuns = useCallback(async () => {
    const r = await fetch(`${BASE}/workflows/${workflowId}/runs`);
    return r.json();
  }, [workflowId]);
  const { data: runs, refresh: refreshRuns } = usePolling(fetchRuns, 3000);

  useEffect(() => {
    fetchWorkflow(workflowId).then(wf => {
      setWorkflow(wf);
      setLoading(false);
    });
  }, [workflowId]);

  const handleSave = async () => {
    setSaving(true);
    const r = await fetch(`${BASE}/workflows/${workflowId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nodes: workflow.nodes,
        edges: workflow.edges,
        name: workflow.name,
        description: workflow.description,
        trigger_type: workflow.trigger_type,
        trigger_config: workflow.trigger_config,
        guardrails: workflow.guardrails,
      }),
    });
    const updated = await r.json();
    setWorkflow(updated);
    setSaving(false);
  };

  const handleRun = async () => {
    // Reset live state
    setLiveNodeStatus({});
    setLiveRunStatus(null);
    setIsRunning(true);

    // Kick off the run — returns immediately with the run record
    const resp = await fetch(`${BASE}/workflows/${workflowId}/run`, { method: 'POST' });
    const run = await resp.json();

    // Open SSE stream for live progress
    if (sseRef.current) sseRef.current.close();
    const es = new EventSource(`${BASE}/workflows/${workflowId}/runs/${run.id}/stream`);
    sseRef.current = es;

    es.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data);
        if (event.type === 'node_start') {
          setLiveNodeStatus(prev => ({ ...prev, [event.node_id]: 'running' }));
        } else if (event.type === 'node_complete') {
          setLiveNodeStatus(prev => ({ ...prev, [event.node_id]: event.status }));
        } else if (event.type === 'node_skip') {
          setLiveNodeStatus(prev => ({ ...prev, [event.node_id]: 'skipped' }));
        } else if (event.type === 'run_complete') {
          setLiveRunStatus(event.status);
          setIsRunning(false);
          es.close();
          sseRef.current = null;
          refreshRuns();
        }
      } catch (_) { /* ignore parse errors */ }
    };

    es.onerror = () => {
      setIsRunning(false);
      es.close();
      sseRef.current = null;
      refreshRuns();
    };
  };

  const handleNodeConfigSave = (nodeId, { label, config }) => {
    setWorkflow(wf => ({
      ...wf,
      nodes: wf.nodes.map(n => n.id === nodeId ? { ...n, label, config } : n),
    }));
    setSelectedNodeId(null);
  };

  const handleToggleStatus = async () => {
    const newStatus = workflow.status === 'active' ? 'inactive' : 'active';
    const r = await fetch(`${BASE}/workflows/${workflowId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    const updated = await r.json();
    setWorkflow(updated);
  };

  const handleAddNode = useCallback((nodeDef) => {
    const id = `n${Date.now()}`;
    let blocked = null;
    setWorkflow(wf => {
      // Source: addAfterNodeId if set, else last node
      const sourceNode = addAfterNodeId
        ? wf.nodes.find(n => n.id === addAfterNodeId)
        : wf.nodes[wf.nodes.length - 1];

      const newNode = { id, type: nodeDef.type, label: nodeDef.label, config: {} };
      let newEdges = [];

      if (sourceNode) {
        const violation = dagViolation(wf.nodes, wf.edges, sourceNode.id, id);
        if (violation) { blocked = violation; return wf; }
        newEdges = [{ id: `e${sourceNode.id}_${id}`, source: sourceNode.id, target: id }];
      }

      // Warn about second trigger
      if (nodeDef.type.startsWith('trigger/') && wf.nodes.some(n => n.type?.startsWith('trigger/'))) {
        blocked = 'only-one-trigger';
        return wf;
      }

      return { ...wf, nodes: [...wf.nodes, newNode], edges: [...wf.edges, ...newEdges] };
    });

    if (blocked) {
      const msg = blocked === 'cycle' ? 'Cannot add: would create a cycle'
        : blocked === 'duplicate' ? 'Cannot add: edge already exists'
        : blocked === 'only-one-trigger' ? 'Only one trigger node per workflow'
        : 'Invalid connection';
      setDagError(msg);
      setTimeout(() => setDagError(null), 3000);
      return;
    }

    setAddAfterNodeId(null);
    setSelectedNodeId(id);
    setTimeout(() => {
      graphInstanceRef.current?.fitView({ padding: 0.3, duration: 400 });
    }, 80);
  }, [addAfterNodeId]);

  const handleDeleteNode = useCallback((nodeId) => {
    setWorkflow(wf => {
      const incoming = wf.edges.filter(e => e.target === nodeId);
      const outgoing = wf.edges.filter(e => e.source === nodeId);

      // Bridge edges: for each predecessor → each successor (skip if would cycle)
      const bridgeEdges = [];
      incoming.forEach(inc => {
        outgoing.forEach(out => {
          const violation = dagViolation(
            wf.nodes.filter(n => n.id !== nodeId),
            wf.edges.filter(e => e.source !== nodeId && e.target !== nodeId),
            inc.source, out.target
          );
          if (!violation) {
            bridgeEdges.push({ id: `e${inc.source}_${out.target}`, source: inc.source, target: out.target });
          }
        });
      });

      return {
        ...wf,
        nodes: wf.nodes.filter(n => n.id !== nodeId),
        edges: [
          ...wf.edges.filter(e => e.source !== nodeId && e.target !== nodeId),
          ...bridgeEdges,
        ],
      };
    });
    setSelectedNodeId(prev => prev === nodeId ? null : prev);
    setAddAfterNodeId(prev => prev === nodeId ? null : prev);
    setTimeout(() => {
      graphInstanceRef.current?.fitView({ padding: 0.3, duration: 300 });
    }, 60);
  }, []);

  const handleAddAfterNode = useCallback((nodeId) => {
    setAddAfterNodeId(nodeId);
    setPaletteCollapsed(false);
  }, []);

  // Called from inline node picker on each node — adds a connected node immediately
  const handleDirectAdd = useCallback((sourceNodeId, nodeDef) => {
    const newId = `n${Date.now()}`;
    setWorkflow(wf => {
      const sourceNode = wf.nodes.find(n => n.id === sourceNodeId);
      if (nodeDef.type.startsWith('trigger/') && wf.nodes.some(n => n.type?.startsWith('trigger/'))) {
        return wf;
      }
      const newNode = { id: newId, type: nodeDef.type, label: nodeDef.label, config: {} };
      const newEdge = sourceNode
        ? [{ id: `e${sourceNodeId}_${newId}`, source: sourceNodeId, target: newId }]
        : [];
      if (sourceNode) {
        const violation = dagViolation(wf.nodes, wf.edges, sourceNodeId, newId);
        if (violation) {
          const msg = violation === 'cycle' ? 'Cannot add: would create a cycle'
            : violation === 'duplicate' ? 'Connection already exists'
            : 'Invalid connection';
          setDagError(msg);
          setTimeout(() => setDagError(null), 3000);
          return wf;
        }
      }
      return { ...wf, nodes: [...wf.nodes, newNode], edges: [...wf.edges, ...newEdge] };
    });
    setSelectedNodeId(newId);
    setAddAfterNodeId(null);
    setTimeout(() => graphInstanceRef.current?.fitView({ padding: 0.3, duration: 400 }), 80);
  }, []);

  const handleConnect = useCallback(({ source, target, sourceHandle, targetHandle, label }) => {
    const violation = dagViolation(
      workflow?.nodes || [],
      workflow?.edges || [],
      source, target
    );
    if (violation) {
      const msg = violation === 'cycle' ? 'Cannot connect: would create a cycle'
        : violation === 'duplicate' ? 'Connection already exists'
        : violation === 'self-loop' ? 'Cannot connect a node to itself'
        : 'Invalid connection';
      setDagError(msg);
      setTimeout(() => setDagError(null), 3000);
      return;
    }
    const edgeId = `e${source}_${target}${sourceHandle ? `_${sourceHandle}` : ''}`;
    setWorkflow(wf => ({
      ...wf,
      edges: [...wf.edges, { id: edgeId, source, target, sourceHandle: sourceHandle || null, targetHandle: targetHandle || null, label: label || null }],
    }));
  }, [workflow]);

  const handleEdgeDelete = useCallback((edgeIds) => {
    setWorkflow(wf => ({
      ...wf,
      edges: wf.edges.filter(e => !edgeIds.includes(e.id)),
    }));
  }, []);

  if (loading) return (
    <div className="h-full flex items-center justify-center">
      <div className="text-sm text-muted shimmer px-8 py-3 rounded-xl">Loading workflow...</div>
    </div>
  );
  if (!workflow) return <div className="text-sm text-red text-center py-16">Workflow not found</div>;

  const selectedNode = workflow.nodes.find(n => n.id === selectedNodeId);
  const latestRun = runs?.[0];
  const triggerNode = workflow.nodes.find(n => n.type?.startsWith('trigger/'));
  const schedule = triggerNode?.type === 'trigger/schedule'
    ? humanCron(triggerNode.config?.cron)
    : null;
  const isActive = workflow.status === 'active';

  return (
    <div className="h-full flex flex-col">

      {/* ── Header ─────────────────────────────────────────── */}
      <div className="flex items-center gap-4 px-5 py-3 shrink-0"
        style={{ borderBottom: '1px solid rgba(0,0,0,0.07)', background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(20px)', boxShadow: '0 1px 0 rgba(0,0,0,0.04)' }}>

        <button onClick={onBack}
          className="p-1.5 rounded-lg cursor-pointer shrink-0 transition-colors"
          style={{ color: '#aeaeb2', background: 'none', border: 'none' }}
          onMouseEnter={e => { e.currentTarget.style.color='#1d1d1f'; e.currentTarget.style.background='rgba(0,0,0,0.06)'; }}
          onMouseLeave={e => { e.currentTarget.style.color='#aeaeb2'; e.currentTarget.style.background='none'; }}
          title="Back to workflows">
          <ArrowLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="text-base">{workflow.icon}</span>
          <h1 className="text-sm font-semibold truncate" style={{ color: '#1d1d1f', letterSpacing: '-0.01em' }}>{workflow.name}</h1>
          {workflow.description && (
            <span className="text-xs truncate hidden md:block" style={{ color: '#aeaeb2' }}>— {workflow.description}</span>
          )}
        </div>

        {/* Schedule hint */}
        {schedule && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full hidden lg:flex shrink-0"
            style={{ background: 'rgba(0,0,0,0.05)', border: '1px solid rgba(0,0,0,0.08)' }}>
            <Clock className="h-3 w-3" style={{ color: '#aeaeb2' }} />
            <span className="text-[11px]" style={{ color: '#6e6e73' }}>{schedule}</span>
          </div>
        )}

        {/* Active toggle — clear affordance */}
        <button onClick={handleToggleStatus}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all shrink-0"
          style={isActive
            ? { background: 'rgba(52,199,89,0.1)', color: '#34c759', border: '1px solid rgba(52,199,89,0.3)', borderRadius: 980 }
            : { background: 'rgba(0,0,0,0.05)', color: '#aeaeb2', border: '1px solid rgba(0,0,0,0.1)', borderRadius: 980 }}
          title={isActive ? 'Click to deactivate (stop scheduling)' : 'Click to activate (start scheduling)'}>
          <Power className="h-3 w-3" />
          {isActive ? 'Active' : 'Inactive'}
          <span className="text-[9px] opacity-60">{isActive ? '(click to pause)' : '(click to activate)'}</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button onClick={handleRun} disabled={isRunning}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: '#34c759', color: '#fff', border: 'none', borderRadius: 980, boxShadow: '0 1px 4px rgba(52,199,89,0.3)' }}
            onMouseEnter={e => { if (!isRunning) { e.currentTarget.style.background='#2db84d'; e.currentTarget.style.boxShadow='0 2px 10px rgba(52,199,89,0.4)'; } }}
            onMouseLeave={e => { e.currentTarget.style.background='#34c759'; e.currentTarget.style.boxShadow='0 1px 4px rgba(52,199,89,0.3)'; }}
            title="Run this workflow now (test run)">
            <Play className="h-3.5 w-3.5" fill="currentColor" />
            {isRunning ? 'Running…' : 'Run now'}
          </button>
          <button onClick={handleSave} disabled={saving}
            className="btn-primary text-sm py-2"
            title="Save changes">
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {/* ── Hint bar ───────────────────────────────────────── */}
      {!hintDismissed && (
        <HintBar onDismiss={() => setHintDismissed(true)} />
      )}

      {/* ── Main area ──────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">

        {/* Node palette */}
        <NodePalette
          onAdd={handleAddNode}
          collapsed={paletteCollapsed}
          onToggle={() => setPaletteCollapsed(v => !v)}
          addAfterNodeId={addAfterNodeId}
          addAfterNodeLabel={workflow.nodes.find(n => n.id === addAfterNodeId)?.label}
          onCancelAddAfter={() => setAddAfterNodeId(null)}
        />

        {/* Graph canvas */}
        <div className="flex-1 relative" style={{ background: '#f2f2f7' }}>
          <WorkflowGraph
            nodes={workflow.nodes}
            edges={workflow.edges}
            runResults={latestRun?.node_results}
            liveNodeStatus={liveNodeStatus}
            onNodeClick={setSelectedNodeId}
            selectedNodeId={selectedNodeId}
            isRunning={isRunning}
            onReady={inst => { graphInstanceRef.current = inst; }}
            onDelete={handleDeleteNode}
            onAddAfter={handleAddAfterNode}
            onDirectAdd={handleDirectAdd}
            onConnect={handleConnect}
            onEdgeDelete={handleEdgeDelete}
          />

            {/* DAG error toast */}
          {dagError && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none fade-in">
              <div className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold"
                style={{ background: 'rgba(255,255,255,0.96)', border: '1px solid rgba(255,59,48,0.25)', color: '#ff3b30', backdropFilter: 'blur(16px)', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}>
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {dagError}
              </div>
            </div>
          )}

            {/* Canvas hint */}
          <div className="absolute bottom-16 left-1/2 -translate-x-1/2 pointer-events-none">
            {selectedNodeId ? (
              <div className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs fade-in"
                style={{ background: 'rgba(255,255,255,0.92)', border: '1px solid rgba(0,122,255,0.2)', color: '#007AFF', backdropFilter: 'blur(12px)', boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}>
                <span>⚙</span>
                <span className="font-medium">Editing: <strong>{workflow.nodes.find(n => n.id === selectedNodeId)?.label || 'Node'}</strong> — configure in the panel →</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs fade-in"
                style={{ background: 'rgba(255,255,255,0.88)', border: '1px solid rgba(0,0,0,0.08)', color: '#6e6e73', backdropFilter: 'blur(12px)', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                <span>👆</span>
                <span>Hover node for actions</span>
                <span style={{ opacity: 0.3 }}>·</span>
                <span>Drag handle → node to connect</span>
                <span style={{ opacity: 0.3 }}>·</span>
                <span>Select edge + Delete to remove</span>
              </div>
            )}
          </div>

        </div>

        {/* Config panel */}
        {selectedNode && (
          <NodeConfigPanel
            node={selectedNode}
            onSave={handleNodeConfigSave}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>

      {/* ── Resize handle ──────────────────────────────────── */}
      <div
        onMouseDown={handleResizeMouseDown}
        onMouseEnter={e => { e.currentTarget.querySelector('.resize-pill').style.background = 'rgba(0,122,255,0.45)'; e.currentTarget.style.background = 'rgba(0,122,255,0.04)'; }}
        onMouseLeave={e => { e.currentTarget.querySelector('.resize-pill').style.background = 'rgba(0,0,0,0.13)'; e.currentTarget.style.background = 'transparent'; }}
        style={{
          height: 8,
          cursor: 'row-resize',
          background: 'transparent',
          flexShrink: 0,
          position: 'relative',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background 0.15s',
        }}
        title="Drag to resize output panel"
      >
        <div className="resize-pill" style={{
          width: 36,
          height: 3,
          borderRadius: 999,
          background: 'rgba(0,0,0,0.13)',
          transition: 'background 0.15s',
          pointerEvents: 'none',
        }} />
      </div>

      {/* ── Run history + output viewer ─────────────────────── */}
      <RunHistory runs={runs} workflowId={workflowId} liveNodeStatus={liveNodeStatus} isRunning={isRunning} height={bottomHeight} />
    </div>
  );
}

// ── Run history with inline output viewer ──────────────────────────────────────
function RunHistory({ runs, workflowId, liveNodeStatus, isRunning, height }) {
  const [expandedRunId, setExpandedRunId] = useState(null);
  const [fullRun, setFullRun] = useState(null);
  const [loadingRun, setLoadingRun] = useState(false);

  // Auto-expand the latest run when it completes
  const latestRun = runs?.[0];
  const prevRunStatus = useRef(null);
  useEffect(() => {
    if (latestRun && prevRunStatus.current === 'running' && latestRun.status !== 'running') {
      handleExpand(latestRun.id);
    }
    prevRunStatus.current = latestRun?.status;
  }, [latestRun?.status]);

  const handleExpand = async (runId) => {
    if (expandedRunId === runId) { setExpandedRunId(null); setFullRun(null); return; }
    setExpandedRunId(runId);
    setLoadingRun(true);
    // Re-fetch the run to get full output (not just the list preview)
    const r = await fetch(`${BASE}/workflows/${workflowId}/runs`);
    const all = await r.json();
    setFullRun(all.find(r => r.id === runId) || null);
    setLoadingRun(false);
  };

  const nodes = fullRun ? Object.entries(fullRun.node_results) : [];

  const ST_COLORS = {
    completed: '#34c759', failed: '#ff3b30', running: '#007AFF', cancelled: '#ff9500',
  };

  return (
    <div className="shrink-0" style={{ height, minHeight: 60, borderTop: '1px solid rgba(0,0,0,0.07)', background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(20px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* History bar */}
      <div className="px-5 py-2" style={{ flex: 1, overflowY: 'auto' }}>
        <div className="flex items-center gap-2 mb-1.5">
          <p className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: '#aeaeb2' }}>Run History</p>
          {runs?.length > 0 && <span className="text-[10px]" style={{ color: '#aeaeb2' }}>({runs.length})</span>}
          {isRunning && (
            <span className="flex items-center gap-1 text-[10px] ml-auto font-semibold" style={{ color: '#007AFF' }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full animate-pulse" style={{ background: '#007AFF' }} />
              Running…
            </span>
          )}
        </div>
        {!runs?.length ? (
          <div className="flex items-center gap-2 text-xs py-1" style={{ color: '#aeaeb2' }}>
            <Play className="h-3 w-3" />
            <span>No runs yet — click <strong style={{ color: '#1d1d1f' }}>Run now</strong> to test</span>
          </div>
        ) : (
          <div className="space-y-0.5">
            {runs.slice(0, 10).map(run => {
              const st = RUN_STATUS_ICON[run.status] || RUN_STATUS_ICON.running;
              const Icon = st.icon;
              const isOpen = expandedRunId === run.id;
              const stColor = ST_COLORS[run.status] || '#007AFF';
              return (
                <button key={run.id} type="button"
                  onClick={() => handleExpand(run.id)}
                  className="w-full flex items-center gap-3 py-1 px-2 rounded-lg text-xs text-left cursor-pointer transition-colors"
                  style={{ background: isOpen ? 'rgba(0,122,255,0.07)' : 'transparent', border: 'none' }}
                  onMouseEnter={e => { if (!isOpen) e.currentTarget.style.background = 'rgba(0,0,0,0.04)'; }}
                  onMouseLeave={e => { if (!isOpen) e.currentTarget.style.background = 'transparent'; }}>
                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: stColor }} />
                  <span style={{ color: '#6e6e73' }}>{relativeTime(run.started_at)}</span>
                  {run.total_cost > 0 && <span style={{ color: '#34c759', fontWeight: 600 }}>{fmt$$(run.total_cost)}</span>}
                  <span style={{ color: '#aeaeb2' }}>{run.total_steps} steps</span>
                  {run.error && <span className="truncate flex-1" style={{ color: '#ff3b30' }}>{run.error}</span>}
                  <span className="ml-auto text-[10px]" style={{ color: '#007AFF' }}>{isOpen ? '▲ hide' : '▼ output'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Expanded output panel */}
      {expandedRunId && (
        <div style={{ borderTop: '1px solid rgba(0,0,0,0.06)', background: 'rgba(245,245,247,0.95)', flex: 1, overflowY: 'auto' }}>
          {loadingRun ? (
            <div className="px-6 py-4 text-xs text-muted">Loading output…</div>
          ) : !fullRun ? (
            <div className="px-6 py-4 text-xs text-red">Could not load run</div>
          ) : (
            <div className="px-5 py-3 space-y-3">
              {nodes.length === 0 ? (
                <p className="text-xs text-muted">No output recorded.</p>
              ) : nodes.map(([nodeId, res]) => (
                <NodeOutputCard key={nodeId} nodeId={nodeId} res={res} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NodeOutputCard({ nodeId, res }) {
  const [copied, setCopied] = useState(false);

  const statusColor = res.status === 'ok' ? '#34c759'
    : res.status === 'skipped' ? '#aeaeb2'
    : '#ff3b30';

  const outputText = res.output == null ? null
    : typeof res.output === 'string' ? res.output
    : JSON.stringify(res.output, null, 2);

  const handleCopy = () => {
    if (outputText) {
      navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div style={{ border: '1px solid rgba(0,0,0,0.08)', borderRadius: 12, overflow: 'hidden', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
      {/* Node header */}
      <div className="flex items-center gap-2 px-3 py-2"
        style={{ background: `${statusColor}0d`, borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: statusColor }} />
        <span className="text-xs font-semibold" style={{ color: '#1d1d1f' }}>{nodeId}</span>
        <span className="text-[10px] font-medium ml-1 px-1.5 py-0.5 rounded-full" style={{ background: `${statusColor}18`, color: statusColor }}>{res.status}</span>
        {res.duration_ms > 0 && <span className="text-[10px]" style={{ color: '#aeaeb2' }}>{res.duration_ms}ms</span>}
        {res.cost > 0 && <span className="text-[10px] font-semibold" style={{ color: '#34c759' }}>{fmt$$(res.cost)}</span>}
        {outputText && (
          <button type="button" onClick={handleCopy}
            className="ml-auto text-[10px] cursor-pointer transition-colors"
            style={{ border: 'none', background: 'transparent', padding: '0 4px', color: copied ? '#34c759' : '#007AFF', fontWeight: 600 }}>
            {copied ? '✓ copied' : 'copy'}
          </button>
        )}
      </div>

      {/* Error */}
      {res.error && (
        <div className="px-3 py-2 text-xs" style={{ color: '#ff3b30', background: 'rgba(255,59,48,0.04)' }}>
          {res.error}
        </div>
      )}

      {/* Output */}
      {outputText ? (
        <pre className="px-3 py-2 text-[11px] overflow-x-auto whitespace-pre-wrap break-words"
          style={{ maxHeight: 180, fontFamily: 'ui-monospace, monospace', lineHeight: 1.6, color: '#3a3a3c' }}>
          {outputText}
        </pre>
      ) : res.status === 'skipped' ? (
        <div className="px-3 py-2 text-[11px] italic" style={{ color: '#aeaeb2' }}>skipped — branch not taken</div>
      ) : (
        <div className="px-3 py-2 text-[11px] italic" style={{ color: '#aeaeb2' }}>no output</div>
      )}
    </div>
  );
}
