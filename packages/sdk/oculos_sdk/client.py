"""OculOS SDK client — register workflows, trigger runs, report cost/traces."""

from __future__ import annotations

import uuid
import logging
import warnings
from contextlib import contextmanager
from datetime import datetime
from typing import Any

import httpx

from oculos_sdk.types import CostRecord, TraceEvent, TraceEventType

logger = logging.getLogger("oculos_sdk")

DEFAULT_SERVER = "http://localhost:9090"


class RunContext:
    """Context manager for tracking a workflow run with optional cost budget."""

    def __init__(self, client: "Oculos", name: str, budget: str | None = None):
        self.client = client
        self.name = name
        self.budget = budget
        self.trace_id = str(uuid.uuid4())
        self._total_cost = 0.0
        self._started_at = datetime.utcnow()

    def report_cost(self, cost: float, model: str | None = None, provider: str | None = None,
                    tokens_in: int = 0, tokens_out: int = 0) -> None:
        self._total_cost += cost
        self.client.report_cost(
            cost=cost,
            trace_id=self.trace_id,
            model=model,
            provider=provider,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
        )

    def complete(self, result: Any = None) -> None:
        self.client._send_trace_event(
            trace_id=self.trace_id,
            event_type=TraceEventType.agent_complete,
            data={"run": self.name, "result_preview": str(result)[:200] if result else None},
            cost=self._total_cost,
        )

    def __enter__(self):
        self.client._send_trace_event(
            trace_id=self.trace_id,
            event_type=TraceEventType.agent_start,
            data={"run": self.name, "budget": self.budget},
        )
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is not None:
            self.client._send_trace_event(
                trace_id=self.trace_id,
                event_type=TraceEventType.error,
                data={"run": self.name, "error": str(exc_val)},
                cost=self._total_cost,
            )
        return False


# Deprecated alias
TaskContext = RunContext


class Oculos:
    """OculOS SDK client."""

    def __init__(
        self,
        server: str = DEFAULT_SERVER,
        workflow_name: str | None = None,
        agent_name: str | None = None,  # deprecated — use workflow_name
    ):
        self.server = server.rstrip("/")
        # workflow_name takes precedence; agent_name kept for backward compat
        self.workflow_name = workflow_name or agent_name
        self.agent_name = self.workflow_name  # backward-compat alias
        self._workflow_id: str | None = None
        self._client = httpx.Client(base_url=self.server, timeout=10)

    @property
    def agent_id(self) -> str | None:
        return self._workflow_id

    @agent_id.setter
    def agent_id(self, value: str | None) -> None:
        self._workflow_id = value

    def register_workflow(
        self,
        name: str | None = None,
        health_url: str | None = None,
        framework: str | None = None,
        model: str | None = None,
        tags: list[str] | None = None,
    ) -> str:
        """Register this workflow with the OculOS server. Returns a tracking ID."""
        wf_name = name or self.workflow_name
        if not wf_name:
            raise ValueError("Workflow name is required")

        payload: dict[str, Any] = {"name": wf_name}
        if health_url:
            payload["health_url"] = health_url
        if framework:
            payload["framework"] = framework
        if model:
            payload["model"] = model
        if tags:
            payload["tags"] = tags

        try:
            resp = self._client.post("/api/agents", json=payload)
            if resp.status_code == 201:
                data = resp.json()
                self._workflow_id = data["id"]
                self.workflow_name = wf_name
                self.agent_name = wf_name
                logger.info("Registered workflow '%s' (id=%s)", wf_name, self._workflow_id)
                return self._workflow_id
            elif resp.status_code == 409:
                resp = self._client.get("/api/agents")
                for entry in resp.json().get("agents", []):
                    if entry["name"] == wf_name:
                        self._workflow_id = entry["id"]
                        self.workflow_name = wf_name
                        self.agent_name = wf_name
                        return self._workflow_id
                raise RuntimeError(f"Workflow '{wf_name}' exists but couldn't retrieve ID")
            else:
                raise RuntimeError(f"Registration failed: {resp.status_code} {resp.text}")
        except httpx.ConnectError:
            logger.warning("OculOS server not reachable at %s — running without monitoring", self.server)
            self._workflow_id = str(uuid.uuid4())
            return self._workflow_id

    def register(self, *args, **kwargs) -> str:
        """Deprecated — use register_workflow() instead."""
        warnings.warn(
            "Oculos.register() is deprecated; use Oculos.register_workflow() instead.",
            DeprecationWarning,
            stacklevel=2,
        )
        return self.register_workflow(*args, **kwargs)

    def report_cost(
        self,
        cost: float,
        trace_id: str | None = None,
        model: str | None = None,
        provider: str | None = None,
        tokens_in: int = 0,
        tokens_out: int = 0,
    ) -> None:
        """Report cost for a run step."""
        if not self._workflow_id:
            return

        record = CostRecord(
            agent_id=self._workflow_id,
            trace_id=trace_id,
            cost=cost,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            model=model,
            provider=provider,
        )
        try:
            self._client.post("/api/traces/cost", json=record.model_dump(mode="json"))
        except httpx.ConnectError:
            logger.debug("Failed to report cost — server unreachable")

    def run(self, name: str, budget: str | None = None) -> RunContext:
        """Create a run context for tracking cost and progress."""
        return RunContext(self, name, budget)

    def task(self, name: str, budget: str | None = None) -> RunContext:
        """Deprecated — use run() instead."""
        warnings.warn(
            "Oculos.task() is deprecated; use Oculos.run() instead.",
            DeprecationWarning,
            stacklevel=2,
        )
        return self.run(name, budget)

    def _send_trace_event(
        self,
        trace_id: str,
        event_type: TraceEventType,
        data: dict[str, Any] | None = None,
        cost: float | None = None,
        duration_ms: float | None = None,
        tokens_in: int | None = None,
        tokens_out: int | None = None,
    ) -> None:
        if not self._workflow_id:
            return

        event = TraceEvent(
            agent_id=self._workflow_id,
            trace_id=trace_id,
            event_type=event_type,
            data=data or {},
            cost=cost,
            duration_ms=duration_ms,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
        )
        try:
            self._client.post("/api/traces", json=event.model_dump(mode="json"))
        except httpx.ConnectError:
            logger.debug("Failed to send trace — server unreachable")

    def close(self) -> None:
        self._client.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
