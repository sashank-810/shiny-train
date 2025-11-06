# src/transvahan_eta/serving/fastapi_app.py

from typing import Any, Dict
from datetime import datetime

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from transvahan_eta.serving.onnx_infer import ETAPredictor
from transvahan_eta.utils.geo_utils import get_remaining_distance_openstreet

app = FastAPI(title="TransVahan ETA Service", version="1.0.0")

# Force CPU
predictor = ETAPredictor(device="cpu")



# ---------- Schemas ----------

class ETARequest(BaseModel):
    route_id: str = Field(..., example="R1")
    stop_id: str = Field(..., example="R1_S5")
    hour_bin: int = Field(..., ge=0, le=23, example=9)
    dow: int = Field(..., ge=0, le=6, example=1)
    remaining_distance_m: float = Field(..., ge=0, example=1200.0)
    speed_mps: float = Field(..., ge=0, example=6.0)
    delta_t_from_start_s: float = Field(..., ge=0, example=300.0)
    baseline_eta_s: float = Field(..., ge=0, example=220.0)


class ETAResponse(BaseModel):
    predicted_eta_s: float
    predicted_eta_min: float
    baseline_eta_s: float
    residual_s: float


class GeoETARequest(BaseModel):
    current_lat: float = Field(..., example=13.006)
    current_lon: float = Field(..., example=77.567)
    target_lat: float = Field(..., example=13.012)
    target_lon: float = Field(..., example=77.578)

    # Optional route identity (categorical)
    route_id: str = Field("R1", example="R1")
    stop_id: str = Field("R1_S5", example="R1_S5")

    speed_mps: float = Field(..., ge=0, example=6.5)
    delta_t_from_start_s: float = Field(300.0, ge=0, example=300.0)
    baseline_eta_s: float = Field(220.0, ge=0, example=220.0)


# ---------- Health ----------

@app.get("/health")
def health():
    return {"status": "ok"}


# ---------- Structured-feature endpoint ----------

@app.post("/predict_eta", response_model=ETAResponse)
def predict_eta(req: ETARequest):
    rec: Dict[str, Any] = {}

    # Fill categorical
    for col in predictor.cat_cols:
        if col == "route_id":
            rec[col] = req.route_id
        elif col == "stop_id":
            rec[col] = req.stop_id
        elif col == "hour_bin":
            rec[col] = req.hour_bin
        elif col == "dow":
            rec[col] = req.dow
        else:
            rec[col] = "UNK"

    # Fill continuous
    for col in predictor.cont_cols:
        if col == "remaining_distance_m":
            rec[col] = req.remaining_distance_m
        elif col == "speed_mps":
            rec[col] = req.speed_mps
        elif col == "delta_t_from_start_s":
            rec[col] = req.delta_t_from_start_s
        elif col == "baseline_eta_s":
            rec[col] = req.baseline_eta_s
        else:
            rec[col] = 0.0

    # Baseline field used in training
    rec[predictor.baseline_col] = rec.get("baseline_eta_s", req.baseline_eta_s)

    eta_s = predictor.predict_one(rec)
    eta_min = eta_s / 60.0
    residual = eta_s - req.baseline_eta_s

    return ETAResponse(
        predicted_eta_s=eta_s,
        predicted_eta_min=eta_min,
        baseline_eta_s=req.baseline_eta_s,
        residual_s=residual,
    )


# ---------- Coordinate-based endpoint ----------

@app.post("/predict_eta_geo", response_model=ETAResponse)
def predict_eta_geo(req: GeoETARequest):
    """
    Take coordinates, compute remaining distance with haversine, fill all
    features that the model expects based on its metadata, and predict ETA.
    """
    try:
        # 1) Remaining distance (straight-line for now)
        remaining_distance_m = get_remaining_distance_openstreet(
            req.current_lat,
            req.current_lon,
            req.target_lat,
            req.target_lon,
        )

        # 2) Time-of-day features
        now = datetime.now()
        hour_bin = now.hour
        dow = now.weekday()

        rec: Dict[str, Any] = {}

        # 3) Fill categorical features according to what the model expects
        for col in predictor.cat_cols:
            if col == "route_id":
                rec[col] = req.route_id
            elif col == "stop_id":
                rec[col] = req.stop_id
            elif col == "hour_bin":
                rec[col] = hour_bin
            elif col == "dow":
                rec[col] = dow
            else:
                rec[col] = "UNK"

        # 4) Fill continuous features
        for col in predictor.cont_cols:
            if col == "remaining_distance_m":
                rec[col] = remaining_distance_m
            elif col == "speed_mps":
                rec[col] = req.speed_mps
            elif col == "delta_t_from_start_s":
                rec[col] = req.delta_t_from_start_s
            elif col == "baseline_eta_s":
                rec[col] = req.baseline_eta_s
            else:
                rec[col] = 0.0

        # 5) Add baseline field under the correct name
        rec[predictor.baseline_col] = rec.get("baseline_eta_s", req.baseline_eta_s)

        # 6) Run model
        eta_s = predictor.predict_one(rec)
        eta_min = eta_s / 60.0
        residual = eta_s - req.baseline_eta_s

        return ETAResponse(
            predicted_eta_s=eta_s,
            predicted_eta_min=eta_min,
            baseline_eta_s=req.baseline_eta_s,
            residual_s=residual,
        )

    except Exception as e:
        # This will show the real error in your uvicorn logs *and* in the response
        print("❌ Error in /predict_eta_geo:", repr(e))
        raise HTTPException(
            status_code=500,
            detail=f"Internal error in ETA computation: {repr(e)}",
        )
