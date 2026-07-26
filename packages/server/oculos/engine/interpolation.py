"""
Variable interpolation engine for workflow node configs.

Supported syntax:
  {{node_id.output}}              → full output of node
  {{node_id.output.field}}        → dict field access
  {{node_id.output[0]}}           → list index
  {{node_id.output.items[0].name}} → nested access
  {{secret:key_name}}             → resolved from secrets vault (sync lookup via callback)
"""

from __future__ import annotations

import re
from typing import Any, Callable


_PATTERN = re.compile(r"\{\{([^}]+)\}\}")


def _resolve_path(obj: Any, path_parts: list[str]) -> Any:
    """Walk obj following path_parts. Supports dict keys and list indices."""
    current = obj
    for part in path_parts:
        if current is None:
            return None
        # List index: "items[0]" or "[0]"
        idx_match = re.match(r"^(.*?)\[(\d+)\]$", part)
        if idx_match:
            key, idx = idx_match.group(1), int(idx_match.group(2))
            if key:
                current = current[key] if isinstance(current, dict) else None
            current = current[idx] if isinstance(current, list) else None
        elif isinstance(current, dict):
            current = current.get(part)
        else:
            try:
                current = getattr(current, part)
            except AttributeError:
                return None
    return current


def interpolate(
    template: str,
    outputs: dict[str, Any],
    secret_resolver: Callable[[str], str | None] | None = None,
) -> str:
    """Replace all {{...}} tokens in template with resolved values."""
    if not template or "{{" not in template:
        return template

    def replace(match: re.Match) -> str:
        expr = match.group(1).strip()

        # Secret reference: {{secret:key_name}}
        if expr.startswith("secret:"):
            key_name = expr[7:].strip()
            if secret_resolver:
                val = secret_resolver(key_name)
                return str(val) if val is not None else match.group(0)
            return match.group(0)

        # Node output reference: {{node_id.output.path.here}}
        parts = expr.split(".", 1)
        node_id = parts[0]
        if node_id not in outputs:
            return match.group(0)  # leave unreplaced

        node_output = outputs[node_id]

        if len(parts) == 1:
            # Just {{node_id}} → full output as string
            return _to_str(node_output)

        # Navigate path: e.g. "output.emails[0].subject"
        rest = parts[1]
        # Remove leading "output." if present — both {{n1.output}} and {{n1.emails}} work
        if rest.startswith("output."):
            rest = rest[7:]
        elif rest == "output":
            return _to_str(node_output)

        path_parts = re.split(r"\.(?![^\[]*\])", rest)  # split on dots not inside []
        resolved = _resolve_path(node_output, path_parts)
        return _to_str(resolved) if resolved is not None else match.group(0)

    return _PATTERN.sub(replace, template)


def _to_str(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, str):
        return val
    if isinstance(val, (int, float, bool)):
        return str(val)
    import json
    return json.dumps(val, ensure_ascii=False)
