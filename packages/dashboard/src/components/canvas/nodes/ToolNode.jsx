import { useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Globe, FileText, Database, Mail, Wrench } from 'lucide-react';
import NodeActions from './NodeActions';

const TOOL_ICONS = {
  'tool/http':     Globe,
  'tool/file':     FileText,
  'tool/database': Database,
  'tool/email':    Mail,
  'tool/mcp':      Wrench,
};

const C = '#34c759'; // Apple green

export default function ToolNode({ id, data }) {
  const [hovered, setHovered] = useState(false);
  const Icon = TOOL_ICONS[data.type] || Wrench;
  const isError   = data.runStatus === 'error';
  const isOk      = data.runStatus === 'ok';
  const isRunning = data.isRunning;

  const borderColor = isError ? '#ff3b30' : isOk ? C : data.isSelected ? C : hovered ? C : 'rgba(0,0,0,0.1)';
  const shadow = data.isSelected
    ? `0 0 0 3px rgba(52,199,89,0.18), 0 4px 20px rgba(52,199,89,0.12)`
    : isRunning ? `0 0 0 2px rgba(52,199,89,0.35), 0 4px 20px rgba(52,199,89,0.2)`
    : hovered ? `0 4px 20px rgba(0,0,0,0.12)` : `0 1px 6px rgba(0,0,0,0.07)`;

  const sub = data.config?.tool_name || (data.config?.url
    ? `${data.config.method || 'GET'} ${data.config.url.replace(/^https?:\/\//, '').slice(0, 28)}`
    : 'Click to configure');

  return (
    <>
      <NodeActions id={id} data={data} isHovered={hovered} />
      <div className="node-inner"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          padding: '10px 14px',
          borderRadius: 14,
          minWidth: 155,
          background: 'rgba(255,255,255,0.92)',
          border: `1.5px solid ${borderColor}`,
          borderLeft: `3px solid ${isError ? '#ff3b30' : C}`,
          boxShadow: shadow,
          backdropFilter: 'blur(20px)',
          transition: 'all 0.15s ease',
          animation: isRunning ? 'node-pulse 1s infinite' : 'none',
        }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Icon style={{ width: 13, height: 13, color: C, flexShrink: 0 }} />
          <span style={{ fontSize: 12, fontWeight: 600, color: '#1d1d1f', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>
            {data.label}
          </span>
        </div>
        <p style={{ fontSize: 10, color: '#aeaeb2', marginTop: 3, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {sub}
        </p>
        <Handle type="target" position={Position.Left}
          style={{ background: C, width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(52,199,89,0.4)' }} />
        <Handle type="source" position={Position.Right}
          style={{ background: C, width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(52,199,89,0.4)' }} />
      </div>
    </>
  );
}
