"""Quickstart example — define a workflow and trigger a run."""

from oculos_sdk import Oculos

# Connect to OculOS server
ax = Oculos(server="http://localhost:9090")
ax.register_workflow(name="summarize-pipeline")

# Track a run with an optional cost budget
with ax.run("summarize-report", budget="$2.00") as run:
    # Your workflow step logic here
    result = "This is a summary of the report..."
    run.report_cost(0.045, model="gpt-4o", provider="openai", tokens_in=500, tokens_out=200)
    run.complete(result)

print("Done! Check http://localhost:9090 for your workflow runs.")
