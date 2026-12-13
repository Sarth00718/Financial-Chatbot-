from typing import Any

from app.services.financial.calculator import SUPPORTED_METRICS, calculate_metric
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()


class FinancialCalculationRequest(BaseModel):
    metric: str = Field(..., min_length=1)
    inputs: dict[str, Any] = Field(default_factory=dict)
    currency: str | None = None
    period: str | None = None


@router.get("/formulas")
async def list_formulas():
    return {"metrics": SUPPORTED_METRICS}


@router.post("/calculate")
async def run_calculation(request: FinancialCalculationRequest):
    try:
        return calculate_metric(
            metric=request.metric,
            inputs=request.inputs,
            currency=request.currency,
            period=request.period,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
