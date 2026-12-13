import asyncio
import json
from langchain_core.prompts import PromptTemplate
from langchain_core.output_parsers import StrOutputParser

from app.services.rag.core import RAGCore
from app.core.prompts import (
    SMART_CHAT_PROMPT,
    DOCUMENT_ANALYSIS_PROMPT,
    ANALYTICAL_INSIGHTS_PROMPT,
    GENERAL_CONVERSATION_PROMPT,
    INTENT_CLASSIFICATION_PROMPT,
    GENERAL_FINANCE_PROMPT,
    FINANCIAL_TEMPLATE_PROMPT,
    ENTERPRISE_PROMPTS
)

class RAGChatService(RAGCore):
    """
    RAG Service for standard chat, routing, and enterprise analysis.
    """

    async def _classify_intent(self, question: str) -> dict:
        raw_answer = await self._invoke_llm(
            INTENT_CLASSIFICATION_PROMPT, {"question": question}, stream_output=False
        )
        parsed = self._parse_json_output(raw_answer)
        if isinstance(parsed, dict) and "intent" in parsed:
            return parsed
        return {"intent": "general_conversation", "requires_document_context": False}

    async def _rewrite_followup_query(
        self, question: str, chat_history: List[Dict[str, str]]
    ) -> str:
        """Rewrite contextual follow-up questions into standalone FAISS retrieval queries."""
        base_query = self._retrieval_query(question)
        if not chat_history:
            return base_query

        q_lower = (question or "").strip().lower()
        words = q_lower.split()
        followup_markers = {
            "it", "its", "this", "that", "these", "those", "them", "they",
            "more", "why", "how", "compare", "example", "examples",
            "explain", "elaborate", "details", "detail", "above", "previous",
            "same", "else", "continue", "further", "clarify", "summarize",
        }
        is_followup = len(words) <= 8 or any(w.strip("?!.,") in followup_markers for w in words)
        if not is_followup:
            return base_query

        recent = chat_history[-6:]
        history_text = self._format_chat_history(recent)
        rewrite_prompt = (
            "Rewrite the follow-up question into a concise standalone search query for retrieving "
            "relevant passages from financial documents. Resolve all pronouns and implicit references "
            "using the conversation history. Return ONLY the rewritten search query, with no quotes or explanation.\n\n"
            "Conversation history:\n{chat_history}\n\n"
            "Follow-up question: {question}\n\n"
            "Standalone search query:"
        )
        try:
            emit(status="Understanding follow-up context")
            rewritten = await self._invoke_llm(
                rewrite_prompt,
                {"chat_history": history_text, "question": question},
                stream_output=False,
            )
            cleaned = (rewritten or "").strip().strip('"').strip("'")
            if cleaned and len(cleaned) <= 300:
                print(f"  [REWRITE] '{question}' -> '{cleaned}'")
                return cleaned
        except Exception as e:
            print(f"[WARNING] Query rewrite failed ({type(e).__name__}); using fallback")

        last_user = next(
            (m.get("content", "") for m in reversed(recent) if m.get("role") == "user" and m.get("content")),
            "",
        )
        return f"{last_user} {question}".strip() if last_user else base_query

    def _retrieval_query(self, question: str) -> str:
        """Expand generic/mode-name queries so FAISS retrieves representative document chunks."""
        q = (question or "").strip().lower()
        generic_terms = {
            "smart chat", "document analysis", "analytical insights",
            "summary", "summery", "summarize", "overview", "insights", "analyze", "explain",
        }
        if any(t in q for t in generic_terms) or len(q.split()) <= 2:
            return f"{question} summary overview key findings financial details introduction"
        return question

    async def smart_chat(self, question: str, chat_history: List[Dict[str, str]], namespaces: List[str]) -> Dict:
        print("\n[MODE] Smart Chat Mode -> Intent Classification")
        emit(status="Interpreting your question")
        intent_data = await self._classify_intent(question)
        intent = intent_data.get("intent", "general_conversation")
        requires_rag = intent_data.get("requires_document_context", True)

        print(f"  [INTENT] {intent} (Requires RAG: {requires_rag})")

        # Route Enterprise Intents directly
        if intent in ENTERPRISE_PROMPTS:
            return await self.enterprise_analysis(intent, question, chat_history, namespaces)

        # Route Non-RAG Intents only when no documents are selected (or for pure greetings)
        greetings = {"hi", "hello", "hey", "thanks", "thank you", "bye", "ok", "okay"}
        is_greeting = question.strip().lower().rstrip("!.?") in greetings
        if not requires_rag and (not namespaces or is_greeting):
            if intent == "general_finance":
                return await self.general_finance(question, chat_history)
            if intent == "financial_template":
                return await self.financial_template(question, chat_history)
            return await self.general_conversation(question, chat_history)

        # Fallback to standard Smart Chat Document Q&A
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces
        )
        if error_resp:
            return error_resp

        history = self._format_chat_history(chat_history)
        return await self._run_rag_chain(
            SMART_CHAT_PROMPT,
            {"context": context, "chat_history": history, "question": question},
            relevant_docs,
        )

    async def document_analysis(self, question: str, chat_history: List[Dict[str, str]], namespaces: List[str]) -> Dict:
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces
        )
        if error_resp:
            return error_resp

        history = self._format_chat_history(chat_history)
        return await self._run_rag_chain(
            DOCUMENT_ANALYSIS_PROMPT,
            {"context": context, "chat_history": history, "question": question},
            relevant_docs,
        )

    async def analytical_insights(self, question: str, chat_history: List[Dict[str, str]], namespaces: List[str]) -> Dict:
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces
        )
        if error_resp:
            return error_resp

        history = self._format_chat_history(chat_history)
        return await self._run_rag_chain(
            ANALYTICAL_INSIGHTS_PROMPT,
            {"context": context, "chat_history": history, "question": question},
            relevant_docs,
        )

    async def enterprise_analysis(self, analysis_type: str, question: str, chat_history: List[Dict[str, str]], namespaces: List[str]) -> Dict:
        print(f"\n[MODE] Enterprise Analysis: {analysis_type}")

        default_questions = {
            "executive_summary": "Provide a comprehensive executive summary of the financial documents.",
            "financial_ratios": "Calculate and interpret all available financial ratios.",
            "swot_analysis": "Perform a complete SWOT analysis based on the documents.",
            "risk_analysis": "Identify and assess all financial and operational risks.",
            "company_comparison": "Compare financial performance across companies or periods in the documents.",
            "multi_document_comparison": "Compare data across all uploaded documents and highlight discrepancies.",
            "kpi_extraction": "Extract all key financial KPIs from the documents.",
            "explain_mode": question or "Explain the key financial concepts in these documents.",
            "trend_analysis": "Analyze financial trends across all available time periods.",
            "report_generator": "Generate a comprehensive financial analysis report.",
        }

        effective_question = question.strip() or default_questions.get(
            analysis_type, "Analyze the uploaded financial documents."
        )

        retrieval_queries = {
            "executive_summary": "revenue profit income assets liabilities cash flow overview summary",
            "financial_ratios": "revenue gross profit operating income net income assets liabilities equity margins",
            "swot_analysis": "strengths weaknesses opportunities threats competitive advantage risk strategy",
            "risk_analysis": "risk uncertainty volatility debt compliance regulatory market credit liquidity",
            "company_comparison": "revenue profit comparison segment performance year over year",
            "multi_document_comparison": "revenue income assets comparison period financial data",
            "kpi_extraction": "revenue EBITDA EPS margin ROE ROA cash flow KPI metric",
            "trend_analysis": "quarterly annual revenue income trend growth decline period",
            "report_generator": "financial performance revenue income balance sheet cash flow",
        }

        search_query = retrieval_queries.get(analysis_type, effective_question)
        relevant_docs, context, error_resp = self._get_document_context(search_query, namespaces)
        if error_resp:
            error_resp["metadata"] = {"analysisType": analysis_type}
            return error_resp

        prompt_template = ENTERPRISE_PROMPTS[analysis_type]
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
