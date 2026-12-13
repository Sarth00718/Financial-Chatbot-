"""Deterministic Decimal-based financial calculation engine."""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any


def _to_decimal(value: Any, field: str) -> Decimal:
    """Convert numeric input to Decimal, rejecting booleans, None, and non-finite values."""
    if isinstance(value, bool) or value is None:
        raise ValueError(f"Invalid or missing numeric value for '{field}'")
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid numeric value for '{field}': {value}") from exc
    if not dec.is_finite() or abs(dec.adjusted()) > 20:
        raise ValueError(f"Non-finite numeric value for '{field}': {value}")
    return dec


def _round(value: Decimal, places: int = 2) -> float:
    quant = Decimal(1) if places == 0 else Decimal(f"1.{'0' * places}")
    if abs(value.adjusted()) > 24:
        raise ValueError("Result outside supported range")
    return float(value.quantize(quant, rounding=ROUND_HALF_UP))


def _ratio(
    numerator: Decimal, denominator: Decimal, label: str, scale: int = 1
) -> Decimal:
    if denominator == 0:
        raise ValueError(f"Cannot compute {label}: denominator is zero")
    return (numerator / denominator) * Decimal(scale)


def calculate_metric(
    metric: str,
    inputs: dict[str, Any],
    currency: str | None = None,
    period: str | None = None,
) -> dict[str, Any]:
    """Calculate a validated financial metric using Decimal arithmetic."""
    key = (metric or "").strip().lower()
    assumptions: list[str] = []

    if key == "revenue_growth":
        curr = _to_decimal(inputs.get("current_revenue"), "current_revenue")
        prev = _to_decimal(inputs.get("previous_revenue"), "previous_revenue")
        if prev <= 0:
            raise ValueError(
                "Cannot compute revenue_growth: previous_revenue must be positive"
            )
        res = _ratio(curr - prev, prev, "revenue_growth", scale=100)
        formula = "((current_revenue - previous_revenue) / previous_revenue) * 100"
        unit = "%"
    elif key == "profit_growth":
        curr = _to_decimal(inputs.get("current_profit"), "current_profit")
        prev = _to_decimal(inputs.get("previous_profit"), "previous_profit")
        if prev == 0:
            raise ValueError("Cannot compute profit_growth: previous_profit is zero")
        res = _ratio(curr - prev, abs(prev), "profit_growth", scale=100)
        formula = "((current_profit - previous_profit) / |previous_profit|) * 100"
        unit = "%"
    elif key == "gross_profit_margin":
        gp = _to_decimal(inputs.get("gross_profit"), "gross_profit")
        rev = _to_decimal(inputs.get("revenue"), "revenue")
        res = _ratio(gp, rev, "gross_profit_margin", scale=100)
        formula = "(gross_profit / revenue) * 100"
        unit = "%"
    elif key == "net_profit_margin":
        np_ = _to_decimal(inputs.get("net_profit"), "net_profit")
        rev = _to_decimal(inputs.get("revenue"), "revenue")
        res = _ratio(np_, rev, "net_profit_margin", scale=100)
        formula = "(net_profit / revenue) * 100"
        unit = "%"
    elif key == "operating_profit_margin":
        op = _to_decimal(inputs.get("operating_profit"), "operating_profit")
        rev = _to_decimal(inputs.get("revenue"), "revenue")
        res = _ratio(op, rev, "operating_profit_margin", scale=100)
        formula = "(operating_profit / revenue) * 100"
        unit = "%"
    elif key == "current_ratio":
        ca = _to_decimal(inputs.get("current_assets"), "current_assets")
        cl = _to_decimal(inputs.get("current_liabilities"), "current_liabilities")
        res = _ratio(ca, cl, "current_ratio")
        formula = "current_assets / current_liabilities"
        unit = "x"
    elif key == "quick_ratio":
        ca = _to_decimal(inputs.get("current_assets"), "current_assets")
        inv = _to_decimal(inputs.get("inventory"), "inventory")
        cl = _to_decimal(inputs.get("current_liabilities"), "current_liabilities")

        res = _ratio(ca - inv, cl, "quick_ratio")
        formula = "(current_assets - inventory) / current_liabilities"
        unit = "x"
    elif key == "debt_to_equity":
        debt = _to_decimal(inputs.get("total_debt"), "total_debt")
        eq = _to_decimal(inputs.get("total_equity"), "total_equity")
        res = _ratio(debt, eq, "debt_to_equity")
        formula = "total_debt / total_equity"
        unit = "x"
    elif key == "return_on_assets":
        ni = _to_decimal(inputs.get("net_income"), "net_income")
        ta = _to_decimal(inputs.get("total_assets"), "total_assets")
        res = _ratio(ni, ta, "return_on_assets", scale=100)
        formula = "(net_income / total_assets) * 100"
        unit = "%"
    elif key == "return_on_equity":
        ni = _to_decimal(inputs.get("net_income"), "net_income")
        eq = _to_decimal(inputs.get("shareholders_equity"), "shareholders_equity")
        res = _ratio(ni, eq, "return_on_equity", scale=100)
        formula = "(net_income / shareholders_equity) * 100"
        unit = "%"
    elif key == "working_capital":
        ca = _to_decimal(inputs.get("current_assets"), "current_assets")
        cl = _to_decimal(inputs.get("current_liabilities"), "current_liabilities")
        res = ca - cl
        formula = "current_assets - current_liabilities"
        unit = currency or "currency_units"
    elif key == "cagr":
        begin = _to_decimal(inputs.get("beginning_value"), "beginning_value")
        end = _to_decimal(inputs.get("ending_value"), "ending_value")
        years = _to_decimal(inputs.get("years"), "years")
        if begin <= 0 or end <= 0 or years <= 0:
            raise ValueError(
                "Cannot compute cagr: beginning_value, ending_value, and years must be positive"
            )
        if years < Decimal("0.01"):
            raise ValueError("Invalid period")
        res = ((end / begin) ** (Decimal(1) / years) - 1) * 100
        formula = "((ending_value / beginning_value) ** (1 / years) - 1) * 100"
        unit = "%"
    elif key == "budget_variance":
        actual = _to_decimal(inputs.get("actual"), "actual")
        budget = _to_decimal(inputs.get("budget"), "budget")
        res = actual - budget
        formula = "actual - budget"
        unit = currency or "currency_units"
    else:
        raise ValueError(f"Unsupported metric: {metric}")

    return {
        "metric": key,
        "formula": formula,
        "inputs": inputs,
        "result": _round(res, 2),
        "unit": unit,
        "currency": currency,
        "period": period,
        "assumptions": assumptions,
    }


SUPPORTED_METRICS = [
    "revenue_growth",
    "profit_growth",
    "gross_profit_margin",
    "net_profit_margin",
    "operating_profit_margin",
    "current_ratio",
    "quick_ratio",
    "debt_to_equity",
    "return_on_assets",
    "return_on_equity",
    "working_capital",
    "cagr",
    "budget_variance",
]
