import { useState } from 'react';
import { NodeToolbar, Position } from '@xyflow/react';
import { Trash2, Plus, X } from 'lucide-react';

const BTN = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  gap: 4, padding: '4px 8px', borderRadius: 6, cursor: 'pointer',
  fontSize: 10, fontWeight: 600, border: '1px solid transparent',
  transition: 'all 0.15s',
};

const QUICK_NODES = [
  { category: 'AI',    color: '#818cf8', bg: 'rgba(129,140,248,0.12)', nodes: [
    { type: 'ai/transform', label: 'Transform', emoji: '🤖' },
    { type: 'ai/generate',  label: 'Generate',  emoji: '✨' },
    { type: 'ai/decide',    label: 'Decide',    emoji: '🧠' },
    { type: 'ai/guard',     label: 'Guard',     emoji: '🛡' },
  ]},
  { category: 'Tools', color: '#34d399', bg: 'rgba(52,211,153,0.1)', nodes: [
    { type: 'tool/http',     label: 'HTTP',     emoji: '🌐' },
    { type: 'tool/email',    label: 'Email',    emoji: '📧' },
    { type: 'tool/mcp',      label: 'MCP Tool', emoji: '🔧' },
    { type: 'tool/database', label: 'Database', emoji: '🗃' },
  ]},
  { category: 'Logic', color: '#fbbf24', bg: 'rgba(251,191,36,0.1)', nodes: [
    { type: 'logic/branch', label: 'Branch', emoji: '🔀' },
    { type: 'logic/loop',   label: 'Loop',   emoji: '🔄' },
    { type: 'logic/output', label: 'Output', emoji: '📤' },
  ]},
];

export default function NodeActions({ id, data, isHovered }) {
  const [showPicker, setShowPicker] = useState(false);
  const show = isHovered || data.isSelected || showPicker;

  function handlePick(e, nodeDef) {
    e.stopPropagation();
    setShowPicker(false);
    data.onDirectAdd?.(id, nodeDef);
  }

  return (
    <NodeToolbar position={Position.Top} offset={8} align="center" isVisible={show}>
      {!showPicker ? (
        /* ── Default action bar ── */
        <div style={{
          display: 'flex', gap: 4,
          background: 'rgba(5,5,16,0.97)',
          border: '1px solid rgba(129,140,248,0.22)',
          borderRadius: 10, padding: '4px 5px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          <button
            type="button"
            title="Add a step after this node"
            style={{ ...BTN, background: 'rgba(129,140,248,0.1)', color: '#818cf8', borderColor: 'rgba(129,140,248,0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(129,140,248,0.22)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(129,140,248,0.1)'; }}
            onClick={e => { e.stopPropagation(); setShowPicker(true); }}>
            <Plus size={10} />
            Add step
          </button>

          <div style={{ width: 1, background: 'rgba(129,140,248,0.12)', margin: '2px 0' }} />

          <button
            type="button"
            title="Delete node (edges will reconnect)"
            style={{ ...BTN, background: 'rgba(248,113,113,0.08)', color: '#f87171', borderColor: 'rgba(248,113,113,0.18)', padding: '4px 7px' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(248,113,113,0.2)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(248,113,113,0.08)'; }}
            onClick={e => { e.stopPropagation(); data.onDelete?.(id); }}>
            <Trash2 size={11} />
          </button>
        </div>
      ) : (
        /* ── Inline node picker ── */
        <div style={{
          background: 'rgba(5,5,16,0.98)',
          border: '1px solid rgba(129,140,248,0.25)',
          borderRadius: 12, padding: '8px',
          boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
          minWidth: 240,
        }}
          onClick={e => e.stopPropagation()}>

          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#3a3a58' }}>
              Add step after
            </span>
            <button
              type="button"
              onClick={e => { e.stopPropagation(); setShowPicker(false); }}
              style={{ ...BTN, color: '#3a3a58', padding: '2px', background: 'transparent', border: 'none' }}
              onMouseEnter={e => e.currentTarget.style.color = '#eaeaf8'}
              onMouseLeave={e => e.currentTarget.style.color = '#3a3a58'}>
              <X size={10} />
            </button>
          </div>

          {/* Node groups */}
          {QUICK_NODES.map(({ category, color, bg, nodes }) => (
            <div key={category} style={{ marginBottom: 6 }}>
              <p style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color, marginBottom: 3 }}>
                {category}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                {nodes.map(n => (
                  <button
                    key={n.type}
                    type="button"
                    onClick={e => handlePick(e, n)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4,
                      padding: '4px 7px', borderRadius: 6, cursor: 'pointer',
                      background: bg, border: `1px solid transparent`,
                      fontSize: 10, color: '#c4c4e8', fontWeight: 500,
                      transition: 'all 0.12s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = color; e.currentTarget.style.color = '#eaeaf8'; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = 'transparent'; e.currentTarget.style.color = '#c4c4e8'; }}>
                    <span style={{ fontSize: 12 }}>{n.emoji}</span>
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </NodeToolbar>
  );
}
