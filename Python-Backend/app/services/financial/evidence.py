"""Conservative calculations for explicitly labelled, unambiguous statement lines."""

import re

from app.services.financial.calculator import calculate_metric

FORMULAS = {
    "revenue_growth": {
        "current_revenue": "revenue",
        "previous_revenue": "previous revenue",
    },
    "net_profit_margin": {"net_profit": "net profit", "revenue": "revenue"},
    "current_ratio": {
        "current_assets": "current assets",
        "current_liabilities": "current liabilities",
    },
    "gross_profit_margin": {"gross_profit": "gross profit", "revenue": "revenue"},
    "operating_profit_margin": {
        "operating_profit": "operating profit",
        "revenue": "revenue",
    },
    "profit_growth": {
        "current_profit": "net profit",
        "previous_profit": "previous net profit",
    },
    "quick_ratio": {
        "current_assets": "current assets",
        "inventory": "inventory",
        "current_liabilities": "current liabilities",
    },
    "debt_to_equity": {"total_debt": "total debt", "total_equity": "total equity"},
    "return_on_assets": {"net_income": "net income", "total_assets": "total assets"},
    "return_on_equity": {
        "net_income": "net income",
        "shareholders_equity": "shareholders equity",
    },
    "budget_variance": {"actual": "actual", "budget": "budget"},
    "working_capital": {
        "current_assets": "current assets",
        "current_liabilities": "current liabilities",
    },
}


LABELS = {label for inputs in FORMULAS.values() for label in inputs.values()}
LINE = re.compile(
    r"^("
    + "|".join(sorted(LABELS))
    + r"|previous[- ]year revenue|current revenue|previous[- ]year net profit)"
    r"\s*(?:[:=|]|\bis\b)?\s*(₹|INR|USD|\$|EUR|€)?\s*(-?\d+(?:\.\d+)?)\s*(crores?|lakhs?|million|billion|thousand)?\s*\.?$",
    re.IGNORECASE,
)


def reported_metrics(sources):
    """Only accept complete labelled rows. Retain conflicting values as distinct claims."""
    seen = set()
    for sid, source in sources.items():
        for line in source["text"].splitlines():
            match = LINE.fullmatch(line.strip())
            if not match:
                continue
            label, currency, value, scale = match.groups()
            label = (
                label.lower()
                .replace("current revenue", "revenue")
                .replace("previous-year", "previous")
                .replace("previous year", "previous")
            )
            unit = " ".join(filter(None, [currency, (scale or "").lower()]))
            key = (source["documentId"], label, value, unit)
            if key in seen or len(value) > 20:
                continue
            seen.add(key)
            yield {
                "sourceId": sid,
                "documentId": source["documentId"],
                "name": label,
                "amount": value,
                "value": float(value),
                "currency": unit,
                "period": "",
                "filename": source.get("filename", ""),
                "page": source.get("page", "N/A"),
            }


def calculate_from_sources(question, sources, available=False):
    q = question.lower().replace("-", " ")
    requested = [key for key in FORMULAS if key.replace("_", " ") in q]
    if not requested and not available:
        return None
    compute_all = not requested
    if compute_all:
        requested = [
            key
            for key in FORMULAS
            if "margin" in key or "ratio" in key or key.startswith(("return_", "debt_"))
        ]
    values = {}
    for item in reported_metrics(sources):
        values.setdefault(item["name"], {})[
            (item["documentId"], item["amount"], item["currency"])
        ] = item["sourceId"]
    results = []
    for key in requested:
        fields = FORMULAS[key]
        if any(len(values.get(label, {})) != 1 for label in fields.values()):
            if compute_all:
                continue
            return {}
        inputs = {}
        units = set()
        refs = set()
        for name, label in fields.items():
            (doc, value, unit), sid = next(iter(values[label].items()))
            inputs[name] = value
            units.add((doc, unit))
            refs.add(sid)
        if len(units) != 1:
            if compute_all:
                continue
            return {}
        try:
            calc = calculate_metric(key, inputs, currency=unit or None)
        except ValueError:
            if compute_all:
                continue
            return {}
        calc["sourceIds"] = sorted(refs)
        results.append(calc)
    return results or None
