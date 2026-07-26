"""OculOS SDK — Trigger and monitor OculOS workflow runs."""

from oculos_sdk.client import Oculos
from oculos_sdk.decorators import track

__version__ = "0.1.0"
__all__ = ["Oculos", "track"]
