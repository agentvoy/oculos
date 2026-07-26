"""FastAPI middleware for auto-tracing workflow service requests with OculOS."""

from __future__ import annotations

import os
import time
import uuid
import logging
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from oculos_sdk.client import Oculos
from oculos_sdk.types import TraceEventType

logger = logging.getLogger("oculos_sdk.middleware")

TRACE_HEADER = "X-Oculos-Trace-Id"


class OculosMiddleware(BaseHTTPMiddleware):
    """Auto-traces all requests through a FastAPI service with OculOS.

    Usage:
        from oculos_sdk.middleware import OculosMiddleware
        app.add_middleware(
            OculosMiddleware,
            workflow_name="my-api-service",
        )
    """

    def __init__(
        self,
        app,
        server: str | None = None,
        workflow_name: str | None = None,
        health_url: str | None = None,
        agent_name: str | None = None,  # deprecated — use workflow_name
    ):
        super().__init__(app)
        self.server = server or os.environ.get("OCULOS_SERVER", "http://localhost:9090")
        # OCULOS_WORKFLOW_NAME takes precedence; fall back to deprecated OCULOS_AGENT_NAME
        self.workflow_name = (
            workflow_name
            or agent_name
            or os.environ.get("OCULOS_WORKFLOW_NAME")
            or os.environ.get("OCULOS_AGENT_NAME", "unnamed-workflow")
        )
        self.health_url = health_url

        self._client = Oculos(server=self.server)
        self._client.register_workflow(
            name=self.workflow_name,
            health_url=self.health_url,
        )
        logger.info("OculOS middleware initialized (server=%s, workflow=%s)", self.server, self.workflow_name)

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path in ("/health", "/docs", "/openapi.json", "/favicon.ico"):
            return await call_next(request)

        trace_id = request.headers.get(TRACE_HEADER, str(uuid.uuid4()))
        start = time.perf_counter()

        self._client._send_trace_event(
            trace_id=trace_id,
            event_type=TraceEventType.agent_start,
            data={
                "method": request.method,
                "path": request.url.path,
            },
        )

        try:
            response = await call_next(request)
            duration_ms = (time.perf_counter() - start) * 1000

            self._client._send_trace_event(
                trace_id=trace_id,
                event_type=TraceEventType.agent_complete,
                data={
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                },
                duration_ms=duration_ms,
            )

            response.headers[TRACE_HEADER] = trace_id
            return response

        except Exception as e:
            duration_ms = (time.perf_counter() - start) * 1000
            self._client._send_trace_event(
                trace_id=trace_id,
                event_type=TraceEventType.error,
                data={
                    "method": request.method,
                    "path": request.url.path,
                    "error": str(e),
                },
                duration_ms=duration_ms,
            )
            raise
