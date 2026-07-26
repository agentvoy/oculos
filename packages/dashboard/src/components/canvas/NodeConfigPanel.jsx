import { useState, useEffect } from 'react';
import { X, Save } from 'lucide-react';

const NODE_META = {
  'trigger/schedule': { emoji: '⏰', label: 'Schedule Trigger', color: '#007AFF' },
  'trigger/webhook':  { emoji: '🔗', label: 'Webhook Trigger',  color: '#007AFF' },
  'trigger/manual':   { emoji: '🔘', label: 'Manual Trigger',   color: '#007AFF' },
  'ai/transform':     { emoji: '🤖', label: 'AI Transform',     color: '#5856d6' },
  'ai/decide':        { emoji: '🧠', label: 'AI Decide',        color: '#5856d6' },
  'ai/generate':      { emoji: '✨', label: 'AI Generate',      color: '#5856d6' },
  'ai/guard':         { emoji: '🛡', label: 'AI Guard',         color: '#5856d6' },
  'tool/http':        { emoji: '🌐', label: 'HTTP Request',     color: '#34c759' },
  'tool/file':        { emoji: '📁', label: 'File',             color: '#34c759' },
  'tool/database':    { emoji: '🗃', label: 'Database',         color: '#34c759' },
  'tool/email':       { emoji: '📧', label: 'Send Email',       color: '#34c759' },
  'tool/mcp':         { emoji: '🔧', label: 'MCP Tool',         color: '#34c759' },
  'logic/branch':     { emoji: '🔀', label: 'Branch',           color: '#ff9500' },
  'logic/loop':       { emoji: '🔄', label: 'Loop',             color: '#ff9500' },
  'logic/output':     { emoji: '📤', label: 'Output',           color: '#ff9500' },
};

export default function NodeConfigPanel({ node, onSave, onClose }) {
  const [config, setConfig] = useState(node?.config || {});
  const [label, setLabel] = useState(node?.label || '');

  useEffect(() => {
    setConfig(node?.config || {});
    setLabel(node?.label || '');
  }, [node?.id]);

  if (!node) return null;

  const type = node.type || '';
  const meta = NODE_META[type] || { emoji: '⚙', label: type, color: '#007AFF' };
  const isAI      = type.startsWith('ai/');
  const isTrigger = type.startsWith('trigger/');
  const isTool    = type.startsWith('tool/');
  const isLogic   = type.startsWith('logic/');

  return (
    <div className="w-[360px] shrink-0 overflow-y-auto slide-in-right"
      style={{
        borderLeft: '1px solid rgba(0,0,0,0.08)',
        background: 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(24px)',
        boxShadow: '-4px 0 24px rgba(0,0,0,0.06)',
      }}>

      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4"
        style={{ borderBottom: `1px solid ${meta.color}20` }}>
        <div className="flex h-9 w-9 items-center justify-center rounded-2xl shrink-0 text-lg"
          style={{ background: `${meta.color}12`, border: `1px solid ${meta.color}20` }}>
          {meta.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate" style={{ color: '#1d1d1f', letterSpacing: '-0.01em' }}>{label || meta.label}</p>
          <p className="text-[10px] mt-0.5 font-medium" style={{ color: meta.color }}>{meta.label}</p>
        </div>
        <button onClick={onClose}
          className="p-1.5 rounded-full cursor-pointer transition-colors"
          style={{ background: 'rgba(0,0,0,0.06)', color: '#6e6e73' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.1)'; e.currentTarget.style.color = '#1d1d1f'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.06)'; e.currentTarget.style.color = '#6e6e73'; }}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        {/* Label */}
        <div>
          <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Label</label>
          <input value={label} onChange={e => setLabel(e.target.value)} className="input-base" />
        </div>

        {/* Trigger: schedule */}
        {isTrigger && type === 'trigger/schedule' && (
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Cron Expression</label>
            <input value={config.cron || ''} onChange={e => setConfig(c => ({ ...c, cron: e.target.value }))}
              placeholder="0 9 * * 1-5" className="input-base font-mono" />
            <p className="text-[10px] mt-1.5" style={{ color: '#aeaeb2' }}>e.g. "0 9 * * 1-5" = weekdays at 9am</p>
          </div>
        )}

        {/* AI nodes */}
        {isAI && (
          <>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Model</label>
              <select value={config.model || 'gpt-4o-mini'} onChange={e => setConfig(c => ({ ...c, model: e.target.value }))}
                className="input-base cursor-pointer">
                <option value="gpt-4o-mini">gpt-4o-mini (fast, cheap)</option>
                <option value="gpt-4o">gpt-4o</option>
                <option value="claude-sonnet-4-6">claude-sonnet-4-6</option>
                <option value="claude-haiku-4-5">claude-haiku-4-5</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>System Prompt</label>
              <textarea value={config.prompt || ''} onChange={e => setConfig(c => ({ ...c, prompt: e.target.value }))}
                rows={5} placeholder="Describe what this AI step should do..."
                className="input-base font-mono resize-y" style={{ lineHeight: '1.5' }} />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Cost Cap (USD per run)</label>
              <input type="number" step="0.01" min="0" value={config.cost_cap || ''} onChange={e => setConfig(c => ({ ...c, cost_cap: e.target.value }))}
                placeholder="No limit" className="input-base" />
            </div>
          </>
        )}

        {/* Tool: HTTP */}
        {isTool && type === 'tool/http' && (
          <>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>URL</label>
              <input value={config.url || ''} onChange={e => setConfig(c => ({ ...c, url: e.target.value }))}
                placeholder="https://api.example.com/data" className="input-base" />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Method</label>
              <select value={config.method || 'GET'} onChange={e => setConfig(c => ({ ...c, method: e.target.value }))}
                className="input-base cursor-pointer">
                <option>GET</option>
                <option>POST</option>
                <option>PUT</option>
                <option>DELETE</option>
              </select>
            </div>
          </>
        )}

        {/* Tool: MCP */}
        {isTool && type === 'tool/mcp' && (
          <>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>MCP Server</label>
              <input value={config.mcp_server || ''} onChange={e => setConfig(c => ({ ...c, mcp_server: e.target.value }))}
                placeholder="@anthropic/gmail-mcp" className="input-base" />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Tool Name</label>
              <input value={config.tool_name || ''} onChange={e => setConfig(c => ({ ...c, tool_name: e.target.value }))}
                placeholder="gmail_read_inbox" className="input-base" />
            </div>
          </>
        )}

        {/* Logic: branch */}
        {isLogic && type === 'logic/branch' && (
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wide mb-1.5 block" style={{ color: '#aeaeb2' }}>Condition</label>
            <input value={config.condition || ''} onChange={e => setConfig(c => ({ ...c, condition: e.target.value }))}
              placeholder='result.sentiment == "negative"' className="input-base font-mono" />
            <p className="text-[10px] mt-1.5" style={{ color: '#aeaeb2' }}>Python expression. Use <code>data</code> to access input fields.</p>
          </div>
        )}

        {/* Save */}
        <div className="pt-2">
          <button onClick={() => onSave(node.id, { label, config })} className="btn-primary w-full justify-center">
            <Save className="h-3.5 w-3.5" />
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
