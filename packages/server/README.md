# OculOS

Open-source visual AI workflow builder.

Build automation pipelines by connecting triggers, AI steps, tools, and logic into a visual DAG — then run and monitor everything from one dashboard.

```bash
pip install oculos
oculos up
# → open http://localhost:9090
```

## What you can build

- **AI pipelines** — chain LLM calls (Transform, Generate, Decide, Guard nodes)
- **Integrations** — HTTP, Slack, Email, and MCP tool nodes
- **Logic** — Branch (if/else) and Loop nodes
- **Triggers** — Schedule (cron), Webhook, or Manual

## Quick start

```bash
# Install and start
pip install oculos
oculos up

# Open http://localhost:9090, drag nodes onto the canvas, connect them, hit Run.
```

## CLI

```bash
oculos up                        # Start the server
oculos status                    # Server health + workflow run summary
oculos workflows list            # List all workflows
oculos workflows add "My flow"   # Create a new workflow
oculos workflows remove <id>     # Delete a workflow
```

## Architecture

```
trigger → [AI node] → [tool node] → [logic node] → output
```

Each workflow is a Directed Acyclic Graph (DAG). The executor runs nodes in topological order, passes outputs between nodes, and streams live progress via Server-Sent Events.

## CHANGELOG

### v0.1.1 (unreleased)
- Repositioned product naming from "agent control plane" to visual workflow builder
- `oculos agents` subcommands deprecated in favour of `oculos workflows`
- `agents_count` field in `/api/settings` renamed to `workflows_count`

### v0.1.0
- Initial release: workflow CRUD, DAG executor, AI/tool/logic nodes, SSE streaming, auth, secrets vault
