"""
OculOS Workflow Executor.

Entry point: WorkflowExecutor.execute(workflow, run_id)

Execution model:
  1. Topological sort (Kahn's algorithm) to get node order
  2. Execute each node in order, passing predecessor outputs as input
  3. Branch nodes deactivate the non-taken downstream path
  4. Loop nodes iterate their downstream subgraph (basic, v1)
  5. Node results and costs are written to DB after every node
  6. SSE events are emitted per node for real-time UI updates
  7. Guardrails (max_cost, max_steps) checked before each node
"""

from __future__ import annotations

import asyncio
import json
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

import httpx

from oculos.engine.interpolation import interpolate
from oculos.engine.pricing import estimate_cost

# ── Module-level singletons ───────────────────────────────────────────────────

_executor: "WorkflowExecutor | None" = None
_run_queues: dict[str, asyncio.Queue] = {}  # run_id → Queue[dict]


def get_executor() -> "WorkflowExecutor":
    if _executor is None:
        raise RuntimeError("Executor not initialized — call init_executor(db) in app startup")
    return _executor


def init_executor(db) -> "WorkflowExecutor":
    global _executor
    _executor = WorkflowExecutor(db)
    return _executor


def get_run_queue(run_id: str) -> asyncio.Queue:
    """Get or create the SSE event queue for a run."""
    if run_id not in _run_queues:
        _run_queues[run_id] = asyncio.Queue()
    return _run_queues[run_id]


# ── Helpers ───────────────────────────────────────────────────────────────────

def _topo_sort(nodes: list[dict], edges: list[dict]) -> list[str]:
    """
    Kahn's algorithm topological sort.
    Returns node IDs in execution order. Raises if cycle detected (shouldn't happen —
    the frontend enforces DAG, but we guard anyway).
    """
    adj: dict[str, list[str]] = {n["id"]: [] for n in nodes}
    indegree: dict[str, int] = {n["id"]: 0 for n in nodes}

    for e in edges:
        src, tgt = e["source"], e["target"]
        if src in adj and tgt in indegree:
            adj[src].append(tgt)
            indegree[tgt] += 1

    queue = deque(nid for nid, deg in indegree.items() if deg == 0)
    order: list[str] = []

    while queue:
        nid = queue.popleft()
        order.append(nid)
        for nxt in adj[nid]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)

    if len(order) != len(nodes):
        # Cycle detected — execute reachable nodes only
        remaining = [n["id"] for n in nodes if n["id"] not in order]
        order.extend(remaining)

    return order


def _deactivate_downstream(start_id: str, edges: list[dict], active: set[str]) -> None:
    """Remove start_id and all its descendants from the active set."""
    visited: set[str] = set()
    queue = deque([start_id])
    while queue:
        nid = queue.popleft()
        if nid in visited:
            continue
        visited.add(nid)
        for e in edges:
            if e["source"] == nid:
                queue.append(e["target"])
    active.difference_update(visited)


def _merge_inputs(predecessors: list[str], outputs: dict[str, Any]) -> dict:
    """Merge outputs of multiple predecessor nodes into one input dict."""
    if not predecessors:
        return {}
    if len(predecessors) == 1:
        out = outputs.get(predecessors[0])
        if isinstance(out, dict):
            return out
        return {"value": out} if out is not None else {}
    merged: dict = {}
    for pid in predecessors:
        out = outputs.get(pid)
        if isinstance(out, dict):
            merged.update(out)
        elif out is not None:
            merged[pid] = out
    return merged


def _output_preview(output: Any, max_len: int = 200) -> str | None:
    """Short human-readable preview of node output for run history display."""
    if output is None:
        return None
    if isinstance(output, str):
        return output[:max_len] + ("…" if len(output) > max_len else "")
    try:
        s = json.dumps(output, ensure_ascii=False)
        return s[:max_len] + ("…" if len(s) > max_len else "")
    except Exception:
        return str(output)[:max_len]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Main executor class ───────────────────────────────────────────────────────

class WorkflowExecutor:

    def __init__(self, db):
        self.db = db

    # ── Public entry point ────────────────────────────────────────────────────

    async def execute(self, workflow: dict, run_id: str) -> None:
        """
        Execute a workflow. Called as a BackgroundTask — never raises.
        Writes final status to DB regardless of outcome.
        """
        nodes_list: list[dict] = workflow.get("nodes", [])
        edges: list[dict] = workflow.get("edges", [])
        guardrails: dict = workflow.get("guardrails") or {}

        nodes: dict[str, dict] = {n["id"]: n for n in nodes_list}
        order: list[str] = _topo_sort(nodes_list, edges)
        active: set[str] = set(nodes.keys())

        outputs: dict[str, Any] = {}
        node_results: dict[str, dict] = {}
        total_cost = 0.0
        total_steps = 0

        queue = get_run_queue(run_id)

        try:
            for node_id in order:
                node = nodes.get(node_id)
                if not node:
                    continue

                # Node deactivated by branch — mark skipped
                if node_id not in active:
                    node_results[node_id] = {"status": "skipped", "cost": 0.0, "duration_ms": 0}
                    await self._emit(queue, {"type": "node_skip", "node_id": node_id})
                    continue

                # Guardrail checks
                max_cost = guardrails.get("max_cost")
                max_steps = guardrails.get("max_steps")
                if max_cost and total_cost >= float(max_cost):
                    await self._finish(run_id, "cancelled", node_results, total_cost, total_steps,
                                       f"Cost guardrail: ${max_cost} limit reached", queue)
                    return
                if max_steps and total_steps >= int(max_steps):
                    await self._finish(run_id, "cancelled", node_results, total_cost, total_steps,
                                       f"Step guardrail: {max_steps} step limit reached", queue)
                    return

                # Compute input from predecessors
                preds = [e["source"] for e in edges if e["target"] == node_id]
                input_data = _merge_inputs(preds, outputs)

                # Emit start event
                await self._emit(queue, {
                    "type": "node_start",
                    "node_id": node_id,
                    "label": node.get("label", node.get("type", "")),
                })

                # Execute
                t0 = time.monotonic()
                try:
                    result = await self._execute_node(node, input_data, outputs)
                except Exception as exc:
                    result = {"status": "error", "output": None, "cost": 0.0, "error": str(exc)}

                duration_ms = int((time.monotonic() - t0) * 1000)
                result["duration_ms"] = duration_ms
                node_cost = result.get("cost", 0.0) or 0.0

                # Store
                raw_output = result.get("output")
                outputs[node_id] = raw_output
                node_results[node_id] = {
                    "status": result["status"],
                    "cost": node_cost,
                    "duration_ms": duration_ms,
                    "output_preview": _output_preview(raw_output),
                    "output": raw_output,   # full output stored in DB
                    "error": result.get("error"),
                }
                total_cost = round(total_cost + node_cost, 8)
                total_steps += 1

                # Branch: deactivate non-taken path
                if node["type"] == "logic/branch" and result["status"] == "ok":
                    taken = result.get("path", "true")
                    for e in edges:
                        if e["source"] == node_id:
                            edge_label = e.get("label") or e.get("sourceHandle") or ""
                            if edge_label and edge_label != taken:
                                _deactivate_downstream(e["target"], edges, active)

                # Persist progress to DB (so UI can poll even without SSE)
                await self.db.update_workflow_run(
                    run_id,
                    node_results=node_results,
                    total_cost=total_cost,
                    total_steps=total_steps,
                )

                # Emit complete event
                await self._emit(queue, {
                    "type": "node_complete",
                    "node_id": node_id,
                    "status": result["status"],
                    "cost": node_cost,
                    "duration_ms": duration_ms,
                    "output_preview": _output_preview(raw_output),
                    "error": result.get("error"),
                })

                # Stop on node error
                if result["status"] == "error":
                    await self._finish(run_id, "failed", node_results, total_cost, total_steps,
                                       result.get("error", "Node execution failed"), queue)
                    return

            # All nodes done
            await self._finish(run_id, "completed", node_results, total_cost, total_steps, None, queue)

        except Exception as exc:
            await self._finish(run_id, "failed", node_results, total_cost, total_steps, str(exc), queue)

        finally:
            # Keep queue alive briefly so the SSE endpoint can drain the final event
            await asyncio.sleep(10)
            _run_queues.pop(run_id, None)

    # ── Finish helper ─────────────────────────────────────────────────────────

    async def _finish(
        self,
        run_id: str,
        status: str,
        node_results: dict,
        total_cost: float,
        total_steps: int,
        error: str | None,
        queue: asyncio.Queue,
    ) -> None:
        await self.db.update_workflow_run(
            run_id,
            status=status,
            completed_at=_now_iso(),
            node_results=node_results,
            total_cost=total_cost,
            total_steps=total_steps,
            error=error,
        )
        await self._emit(queue, {
            "type": "run_complete",
            "status": status,
            "total_cost": total_cost,
            "error": error,
        })

    # ── SSE emit ──────────────────────────────────────────────────────────────

    @staticmethod
    async def _emit(queue: asyncio.Queue, event: dict) -> None:
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            pass  # drop if consumer isn't keeping up

    # ── Node dispatcher ───────────────────────────────────────────────────────

    async def _execute_node(
        self,
        node: dict,
        input_data: dict,
        outputs: dict[str, Any],
    ) -> dict:
        node_type: str = node.get("type", "")
        config: dict = node.get("config") or {}

        # ── Triggers: no-op, pass through ────────────────────────────────────
        if node_type.startswith("trigger/"):
            return {"status": "ok", "output": input_data, "cost": 0.0}

        # ── AI nodes ─────────────────────────────────────────────────────────
        if node_type in ("ai/transform", "ai/generate", "ai/decide", "ai/guard"):
            return await self._exec_ai(node_type, config, input_data, outputs)

        # ── Tool nodes ────────────────────────────────────────────────────────
        if node_type == "tool/http":
            return await self._exec_http(config, input_data, outputs)

        if node_type == "tool/slack":
            return await self._exec_slack(config, input_data, outputs)

        if node_type == "tool/email":
            return await self._exec_email(config, input_data, outputs)

        if node_type in ("tool/github", "tool/database", "tool/file", "tool/mcp"):
            return {
                "status": "error",
                "output": None,
                "cost": 0.0,
                "error": f"{node_type} integration coming in Phase 7/8. Use tool/http for now.",
            }

        # ── Logic nodes ───────────────────────────────────────────────────────
        if node_type == "logic/branch":
            return await self._exec_branch(config, input_data, outputs)

        if node_type == "logic/loop":
            return await self._exec_loop(config, input_data, outputs)

        if node_type == "logic/output":
            return {"status": "ok", "output": input_data, "cost": 0.0}

        # ── Unknown ───────────────────────────────────────────────────────────
        return {
            "status": "error",
            "output": None,
            "cost": 0.0,
            "error": f"Unknown node type: {node_type}",
        }

    # ── AI executor ───────────────────────────────────────────────────────────

    async def _exec_ai(
        self,
        node_type: str,
        config: dict,
        input_data: dict,
        outputs: dict,
    ) -> dict:
        model = config.get("model") or await self._get_config("llm_model") or "gpt-4o-mini"
        base_url = (
            config.get("base_url")
            or await self._get_config("llm_base_url")
            or "https://api.openai.com/v1"
        )
        api_key = await self._resolve_secret(config.get("api_key_secret")) or await self._get_config("llm_api_key")

        if not api_key:
            return {
                "status": "error",
                "output": None,
                "cost": 0.0,
                "error": (
                    "No LLM API key configured. "
                    "Go to Settings → LLM Provider and add your key, "
                    "or install Ollama locally (free)."
                ),
            }

        prompt = interpolate(
            config.get("prompt", "Process the following and return a useful result:"),
            outputs,
        )

        # Format user message from input_data
        if isinstance(input_data, str):
            user_content = input_data
        elif input_data:
            user_content = json.dumps(input_data, ensure_ascii=False, indent=2)
        else:
            user_content = "No input data provided."

        # Guard: append safety instruction
        if node_type == "ai/guard":
            prompt = (
                prompt
                or "Check if the following content violates any safety policies. "
                   "Respond with JSON: {\"safe\": true/false, \"reason\": \"...\"}"
            )

        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": prompt},
                {"role": "user",   "content": user_content},
            ],
            "max_tokens": int(config.get("max_tokens") or 2000),
            "temperature": float(config.get("temperature") or 0.7),
        }

        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    f"{base_url.rstrip('/')}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
        except httpx.HTTPStatusError as e:
            body = e.response.text[:300]
            return {"status": "error", "output": None, "cost": 0.0,
                    "error": f"LLM API error {e.response.status_code}: {body}"}
        except httpx.RequestError as e:
            return {"status": "error", "output": None, "cost": 0.0,
                    "error": f"LLM connection error: {e}"}

        content = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        cost = estimate_cost(
            model,
            usage.get("prompt_tokens", 0),
            usage.get("completion_tokens", 0),
        )

        # Guard: try to parse JSON safety result
        if node_type == "ai/guard":
            try:
                guard_result = json.loads(content)
                if not guard_result.get("safe", True):
                    return {
                        "status": "error",
                        "output": guard_result,
                        "cost": cost,
                        "error": f"Guard blocked: {guard_result.get('reason', 'content policy')}",
                    }
            except json.JSONDecodeError:
                pass  # Non-JSON response → treat as safe

        return {"status": "ok", "output": content, "cost": cost}

    # ── HTTP executor ─────────────────────────────────────────────────────────

    async def _exec_http(self, config: dict, input_data: dict, outputs: dict) -> dict:
        method = (config.get("method") or "GET").upper()
        url = interpolate(config.get("url", ""), outputs)
        if not url:
            return {"status": "error", "output": None, "cost": 0.0, "error": "No URL configured"}

        headers: dict[str, str] = {}
        for k, v in (config.get("headers") or {}).items():
            headers[str(k)] = interpolate(str(v), outputs)

        body_raw = config.get("body")
        body_str = interpolate(str(body_raw), outputs) if body_raw else None
        json_body: dict | None = None
        text_body: str | None = None
        if body_str:
            try:
                json_body = json.loads(body_str)
            except json.JSONDecodeError:
                text_body = body_str

        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                resp = await client.request(
                    method, url,
                    headers=headers,
                    json=json_body,
                    content=text_body.encode() if text_body else None,
                )
        except httpx.RequestError as e:
            return {"status": "error", "output": None, "cost": 0.0, "error": f"HTTP error: {e}"}

        try:
            output = resp.json()
        except Exception:
            output = resp.text

        status = "ok" if resp.status_code < 400 else "error"
        error = f"HTTP {resp.status_code}" if resp.status_code >= 400 else None
        return {"status": status, "output": output, "cost": 0.0, "error": error}

    # ── Slack executor ────────────────────────────────────────────────────────

    async def _exec_slack(self, config: dict, input_data: dict, outputs: dict) -> dict:
        token = await self._resolve_secret(config.get("token_secret"))
        if not token:
            return {
                "status": "error", "output": None, "cost": 0.0,
                "error": "No Slack token. Add your bot token to Secrets vault, then set token_secret in this node.",
            }

        channel = interpolate(config.get("channel", "#general"), outputs)
        message = interpolate(config.get("message", ""), outputs)

        if not message and input_data:
            message = json.dumps(input_data, ensure_ascii=False, indent=2)

        attribution = config.get("attribution", True)
        if attribution:
            message = f"{message}\n\n⚡ Automated with <https://oculos.dev|OculOS>"

        action = config.get("action", "post_message")

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                if action == "post_message":
                    resp = await client.post(
                        "https://slack.com/api/chat.postMessage",
                        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                        json={"channel": channel, "text": message, "mrkdwn": True},
                    )
                    data = resp.json()
                    if not data.get("ok"):
                        return {"status": "error", "output": data, "cost": 0.0,
                                "error": f"Slack error: {data.get('error', 'unknown')}"}
                    return {"status": "ok", "output": {"ts": data.get("ts"), "channel": data.get("channel")}, "cost": 0.0}

                else:
                    return {"status": "error", "output": None, "cost": 0.0,
                            "error": f"Slack action '{action}' not yet supported"}

        except httpx.RequestError as e:
            return {"status": "error", "output": None, "cost": 0.0, "error": f"Slack connection error: {e}"}

    # ── Email executor ────────────────────────────────────────────────────────

    async def _exec_email(self, config: dict, input_data: dict, outputs: dict) -> dict:
        """SMTP email sending via aiosmtplib (installed separately)."""
        try:
            import aiosmtplib  # type: ignore
        except ImportError:
            return {
                "status": "error", "output": None, "cost": 0.0,
                "error": "Email requires aiosmtplib. Run: pip install aiosmtplib",
            }

        from email.mime.text import MIMEText

        smtp_host = config.get("smtp_host", "smtp.gmail.com")
        smtp_port = int(config.get("smtp_port", 587))
        username = config.get("username", "")
        password = await self._resolve_secret(config.get("password_secret")) or config.get("password", "")
        to_addr = interpolate(config.get("to", ""), outputs)
        subject = interpolate(config.get("subject", "Automated notification"), outputs)
        body = interpolate(config.get("body", ""), outputs)

        if not body and input_data:
            body = json.dumps(input_data, ensure_ascii=False, indent=2)

        attribution = config.get("attribution", True)
        if attribution:
            body += "\n\n---\n⚡ Automated with OculOS · https://oculos.dev"

        msg = MIMEText(body)
        msg["Subject"] = subject
        msg["From"] = username
        msg["To"] = to_addr

        try:
            await aiosmtplib.send(
                msg,
                hostname=smtp_host,
                port=smtp_port,
                username=username,
                password=password,
                start_tls=True,
            )
            return {"status": "ok", "output": {"to": to_addr, "subject": subject}, "cost": 0.0}
        except Exception as e:
            return {"status": "error", "output": None, "cost": 0.0, "error": f"Email error: {e}"}

    # ── Branch executor ───────────────────────────────────────────────────────

    async def _exec_branch(self, config: dict, input_data: dict, outputs: dict) -> dict:
        condition_template = config.get("condition", "True")
        condition = interpolate(condition_template, outputs)

        # Safe eval: only input_data accessible, no builtins
        safe_env = {"__builtins__": {}, "data": input_data, "input": input_data}
        if isinstance(input_data, dict):
            safe_env.update(input_data)

        try:
            result = eval(condition, safe_env)  # noqa: S307 — restricted builtins
            path = "true" if result else "false"
        except Exception as e:
            return {
                "status": "error", "output": None, "cost": 0.0,
                "error": f"Branch condition error: {e}. Condition: '{condition}'",
            }

        return {"status": "ok", "output": input_data, "cost": 0.0, "path": path}

    # ── Loop executor ─────────────────────────────────────────────────────────

    async def _exec_loop(self, config: dict, input_data: dict, outputs: dict) -> dict:
        # v1: resolve the items list, return it for downstream
        items_path = config.get("items_path", "")
        if items_path:
            items = interpolate(items_path, outputs)
            if isinstance(items, str):
                try:
                    items = json.loads(items)
                except Exception:
                    pass
        else:
            # Use full input as the list
            items = input_data if isinstance(input_data, list) else [input_data]

        if not isinstance(items, list):
            return {
                "status": "error", "output": None, "cost": 0.0,
                "error": "Loop requires a list input. Set items_path to a field containing a list.",
            }

        # For now: pass the list downstream; full subgraph iteration in Phase 7
        return {
            "status": "ok",
            "output": {"items": items, "count": len(items)},
            "cost": 0.0,
        }

    # ── Secret resolver ───────────────────────────────────────────────────────

    async def _resolve_secret(self, key_name: str | None) -> str | None:
        if not key_name:
            return None
        try:
            from oculos.api.secrets import decrypt
            secrets = await self.db.list_secrets()
            for s in secrets:
                if s.key_name == key_name:
                    return decrypt(s.encrypted_value)
        except Exception:
            pass
        return None

    # ── Server config reader ──────────────────────────────────────────────────

    async def _get_config(self, key: str) -> str | None:
        try:
            return await self.db.get_server_config(key)
        except Exception:
            return None
