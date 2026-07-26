import { useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Clock, Webhook, MousePointer } from 'lucide-react';
import NodeActions from './NodeActions';

const TRIGGER_ICONS = {
  'trigger/schedule': Clock,
  'trigger/webhook':  Webhook,
  'trigger/manual':   MousePointer,
};

function humanCron(expr) {
  if (!expr) return null;
  const p = expr.trim().split(/\s+/);
  if (p.length < 5) return expr;
  const [min, hour, , , dow] = p;
  const h = parseInt(hour), m = parseInt(min);
  if (isNaN(h) || isNaN(m)) return expr;
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  const day = dow === '*' ? 'every day' : dow === '1-5' ? 'Mon–Fri' : dow === '0,6' ? 'weekends' : `day ${dow}`;
  return `${time} · ${day}`;
}

const C = '#007AFF';

export default function TriggerNode({ id, data }) {
  const [hovered, setHovered] = useState(false);
  const Icon = TRIGGER_ICONS[data.type] || Clock;
  const isError  = data.runStatus === 'error';
  const isOk     = data.runStatus === 'ok';
  const isRunning = data.isRunning;
  const schedule = data.type === 'trigger/schedule' ? humanCron(data.config?.cron) : null;

  const borderColor = isError ? '#ff3b30' : isOk ? '#34c759' : data.isSelected ? C : hovered ? C : 'rgba(0,0,0,0.1)';
  const shadow = data.isSelected
    ? `0 0 0 3px rgba(0,122,255,0.18), 0 4px 20px rgba(0,122,255,0.12)`
    : isRunning ? `0 0 0 2px rgba(0,122,255,0.35), 0 4px 20px rgba(0,122,255,0.2)`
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
        <p style={{ fontSize: 10, color: '#aeaeb2', marginTop: 3, fontWeight: 500 }}>
          {schedule || (data.type === 'trigger/webhook' ? 'Awaiting webhook' : 'Click to configure')}
        </p>
        <Handle type="source" position={Position.Right}
          style={{ background: C, width: 8, height: 8, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(0,122,255,0.4)' }} />
      </div>
    </>
  );
}
