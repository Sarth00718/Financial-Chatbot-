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


def test_modes_have_distinct_routing_and_general_skips_rag():
    service = RAGChatService()

    async def fake_invoke(prompt_template, variables, stream_output=False):
        if "VERIFIED DETERMINISTIC CALCULATIONS" in prompt_template:
            assert "current_ratio" in variables.get("verified_calculations", "")
        if "### CONVERSATION HISTORY ###" in prompt_template:
            assert "[Page 1]" not in variables.get("chat_history", "")
        return json.dumps({"answer": "Mode response", "visualizations": []})

    sample_docs = [
        Document(
            page_content="Current assets: 40\nCurrent liabilities: 20",
            metadata={"page": 1, "document_id": "d1", "filename": "balance.pdf", "vector_namespace": "doc-1"},
        )
    ]

    async def run_modes():
        with patch("app.services.rag.core.vector_store.search", return_value=sample_docs) as mocked_search, \
             patch.object(service, "_invoke_llm", side_effect=fake_invoke):
            # Document_Analysis & Analytical_Insights require documents
            no_doc_da = await service.get_answer("Analyze", [], [], "Document_Analysis")
            assert "select or upload" in no_doc_da["answer"].lower()
            no_doc_ai = await service.get_answer("Insights", [], [], "Analytical_Insights")
            assert "select or upload" in no_doc_ai["answer"].lower()

            # Analytical_Insights computes deterministic ratios and passes them to the prompt
            ai_res = await service.get_answer("Compute current ratio", [], ["doc-1"], "Analytical_Insights")
            assert ai_res["citations"]

            # General_Conversation never calls vector_store.search even if namespaces are passed
            calls_before = mocked_search.call_count
            gen_res = await service.get_answer(
                "What is EBITDA?",
                [{"role": "assistant", "content": "Revenue was $120M [Page 1]."}],
                ["doc-1"],
                "General_Conversation",
            )
            assert gen_res["citations"] == []
            assert mocked_search.call_count == calls_before

            # General_Conversation guides user when asking about uploaded files
            guide_res = await service.get_answer("Summarize my uploaded document", [], ["doc-1"], "General_Conversation")
            assert "Smart Chat" in guide_res["answer"]
            assert mocked_search.call_count == calls_before

    asyncio.run(run_modes())


def test_broad_overview_fallback_index_error_and_response_cleaning():
    service = RAGChatService()
    rep_docs = [
        Document(
            page_content="Revenue grew 25% to $100M. Formula: $$Growth = \\frac{100 - 80}{80}$$.",
            metadata={"page": 1, "filename": "report.pdf", "vector_namespace": "doc-rep", "type": "text"},
        )
    ]

    # 1. Broad/misspelled query falls back to representative chunks when similarity search returns []
    with patch("app.services.rag.core.vector_store.search", return_value=[]), \
         patch("app.services.rag.core.vector_store.get_representative_chunks", return_value=rep_docs) as rep_mock:
        docs, ctx, err = service._get_document_context("smart chat summery", ["doc-rep"])
        assert err is None
        assert len(docs) == 1
        assert rep_mock.called

    # 2. Missing index is distinguished from missing information
    with patch("app.services.rag.core.vector_store.search", return_value=[]), \
         patch("app.services.rag.core.vector_store.get_representative_chunks", return_value=[]), \
         patch("app.services.rag.core.vector_store.has_available_index", return_value=False):
        docs, ctx, err = service._get_document_context("revenue", ["doc-missing"])
        assert err is not None
        assert "index is unavailable" in err["answer"].lower()

    # 3. Clean stray JSON/empty arrays without harming Markdown or math
    dirty = "Revenue is **$100M** [Page 1].\n\n$$Growth = \\frac{100 - 80}{80}$$\n\nVisualizations: []\n\"insights\": []"
    cleaned = service._clean_answer_text(dirty)
    assert "Visualizations" not in cleaned
    assert "\"insights\"" not in cleaned
    assert "$$Growth = \\frac{100 - 80}{80}$$" in cleaned


