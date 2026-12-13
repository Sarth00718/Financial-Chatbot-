import asyncio
import json
from unittest.mock import patch
from langchain_core.documents import Document

from app.services.rag.chat_workflow import RAGChatService


def test_ten_consecutive_followup_questions_keep_document_context():
    service = RAGChatService()
    sample_docs = [
        Document(
            page_content="FY2025 Revenue was $120M (+20% YoY) and Net Profit was $18M (15% margin). Operating expenses rose due to R&D expansion.",
            metadata={"page": 1, "filename": "annual_report.pdf", "vector_namespace": "doc-test-1", "type": "text"},
        )
    ]

    questions = [
        "Summarize the annual report",
        "What was the revenue?",
        "explain more",
        "why?",
        "compare them",
        "give examples",
        "What is the net profit margin?",
        "How did operating expenses change?",
        "What drove that increase?",
        "Give a final takeaway",
    ]

    retrieval_calls = []

    def fake_search(query, namespaces, k=5):
        retrieval_calls.append((query, list(namespaces)))
        return sample_docs

    async def fake_invoke(prompt_template, variables, stream_output=False):
        if "Standalone search query:" in prompt_template:
            return f"annual report FY2025 revenue profit operating expenses {variables.get('question', '')}"
        if "INTENT" in prompt_template or "intent" in prompt_template:
            return json.dumps({"intent": "document_qa", "requires_document_context": True})
        return json.dumps({
            "answer": f"Grounded answer for: {variables.get('question')} [Page 1]",
            "documents": {"referenced_documents": ["annual_report.pdf"], "pages_used": ["1"], "matching_text": [], "confidence_score": "High"},
            "insights": {"executive_summary": "FY2025 growth", "key_findings": ["Revenue $120M"]},
            "general": {},
            "visualizations": [],
        })

    async def run_all():
        history = []
        with patch("app.services.rag.core.vector_store.search", side_effect=fake_search), \
             patch.object(service, "_invoke_llm", side_effect=fake_invoke):
            for idx, q in enumerate(questions):
                mode = "Smart_Chat" if idx < 6 else ("Document_Analysis" if idx < 8 else "Analytical_Insights")
                res = await service.get_answer(
                    question=q,
                    chat_history=list(history),
                    namespaces=["doc-test-1"],
                    feature_mode=mode,
                )
                assert res["citations"], f"Missing citations on turn {idx + 1}: {q}"
                assert "annual_report.pdf" == res["citations"][0]["filename"]
                history.append({"role": "user", "content": q})
                history.append({"role": "assistant", "content": res["answer"]})

    asyncio.run(run_all())
    assert len(retrieval_calls) == 10
    assert all(ns == ["doc-test-1"] for _, ns in retrieval_calls)
