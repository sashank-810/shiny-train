from typing import Any, Dict
from langchain.tools import BaseTool
import requests

class EtaHttpTool(BaseTool):
    name = "eta_estimator"
    description = (
        "Call this to estimate ETA for a trip given origin/dest lat/lng, timestamp, distance and routing ETA."
    )

    def _run(self, origin_lat: float, origin_lng: float,
             dest_lat: float, dest_lng: float,
             timestamp: int, distance_m: float,
             re_eta_seconds: float,
             request_type: str = "pickup",
             endpoint: str = "http://localhost:8081/eta") -> Dict[str, Any]:
        payload = {
            "origin_lat": origin_lat,
            "origin_lng": origin_lng,
            "dest_lat": dest_lat,
            "dest_lng": dest_lng,
            "timestamp": timestamp,
            "distance_m": distance_m,
            "re_eta_seconds": re_eta_seconds,
            "request_type": request_type,
        }
        r = requests.post(endpoint, json=payload, timeout=5)
        r.raise_for_status()
        return r.json()

    async def _arun(self, *args, **kwargs):
        raise NotImplementedError("Async not implemented for EtaHttpTool")
