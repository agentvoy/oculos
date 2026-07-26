import { useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { GitBranch, Repeat, Send } from 'lucide-react';
import NodeActions from './NodeActions';

const LOGIC_ICONS = {
  'logic/branch': GitBranch,
  'logic/loop':   Repeat,
  'logic/output': Send,
};

const C = '#ff9500'; // Apple orange

export default function LogicNode({ id, data }) {
  const [hovered, setHovered] = useState(false);
  const Icon = LOGIC_ICONS[data.type] || GitBranch;
  const isBranch  = data.type === 'logic/branch';
  const isOutput  = data.type === 'logic/output';
  const isError   = data.runStatus === 'error';
  const isOk      = data.runStatus === 'ok';
  const isRunning = data.isRunning;

  const borderColor = isError ? '#ff3b30' : isOk ? '#34c759' : data.isSelected ? C : hovered ? C : 'rgba(0,0,0,0.1)';
  const shadow = data.isSelected
    ? `0 0 0 3px rgba(255,149,0,0.18), 0 4px 20px rgba(255,149,0,0.12)`
    : isRunning ? `0 0 0 2px rgba(255,149,0,0.35), 0 4px 20px rgba(255,149,0,0.2)`
    : hovered ? `0 4px 20px rgba(0,0,0,0.12)` : `0 1px 6px rgba(0,0,0,0.07)`;

  return (
    <>
      <NodeActions id={id} data={data} isHovered={hovered} />
      <div className="node-inner"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          padding: '10px 14px',
          borderRadius: 14,
          minWidth: isBranch ? 155 : 135,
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

        {isBranch ? (
          <>
            <p style={{ fontSize: 10, color: '#aeaeb2', marginTop: 3, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {data.config?.condition || 'Set condition'}
            </p>
            <div style={{ marginTop: 5, display: 'flex', gap: 5 }}>
              <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 5, background: 'rgba(52,199,89,0.12)', color: '#34c759', fontWeight: 700 }}>true →</span>
              <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 5, background: 'rgba(255,59,48,0.1)', color: '#ff3b30', fontWeight: 700 }}>false →</span>
            </div>
          </>
        ) : (
          <p style={{ fontSize: 10, color: '#aeaeb2', marginTop: 3, fontWeight: 500 }}>
            {isOutput ? 'Workflow output' : 'Click to configure'}
          </p>
        )}

        <Handle type="target" position={Position.Left}
          style={{ background: C, width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(255,149,0,0.4)' }} />

        {isBranch ? (
          <>
            <Handle type="source" position={Position.Right} id="true"
              style={{ top: '30%', background: '#34c759', width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(52,199,89,0.4)' }} />
            <Handle type="source" position={Position.Right} id="false"
              style={{ top: '70%', background: '#ff3b30', width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(255,59,48,0.4)' }} />
          </>
        ) : !isOutput ? (
          <Handle type="source" position={Position.Right}
            style={{ background: C, width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(255,149,0,0.4)' }} />
        ) : null}
      </div>
    </>
  );
}
