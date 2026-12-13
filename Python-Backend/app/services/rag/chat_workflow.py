import asyncio
import json
import math
import re

from app.core.prompts import TASKS, VERSION
from app.schemas.domain_schemas import QueryResponse
from app.services.financial.evidence import calculate_from_sources, reported_metrics
from app.services.rag.core import Provider
from app.services.rag.stream import emit, generate
from app.services.vector_store import vector_store

INSUFFICIENT = "The selected evidence is insufficient. Please check the document, units and reporting period or provide the missing figures."
REF = re.compile(r"\[(S\d+)\]")
NUMBER = re.compile(r"(?<![\w.])-?\d+(?:,\d{3})*(?:\.\d+)?(?![\w.]\d)")


def numbers(text):
    return {n.replace(",", "") for n in NUMBER.findall(text)}


def evidence(docs):
    sources = {}
    # Include each document's best hit before filling the remaining budget by score.
    best = {}
    for d in docs:
        best.setdefault(d.metadata["vector_namespace"], d)
    seen = set()
    budget = 14000
    for d in [*best.values(), *docs]:
        meta = d.metadata
        key = (meta["vector_namespace"], meta["chunk_id"])
        if key in seen:
            continue
        seen.add(key)
        if len(d.page_content) > budget:
            continue
        budget -= len(d.page_content)
        sid = f"S{len(sources) + 1}"
        sources[sid] = {
            "sourceId": sid,
            "chunkId": key[1],
            "namespace": key[0],
            "documentId": meta["document_id"],
            "filename": meta["filename"],
            "type": meta.get("type", "text"),
            "sheet": meta.get("sheet", ""),
            "page": str(meta.get("page", "N/A")),
            "text": d.page_content,
        }
    return sources


def result(answer, sources, mode, insights=None, calculations=None):
    ids = list(dict.fromkeys(REF.findall(answer)))
    if any(i not in sources for i in ids):
        raise ValueError("Invalid citation")
    citations = [{**sources[i], "snippet": sources[i]["text"][:1200]} for i in ids]
    charts = []
    groups = {}
    for item in insights or []:
        groups.setdefault((item["name"], item["currency"]), []).append(item)
    for (name, unit), items in groups.items():
        if len(items) > 1 and all(i["period"] for i in items):
            charts.append(
                {
                    "title": name + " " + unit,
                    "type": "bar",
                    "xAxis": [i["period"] for i in items],
                    "series": [{"name": name, "data": [i["value"] for i in items]}],
                }
            )
    return QueryResponse(
        answer=answer,
        citations=citations,
        insights=insights or [],
        visualizations=charts,
        analysisType=mode if mode in TASKS else None,
        metadata={
            "promptVersion": VERSION,
            "chunksRetrieved": len(sources),
            "calculations": calculations or [],
        },
    ).model_dump()


def statement_result(sources, mode, question=""):
    rows = list(reported_metrics(sources))
    if question:
        match = re.fullmatch(
            r"(?:what (?:is|was) |show |give me )?(?:the )?(?:company['’]s )?(?:reported )?([a-z ]+)\??",
            question.strip().lower(),
        )
        if not match:
            return None
        rows = [row for row in rows if row["name"] == match[1].strip()]
    if not rows:
        return None
    if {r["documentId"] for r in rows} != {s["documentId"] for s in sources.values()}:
        return None
    groups = {}
    for row in rows:
        groups.setdefault(row["name"], []).append(row)
    lines = ["**Reported figures**"]
    for name, items in groups.items():
        values = [f"{i['amount']} {i['currency']} [{i['sourceId']}]" for i in items]
        lines.append("- " + name.capitalize() + " — " + " · ".join(values))
    if mode in ("executive_summary", "report_generator"):
        lines.append(
            "\nOnly directly labelled figures could be verified. Qualitative conclusions are unavailable."
        )
    return result("\n".join(lines), sources, mode, rows)


def validate_output(raw, sources, mode):
    parsed = json.loads(raw)
    if (
        not isinstance(parsed, dict)
        or not isinstance(parsed.get("answer"), str)
        or not parsed["answer"].strip()
    ):
        raise ValueError("Invalid answer")
    answer = parsed["answer"].strip()
    ids = set(REF.findall(answer))
    if ids - sources.keys() or re.search(
        r"\[(?:S\d|source\b|page\b|\d+\])", REF.sub("", answer), re.IGNORECASE
    ):
        raise ValueError("Invalid citation")
    if not sources:
        return result(answer, {}, mode)
    if parsed.get("insufficient") or not ids:
        return result(INSUFFICIENT, {}, mode)
    if mode in ("company_comparison", "multi_document_comparison") and {
        sources[i]["namespace"] for i in ids
    } != {s["namespace"] for s in sources.values()}:
        return result(INSUFFICIENT, {}, mode)
    # Reject unreferenced figures and invented page labels even when other citations are valid.
    for line in answer.splitlines():
        clean = REF.sub("", line)
        cited = [sources[i] for i in REF.findall(line)]
        if re.search(r"\b(?:page|p\.)\s*\d", clean, re.IGNORECASE) or numbers(
            clean
        ) - numbers(" ".join(i["text"] for i in cited)):
            return result(INSUFFICIENT, {}, mode)
    insights = []
    for item in parsed.get("insights") or []:
        if not isinstance(item, dict):
            continue
        sid = item.get("sourceId")
        value = item.get("value")
        if (
            not isinstance(sid, str)
            or sid not in ids
            or type(value) not in (float, int)
            or not math.isfinite(value)
        ):
            continue
        source = sources[sid]
        text = source["text"].casefold()
        name, unit, period = [
            str(item.get(k) or "").strip() for k in ("name", "currency", "period")
        ]
        if not name or any(v.casefold() not in text for v in (name, unit, period)):
            continue
        if value not in [float(n) for n in numbers(text)]:
            continue
        insights.append(
            {
                "name": name,
                "value": value,
                "currency": unit,
                "period": period,
                "sourceId": sid,
                "filename": source["filename"],
                "page": source["page"],
            }
        )
    return result(answer, sources, mode, insights)


class RAGChatService:
    def __init__(self, provider="auto"):
        self.provider = provider

    async def get_answer(self, question, chat_history, namespaces, feature_mode):
        mode = feature_mode
        history = [
            {"role": h["role"], "content": h["content"][:600]}
            for h in chat_history[-8:]
            if h.get("role") in ("user", "assistant") and h.get("content")
        ]
        if mode == "General_Conversation":
            namespaces = []
        if not namespaces and (
            mode not in ("General_Conversation", "Smart_Chat")
            or re.search(
                r"\b(uploaded|my (?:file|document)|attached)\b", question, re.IGNORECASE
            )
        ):
            return result("Select a ready document to answer this question.", {}, mode)
        sources = {}
        if namespaces:
            emit(status="Retrieving document evidence")
            query = question or TASKS.get(mode, "")
            if mode in TASKS:
                query += " revenue profit assets liabilities cash flow"
            if re.search(
                r"\b(previous|that|it|this|which document|explain more)\b",
                question,
                re.IGNORECASE,
            ):
                query = (
                    next(
                        (
                            h["content"]
                            for h in reversed(history)
                            if h["role"] == "user"
                        ),
                        "",
                    )
                    + " "
                    + query
                )
            docs = await asyncio.to_thread(vector_store.search, query, namespaces)
            sources = evidence(docs)
            if not sources or (
                mode in ("company_comparison", "multi_document_comparison")
                and len({s["namespace"] for s in sources.values()})
                != len(set(namespaces))
            ):
                return result(INSUFFICIENT, {}, mode)
            if mode == "kpi_extraction" and not question:
                extracted = statement_result(sources, mode)
                if extracted:
                    return extracted
            calculations = calculate_from_sources(
                question, sources, available=mode == "financial_ratios"
            )
            if calculations is not None:
                if not calculations:
                    return result(INSUFFICIENT, {}, mode)
                lines = []
                for c in calculations:
                    inputs = ", ".join(f"{k} = {v}" for k, v in c["inputs"].items())
                    refs = " ".join("[" + i + "]" for i in c["sourceIds"])
                    lines.append(
                        f"**{c['metric'].replace('_', ' ').title()}** {format(c['result'], '.2f').rstrip('0').rstrip('.')} {c['unit']}\n\n{c['formula']} ({inputs} {c['currency'] or ''}) {refs}"
                    )
                return result(
                    "\n\n".join(lines), sources, mode, calculations=calculations
                )
            if re.search(r"\btotal debt\b", question, re.IGNORECASE) and not any(
                "debt" in s["text"].lower() for s in sources.values()
            ):
                return result(
                    "Total debt is missing from the retrieved evidence.", {}, mode
                )
        variables = {
            "history": history,
            "evidence": {
                i: {
                    k: v
                    for k, v in s.items()
                    if k in ("filename", "page", "sheet", "text")
                }
                for i, s in sources.items()
            },
            "question": question or TASKS.get(mode, ""),
        }
        provider = Provider(self.provider, mode)
        # Never display unvalidated document claims as streaming deltas.
        raw = (
            await provider.ainvoke(variables)
            if sources
            else await generate(provider, variables)
        )
        validated = validate_output(raw, sources, mode)
        if (
            sources
            and not validated["citations"]
            and question
            and mode in ("Smart_Chat", "Document_Analysis", "Analytical_Insights")
        ):
            return statement_result(sources, mode, question) or validated
        if (
            not validated["citations"]
            and not question
            and mode
            in (
                "executive_summary",
                "report_generator",
                "multi_document_comparison",
                "company_comparison",
            )
        ):
            return statement_result(sources, mode) or validated
        return validated
