# OculOS SDK

SDK for triggering and monitoring OculOS workflow runs from Python code.

```bash
pip install oculos-sdk
```

## Quick start

```python
from oculos_sdk import Oculos

ax = Oculos(server="http://localhost:9090")
ax.register_workflow(name="summarize-pipeline")

# Track a workflow run with an optional cost budget
with ax.run("summarize-report", budget="$2.00") as run:
    result = call_your_llm(prompt)
    run.report_cost(0.045, model="gpt-4o", tokens_in=500, tokens_out=200)
    run.complete(result)
```

## Decorators

```python
from oculos_sdk import Oculos, track

ax = Oculos(server="http://localhost:9090")
ax.register_workflow(name="summarize-pipeline")

@track(ax)
def summarize(text: str) -> str:
    return llm.generate(text)
```

## FastAPI middleware

```python
from oculos_sdk.middleware import OculosMiddleware

app.add_middleware(
    OculosMiddleware,
    server="http://localhost:9090",
    workflow_name="my-api-service",
)
```

## Backward compatibility

`register()` and `task()` are kept as deprecated aliases for `register_workflow()` and `run()`.
`OCULOS_AGENT_NAME` env var is still read as a fallback for `OCULOS_WORKFLOW_NAME`.
