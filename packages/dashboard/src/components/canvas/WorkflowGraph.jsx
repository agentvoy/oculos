import { useMemo, useCallback } from 'react';
import { ReactFlow, Background, Controls, useNodesState, useEdgesState } from '@xyflow/react';
import dagre from 'dagre';
import '@xyflow/react/dist/style.css';

import TriggerNode from './nodes/TriggerNode';
import ToolNode from './nodes/ToolNode';
import AINode from './nodes/AINode';
import LogicNode from './nodes/LogicNode';

const nodeTypes = {
  trigger: TriggerNode,
  tool:    ToolNode,
  ai:      AINode,
  logic:   LogicNode,
};

function getNodeCategory(type) {
  if (type.startsWith('trigger/')) return 'trigger';
  if (type.startsWith('tool/'))    return 'tool';
  if (type.startsWith('ai/'))      return 'ai';
  if (type.startsWith('logic/'))   return 'logic';
  return 'tool';
}

function layoutNodes(workflowNodes, workflowEdges) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'LR', nodesep: 80, ranksep: 130 });

  workflowNodes.forEach(n => { g.setNode(n.id, { width: 170, height: 70 }); });
  workflowEdges.forEach(e => { g.setEdge(e.source, e.target); });
  dagre.layout(g);

  return workflowNodes.map((n, i) => {
    const pos = g.node(n.id);
    const x = pos && isFinite(pos.x) ? pos.x - 85 : 60 + i * 210;
    const y = pos && isFinite(pos.y) ? pos.y - 35 : 140;
    return {
      id: n.id,
      type: getNodeCategory(n.type),
      position: { x, y },
      data: {
        label: n.label || n.type.split('/')[1],
        type: n.type,
        config: n.config || {},
      },
    };
  });
}

export default function WorkflowGraph({
  nodes: wfNodes,
  edges: wfEdges,
  runResults,
  liveNodeStatus,
  onNodeClick,
  selectedNodeId,
  isRunning,
  onReady,
  onDelete,
  onAddAfter,
  onDirectAdd,
  onConnect,
  onEdgeDelete,
}) {
  const rfNodes = useMemo(() => {
    const laid = layoutNodes(wfNodes || [], wfEdges || []);
    return laid.map(n => {
      const live = liveNodeStatus?.[n.id];
      const runStatus = live || runResults?.[n.id]?.status;
      return {
        ...n,
        data: {
          ...n.data,
          isRunning: live === 'running',
          runStatus,
          runCost: runResults?.[n.id]?.cost,
          isSelected: n.id === selectedNodeId,
          onDelete,
          onAddAfter,
          onDirectAdd,
        },
      };
    });
  }, [wfNodes, wfEdges, runResults, liveNodeStatus, isRunning, selectedNodeId, onDelete, onAddAfter, onDirectAdd]);

  const rfEdges = useMemo(() =>
    (wfEdges || []).map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle || null,
      targetHandle: e.targetHandle || null,
      label: e.label || null,
      animated: isRunning,
      deletable: true,
      style: {
        stroke: e.label === 'true'  ? '#34c759'
               : e.label === 'false' ? '#ff3b30'
               : 'rgba(0,0,0,0.2)',
        strokeWidth: 1.5,
      },
      labelStyle: {
        fill: e.label === 'true' ? '#34c759' : e.label === 'false' ? '#ff3b30' : '#6e6e73',
        fontSize: 9,
        fontWeight: 700,
      },
      labelBgStyle: { fill: 'rgba(255,255,255,0.92)', rx: 4 },
      markerEnd: {
        type: 'arrowclosed',
        color: e.label === 'true' ? '#34c759' : e.label === 'false' ? '#ff3b30' : 'rgba(0,0,0,0.25)',
        width: 14,
        height: 14,
      },
    })),
    [wfEdges, isRunning]
  );

  const handleNodeClick  = useCallback((_, node) => { onNodeClick?.(node.id); }, [onNodeClick]);
  const handleInit       = useCallback((inst) => { onReady?.(inst); }, [onReady]);
  const handleConnect    = useCallback((conn) => {
    const label = conn.sourceHandle === 'true' ? 'true' : conn.sourceHandle === 'false' ? 'false' : undefined;
    onConnect?.({ ...conn, label });
  }, [onConnect]);
  const handleEdgesDelete = useCallback((edges) => { onEdgeDelete?.(edges.map(e => e.id)); }, [onEdgeDelete]);

  return (
    <div className="h-full w-full" style={{ minHeight: 300 }}>
      <style>{`
        .react-flow__node { cursor: pointer; }
        .react-flow__node:hover .node-inner { box-shadow: 0 6px 24px rgba(0,0,0,0.14) !important; }
        .react-flow__pane { cursor: default; }
        .react-flow__controls {
          background: rgba(255,255,255,0.88) !important;
          border: 1px solid rgba(0,0,0,0.08) !important;
          border-radius: 12px !important;
          backdrop-filter: blur(16px);
          box-shadow: 0 2px 12px rgba(0,0,0,0.08) !important;
        }
        .react-flow__controls-button {
          background: transparent !important;
          border: none !important;
          border-bottom: 1px solid rgba(0,0,0,0.06) !important;
          color: #6e6e73 !important;
        }
        .react-flow__controls-button:hover { color: #1d1d1f !important; background: rgba(0,0,0,0.04) !important; }
        .react-flow__controls-button:last-child { border-bottom: none !important; }
        .react-flow__edge-path { transition: stroke 0.2s; }
        .react-flow__edge.selected .react-flow__edge-path { stroke: #007AFF !important; stroke-width: 2.5 !important; }
        .react-flow__connection-line { stroke: rgba(0,122,255,0.5); stroke-width: 1.5; stroke-dasharray: 5 3; }
        .react-flow__handle { transition: transform 0.15s; }
        .react-flow__handle:hover { transform: scale(1.5); }
        @keyframes node-pulse {
          0%,100% { opacity:1; }
          50%      { opacity:0.7; }
        }
      `}</style>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        onInit={handleInit}
        onConnect={handleConnect}
        onEdgesDelete={handleEdgesDelete}
        nodesDraggable={false}
        nodesConnectable={true}
        deleteKeyCode="Delete"
        fitView
        fitViewOptions={{ padding: 0.35 }}
        proOptions={{ hideAttribution: true }}
        style={{ background: 'transparent' }}
      >
        <Background color="rgba(0,0,0,0.06)" gap={24} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
