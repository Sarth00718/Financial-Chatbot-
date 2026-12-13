from typing import Any, Dict, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.financial.calculator import calculate_metric, SUPPORTED_METRICS

router = APIRouter()


class FinancialCalculationRequest(BaseModel):
    metric: str = Field(..., min_length=1)
    inputs: Dict[str, Any] = Field(default_factory=dict)
    currency: Optional[str] = None
    period: Optional[str] = None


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
