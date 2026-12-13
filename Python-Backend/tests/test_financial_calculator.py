import pytest
from app.services.financial.calculator import SUPPORTED_METRICS, calculate_metric


def test_synthetic_financial_dataset_metrics():
    # Synthetic dataset: Revenue=100, Net Profit=15, Prev Revenue=80, Current Assets=40, Current Liabilities=20
    margin = calculate_metric(
        "net_profit_margin", {"net_profit": 15, "revenue": 100}, currency="INR"
    )
    assert margin["result"] == 15.0
    assert margin["unit"] == "%"

    growth = calculate_metric(
        "revenue_growth",
        {"current_revenue": 100, "previous_revenue": 80},
        currency="INR",
    )
    assert growth["result"] == 25.0
    assert growth["unit"] == "%"

    current = calculate_metric(
        "current_ratio", {"current_assets": 40, "current_liabilities": 20}
    )
    assert current["result"] == 2.0
    assert current["unit"] == "x"


def test_all_supported_metrics_happy_path():
    cases = [
        ("revenue_growth", {"current_revenue": 120, "previous_revenue": 100}, 20.0),
        ("profit_growth", {"current_profit": 30, "previous_profit": 20}, 50.0),
        ("gross_profit_margin", {"gross_profit": 45, "revenue": 100}, 45.0),
        ("net_profit_margin", {"net_profit": 15, "revenue": 100}, 15.0),
        ("operating_profit_margin", {"operating_profit": 25, "revenue": 100}, 25.0),
        ("current_ratio", {"current_assets": 50, "current_liabilities": 25}, 2.0),
        (
            "quick_ratio",
            {"current_assets": 50, "inventory": 10, "current_liabilities": 25},
            1.6,
        ),
        ("debt_to_equity", {"total_debt": 60, "total_equity": 100}, 0.6),
        ("return_on_assets", {"net_income": 12, "total_assets": 120}, 10.0),
        ("return_on_equity", {"net_income": 18, "shareholders_equity": 90}, 20.0),
        ("working_capital", {"current_assets": 50, "current_liabilities": 20}, 30.0),
        ("cagr", {"beginning_value": 100, "ending_value": 121, "years": 2}, 10.0),
        ("budget_variance", {"actual": 105, "budget": 100}, 5.0),
    ]
    assert {c[0] for c in cases} == set(SUPPORTED_METRICS)
    for metric, inputs, expected in cases:
        out = calculate_metric(metric, inputs)
        assert out["result"] == expected


def test_division_by_zero_and_invalid_inputs():
    with pytest.raises(ValueError, match="denominator is zero"):
        calculate_metric(
            "current_ratio", {"current_assets": 40, "current_liabilities": 0}
        )

    with pytest.raises(ValueError, match="missing numeric value"):
        calculate_metric("net_profit_margin", {"net_profit": None, "revenue": 100})

    with pytest.raises(ValueError, match="Unsupported metric"):
        calculate_metric("unknown_ratio", {"a": 1})
