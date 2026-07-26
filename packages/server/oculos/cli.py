"""OculOS CLI — `oculos up`, `oculos status`, `oculos workflows`."""

from __future__ import annotations

import asyncio
import sys

import click
import httpx
import uvicorn
from rich.console import Console
from rich.table import Table

console = Console()

DEFAULT_HOST = "0.0.0.0"
DEFAULT_PORT = 9090
DEFAULT_URL = f"http://localhost:{DEFAULT_PORT}"


@click.group()
def cli():
    """OculOS — Open-source visual AI workflow builder."""
    pass


@cli.command()
@click.option("--host", default=DEFAULT_HOST, help="Bind host")
@click.option("--port", "-p", default=DEFAULT_PORT, type=int, help="Bind port")
@click.option("--db", default=None, help="Database file path")
@click.option("--reload", is_flag=True, help="Enable auto-reload (dev mode)")
def up(host: str, port: int, db: str | None, reload: bool):
    """Start the OculOS server."""
    from oculos.app import create_app

    console.print(f"\n[bold blue]  OculOS[/bold blue] v0.1.0", highlight=False)
    console.print(f"  Dashboard: [link]http://localhost:{port}[/link]")
    console.print(f"  API:       [link]http://localhost:{port}/api/status[/link]")
    console.print()

    app = create_app(db_path=db)
    uvicorn.run(app, host=host, port=port, log_level="info", reload=reload)


@cli.command()
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
def status(url: str):
    """Show server health and workflow run summary."""
    try:
        resp = httpx.get(f"{url}/api/status", timeout=5)
        data = resp.json()
        console.print(f"\n[bold green]  OculOS is running[/bold green]")
        console.print(f"  Version:   {data['version']}")
        console.print(f"  Workflows: {data.get('workflows_count', 0)}")
        console.print(f"  Runs today:{data.get('runs_today', 0)}")
        console.print()
    except httpx.ConnectError:
        console.print("\n[bold red]  OculOS is not running[/bold red]")
        console.print(f"  Tried: {url}")
        console.print("  Start with: [bold]oculos up[/bold]\n")
        sys.exit(1)


# ── workflows (primary) ───────────────────────────────────────────────────────

@cli.group()
def workflows():
    """Manage workflows."""
    pass


@workflows.command("list")
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
def workflows_list(url: str):
    """List all workflows."""
    try:
        resp = httpx.get(f"{url}/api/workflows", timeout=5)
        data = resp.json()

        if not data:
            console.print("\n  No workflows yet. Create one in the dashboard.\n")
            return

        table = Table(title="Workflows")
        table.add_column("Name", style="bold")
        table.add_column("Status")
        table.add_column("Trigger")
        table.add_column("ID", style="dim")

        status_colors = {
            "active":   "green",
            "inactive": "dim",
            "draft":    "yellow",
        }

        for wf in data:
            color = status_colors.get(wf.get("status", ""), "dim")
            table.add_row(
                f"{wf.get('icon', '⚡')} {wf['name']}",
                f"[{color}]{wf.get('status', '—')}[/{color}]",
                wf.get("trigger_type") or "—",
                wf["id"][:8],
            )

        console.print()
        console.print(table)
        console.print()

    except httpx.ConnectError:
        console.print("\n[bold red]  OculOS is not running[/bold red]\n")
        sys.exit(1)


@workflows.command("add")
@click.argument("name")
@click.option("--description", default="", help="Workflow description")
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
def workflows_add(name: str, description: str, url: str):
    """Create a new workflow."""
    try:
        payload = {"name": name, "description": description}
        resp = httpx.post(f"{url}/api/workflows", json=payload, timeout=5)
        if resp.status_code == 201:
            wf = resp.json()
            console.print(f"\n[bold green]  Workflow '{name}' created[/bold green]")
            console.print(f"  ID: {wf['id']}")
            console.print(f"  Open the dashboard to build it visually.\n")
        else:
            console.print(f"\n[bold red]  Error: {resp.text}[/bold red]\n")

    except httpx.ConnectError:
        console.print("\n[bold red]  OculOS is not running[/bold red]\n")
        sys.exit(1)


@workflows.command("remove")
@click.argument("workflow_id")
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
def workflows_remove(workflow_id: str, url: str):
    """Delete a workflow by ID."""
    try:
        resp = httpx.delete(f"{url}/api/workflows/{workflow_id}", timeout=5)
        if resp.status_code == 204:
            console.print(f"\n[bold green]  Workflow removed[/bold green]\n")
        else:
            console.print(f"\n[bold red]  Workflow not found[/bold red]\n")

    except httpx.ConnectError:
        console.print("\n[bold red]  OculOS is not running[/bold red]\n")
        sys.exit(1)


# ── agents (deprecated aliases) ───────────────────────────────────────────────

def _deprecation_notice(old_cmd: str, new_cmd: str) -> None:
    console.print(
        f"\n[bold yellow]  Deprecation:[/bold yellow] "
        f"[dim]`oculos {old_cmd}`[/dim] is deprecated. "
        f"Use [bold]`oculos {new_cmd}`[/bold] instead.\n"
    )


@cli.group(hidden=True)
def agents():
    """[Deprecated] Use `oculos workflows` instead."""
    pass


@agents.command("list")
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
@click.pass_context
def agents_list(ctx: click.Context, url: str):
    """[Deprecated] Use `oculos workflows list`."""
    _deprecation_notice("agents list", "workflows list")
    ctx.invoke(workflows_list, url=url)


@agents.command("add")
@click.argument("name")
@click.option("--health-url", default=None, hidden=True)
@click.option("--framework", default=None, hidden=True)
@click.option("--model", default=None, hidden=True)
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
@click.pass_context
def agents_add(ctx: click.Context, name: str, health_url, framework, model, url: str):
    """[Deprecated] Use `oculos workflows add`."""
    _deprecation_notice("agents add", "workflows add")
    ctx.invoke(workflows_add, name=name, description="", url=url)


@agents.command("remove")
@click.argument("agent_id")
@click.option("--url", default=DEFAULT_URL, help="OculOS server URL")
@click.pass_context
def agents_remove(ctx: click.Context, agent_id: str, url: str):
    """[Deprecated] Use `oculos workflows remove`."""
    _deprecation_notice("agents remove", "workflows remove")
    ctx.invoke(workflows_remove, workflow_id=agent_id, url=url)


if __name__ == "__main__":
    cli()
