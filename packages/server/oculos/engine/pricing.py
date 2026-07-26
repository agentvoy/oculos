"""LLM model pricing table — cost per 1M tokens (input, output)."""

from __future__ import annotations

# (input_per_1m, output_per_1m) in USD
PRICING: dict[str, tuple[float, float]] = {
    # OpenAI
    "gpt-4o":                (2.50,  10.00),
    "gpt-4o-mini":           (0.15,   0.60),
    "gpt-4-turbo":           (10.00, 30.00),
    "gpt-4":                 (30.00, 60.00),
    "gpt-3.5-turbo":         (0.50,  1.50),
    # Anthropic
    "claude-3-5-sonnet-20241022": (3.00, 15.00),
    "claude-3-5-sonnet":          (3.00, 15.00),
    "claude-3-5-haiku-20241022":  (0.80,  4.00),
    "claude-3-5-haiku":           (0.80,  4.00),
    "claude-3-opus-20240229":     (15.00, 75.00),
    "claude-3-opus":              (15.00, 75.00),
    "claude-3-sonnet":            (3.00, 15.00),
    "claude-3-haiku":             (0.25,  1.25),
    # Groq
    "llama-3.1-70b-versatile":    (0.59,  0.79),
    "llama-3.1-8b-instant":       (0.05,  0.08),
    "mixtral-8x7b-32768":         (0.24,  0.24),
    # Together AI
    "meta-llama/Llama-3-70b-chat-hf": (0.90,  0.90),
}


def estimate_cost(model: str, tokens_in: int, tokens_out: int) -> float:
    """Return estimated USD cost for a completion. Returns 0.0 for unknown/local models."""
    # Normalise: strip provider prefix if present (e.g. "anthropic/claude-3-5-haiku")
    key = model.split("/")[-1] if "/" in model else model
    # Try exact match first, then prefix match
    prices = PRICING.get(key) or PRICING.get(model)
    if not prices:
        # Try prefix match for versioned models (e.g. "gpt-4o-mini-2024-07-18" → "gpt-4o-mini")
        for k, v in PRICING.items():
            if key.startswith(k) or model.startswith(k):
                prices = v
                break
    if not prices:
        return 0.0  # local/unknown model — free
    input_cost  = (tokens_in  / 1_000_000) * prices[0]
    output_cost = (tokens_out / 1_000_000) * prices[1]
    return round(input_cost + output_cost, 8)
