"""
Workflow CRUD & run management.

  GET    /api/workflows                          → list all workflows
  POST   /api/workflows                          → create workflow
  GET    /api/workflows/runs/recent              → recent runs across all workflows
  GET    /api/workflows/{id}                     → get workflow
  PATCH  /api/workflows/{id}                     → update workflow
  DELETE /api/workflows/{id}                     → delete workflow
  POST   /api/workflows/{id}/run                 → trigger a manual run
  GET    /api/workflows/{id}/runs                → list runs for workflow
  GET    /api/workflows/{id}/runs/{run_id}/stream → SSE stream for live run events
"""

from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import StreamingResponse

from oculos.app import get_db

router = APIRouter(prefix="/api/workflows", tags=["workflows"])


@router.get("")
async def list_workflows():
    db = get_db()
    return await db.list_workflows()


@router.post("", status_code=201)
async def create_workflow(request: Request):
    body = await request.json()
    if not body.get("name"):
        raise HTTPException(400, "name is required")
    db = get_db()
    user = getattr(request.state, "user", None)
    body["created_by"] = (user.get("user_id") or user.get("id")) if user else None
    wf = await db.create_workflow(body)
    await db.log_audit("create", "workflow", wf["id"], {"name": wf["name"]})
    return wf


@router.get("/runs/recent")
async def recent_runs():
    db = get_db()
    return await db.list_workflow_runs(limit=50)


@router.get("/{wf_id}")
async def get_workflow(wf_id: str):
    db = get_db()
    wf = await db.get_workflow(wf_id)
    if not wf:
        raise HTTPException(404, "Workflow not found")
    return wf


@router.patch("/{wf_id}")
async def update_workflow(wf_id: str, request: Request):
    body = await request.json()
    db = get_db()
    wf = await db.update_workflow(wf_id, body)
    if not wf:
        raise HTTPException(404, "Workflow not found")
    await db.log_audit("update", "workflow", wf_id, {"fields": list(body.keys())})
    return wf


@router.delete("/{wf_id}", status_code=204)
async def delete_workflow(wf_id: str):
    db = get_db()
    deleted = await db.delete_workflow(wf_id)
    if not deleted:
        raise HTTPException(404, "Workflow not found")
    await db.log_audit("delete", "workflow", wf_id)


@router.post("/{wf_id}/run")
async def run_workflow(wf_id: str, background_tasks: BackgroundTasks):
    db = get_db()
    wf = await db.get_workflow(wf_id)
    if not wf:
        raise HTTPException(404, "Workflow not found")
    run = await db.create_workflow_run(wf_id, trigger_type="manual")

    from oculos.engine.executor import get_executor
    executor = get_executor()
    background_tasks.add_task(executor.execute, wf, run["id"])

    return run


@router.get("/{wf_id}/runs")
async def list_runs(wf_id: str):
    db = get_db()
    return await db.list_workflow_runs(workflow_id=wf_id)


@router.get("/{wf_id}/runs/{run_id}/stream")
async def stream_run(wf_id: str, run_id: str):
    """Server-Sent Events stream for live run progress."""
    from oculos.engine.executor import get_run_queue

    async def event_generator():
        queue = get_run_queue(run_id)
        # Send a ping so the client knows the stream is open
        yield "event: ping\ndata: {}\n\n"
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=30.0)
                yield f"data: {json.dumps(event)}\n\n"
                if event.get("type") == "run_complete":
                    break
            except asyncio.TimeoutError:
                # keepalive comment
                yield ": keepalive\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
