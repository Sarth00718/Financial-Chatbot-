from typing import List, Dict
import asyncio
import json
from app.services.rag.stream import generate, emit
from langchain_core.prompts import PromptTemplate
from langchain_core.output_parsers import StrOutputParser

from app.services.rag.core import RAGCore
from app.services.financial.evidence import calculate_from_sources
from app.core.settings import settings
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

    def __init__(self, provider: str = "auto"):
        super().__init__()
        self.provider = provider
        if provider == "groq" and self.groq_llm:
            self.llm = self.groq_llm
            self.gemini_llm = None
        elif provider == "gemini" and self.gemini_llm:
            self.llm = self.gemini_llm

    async def _classify_intent(
        self, question: str, chat_history: List[Dict[str, str]] = None, has_docs: bool = False
    ) -> dict:
        recent_history = self._format_chat_history((chat_history or [])[-4:])
        raw_answer = await self._invoke_llm(
            INTENT_CLASSIFICATION_PROMPT,
            {
                "question": question,
                "chat_history": recent_history,
                "has_documents": "Yes" if has_docs else "No",
            },
            stream_output=False,
        )
        parsed = self._parse_json_output(raw_answer)
        if isinstance(parsed, dict) and "intent" in parsed:
            return parsed
        return {
            "intent": "document_question" if has_docs else "general_conversation",
            "requires_document_context": bool(has_docs),
        }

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
        intent_data = await self._classify_intent(
            question, chat_history=chat_history, has_docs=bool(namespaces)
        )
        intent = intent_data.get("intent", "general_conversation")
        requires_rag = intent_data.get("requires_document_context", True)

        print(f"  [INTENT] {intent} (Requires RAG: {requires_rag})")

        # Route Enterprise Intents directly when documents are available
        if intent in ENTERPRISE_PROMPTS and namespaces:
            return await self.enterprise_analysis(intent, question, chat_history, namespaces)

        # Route Non-RAG Intents when no documents are selected, or for pure greetings / explicit educational concepts
        greetings = {"hi", "hello", "hey", "thanks", "thank you", "bye", "ok", "okay"}
        is_greeting = question.strip().lower().rstrip("!.?") in greetings
        if not requires_rag and (not namespaces or is_greeting):
            if intent == "general_finance":
                return await self.general_finance(question, chat_history)
            if intent == "financial_template":
                return await self.financial_template(question, chat_history)
            return await self.general_conversation(question, chat_history)

        # Document-grounded Smart Chat Q&A
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces, k=settings.TOP_K_RESULTS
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
        if not namespaces:
            return {
                "answer": "Please select or upload at least one document to use Document Analysis mode.",
                "citations": [],
            }
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces, k=max(settings.TOP_K_RESULTS, 8)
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
        if not namespaces:
            return {
                "answer": "Please select or upload at least one document to use Analytical Insights mode.",
                "citations": [],
            }
        search_query = await self._rewrite_followup_query(question, chat_history)
        relevant_docs, context, error_resp = self._get_document_context(
            search_query, namespaces, k=max(settings.TOP_K_RESULTS, 8)
        )
        if error_resp:
            return error_resp

        sources = {
            f"S{idx + 1}": {
                "sourceId": f"S{idx + 1}",
                "documentId": (d.metadata or {}).get("document_id", ""),
                "filename": (d.metadata or {}).get("filename", ""),
                "page": str((d.metadata or {}).get("page", "N/A")),
                "text": d.page_content or "",
            }
            for idx, d in enumerate(relevant_docs)
        }
        calc_results = calculate_from_sources(question, sources, available=True)
        verified_calculations = (
            json.dumps(calc_results, indent=2)
            if isinstance(calc_results, list) and calc_results
            else "None computed deterministically from explicitly labeled lines."
        )

        history = self._format_chat_history(chat_history)
        return await self._run_rag_chain(
            ANALYTICAL_INSIGHTS_PROMPT,
            {
                "context": context,
                "chat_history": history,
                "question": question,
                "verified_calculations": verified_calculations,
            },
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
            "context": context,
            "question": effective_question,
            "analysis_type": analysis_type,
        }
        if analysis_type == "explain_mode":
            variables["chat_history"] = self._format_chat_history(chat_history)

        result = await self._run_rag_chain(prompt_template, variables, relevant_docs, strict_json=True)
        result["metadata"] = {
            "analysisType": analysis_type,
            "documentsAnalyzed": len(namespaces),
            "chunksRetrieved": len(relevant_docs),
        }
        result["analysisType"] = analysis_type
        return result

    async def enterprise_charts(self, analysis_type: str, question: str, chat_history: List[Dict[str, str]], namespaces: List[str]) -> Dict:
        from app.core.prompts import ENTERPRISE_CHARTS_PROMPT
        if not namespaces:
            return {"analysisType": analysis_type, "visualizations": [], "metadata": {"error": "no_documents"}, "citations": []}

        effective_question = question.strip() or "Generate visualization payloads for this analysis."
        relevant_docs, context, error_resp = self._get_document_context(effective_question, namespaces)
        if error_resp:
            return {"analysisType": analysis_type, "visualizations": [], "metadata": error_resp, "citations": []}

        variables = {
            "context": context,
            "question": effective_question,
            "analysis_type": analysis_type,
        }
        if analysis_type == "explain_mode":
            variables["chat_history"] = self._format_chat_history(chat_history)

        result = await self._run_rag_chain(ENTERPRISE_CHARTS_PROMPT, variables, relevant_docs, strict_json=True)
        return {
            "analysisType": analysis_type,
            "visualizations": result.get("visualizations", []),
            "metadata": result.get("metadata", {}),
            "citations": result.get("citations", []),
        }

    async def _run_non_rag(self, prompt_template: str, question: str, chat_history: List[Dict[str, str]]) -> Dict:
        history = self._format_chat_history(chat_history)
        raw_answer = await self._invoke_llm(
            prompt_template, {"chat_history": history, "question": question}, stream_output=True
        )

        parsed = self._parse_json_output(raw_answer)
        if isinstance(parsed, dict):
            return {
                "answer": parsed.get("answer", raw_answer),
                "citations": [],
                "documents": parsed.get("documents", {}),
                "insights": parsed.get("insights", {}),
                "general": parsed.get("general", {}),
                "visualizations": parsed.get("visualizations", []),
            }

        return {
            "answer": raw_answer,
            "citations": [],
            "documents": {},
            "insights": {},
            "general": {},
            "visualizations": [],
        }

    def _filter_general_history(self, chat_history: List[Dict[str, str]]) -> List[Dict[str, str]]:
        """Exclude document-derived turns from General_Conversation history."""
        import re

        doc_marker = re.compile(r"\[(?:Page|Sheet)\b", re.IGNORECASE)
        filtered = []
        for msg in chat_history or []:
            content = msg.get("content", "")
            if doc_marker.search(content):
                continue
            filtered.append(msg)
        return filtered

    def _asks_about_uploaded_docs(self, question: str) -> bool:
        import re

        return bool(
            re.search(
                r"\b(uploaded|attached|this|my)\s+(document|documents|file|files|pdf|report|statement|excel|spreadsheet)\b",
                question or "",
                re.IGNORECASE,
            )
        )

    async def general_conversation(self, question: str, chat_history: List[Dict[str, str]]) -> Dict:
        print("\n[MODE] General Conversation Mode")
        if self._asks_about_uploaded_docs(question):
            return {
                "answer": (
                    "General Conversation mode does not search uploaded documents. "
                    "Switch to **Smart Chat**, **Document Analysis**, or **Analytical Insights** "
                    "and select your document to ask questions about your files."
                ),
                "citations": [],
                "documents": {},
                "insights": {},
                "general": {},
                "visualizations": [],
            }
        clean_history = self._filter_general_history(chat_history)
        return await self._run_non_rag(GENERAL_CONVERSATION_PROMPT, question, clean_history)

    async def general_finance(self, question: str, chat_history: List[Dict[str, str]]) -> Dict:
        print("\n[MODE] General Finance Mode")
        return await self._run_non_rag(GENERAL_FINANCE_PROMPT, question, chat_history)

    async def financial_template(self, question: str, chat_history: List[Dict[str, str]]) -> Dict:
        print("\n[MODE] Financial Template Mode")
        return await self._run_non_rag(FINANCIAL_TEMPLATE_PROMPT, question, chat_history)

    async def get_answer(self, question: str, chat_history: List[Dict[str, str]], namespaces: List[str], feature_mode: str) -> Dict:
        print(f"\n{'='*60}")
        print(f"[QUERY] New Request")
        print(f"  Mode: {feature_mode}")

        print(f"  Documents: {len(namespaces)}")
        print(f"{'='*60}")

        try:
            if feature_mode in ENTERPRISE_PROMPTS:
                result = await self.enterprise_analysis(feature_mode, question, chat_history, namespaces)
            elif feature_mode == "Smart_Chat":
                result = await self.smart_chat(question, chat_history, namespaces)
            elif feature_mode == "Document_Analysis":
                result = await self.document_analysis(question, chat_history, namespaces)
            elif feature_mode == "Analytical_Insights":
                result = await self.analytical_insights(question, chat_history, namespaces)
            elif feature_mode == "General_Conversation":
                result = await self.general_conversation(question, chat_history)
            else:
                print(f"[WARNING] Unknown mode '{feature_mode}', using Smart Chat")
                result = await self.smart_chat(question, chat_history, namespaces)

            print(f"\n{'='*60}")
            print(f"[OK] Query completed successfully")
            print(f"{'='*60}\n")
            return result

        except Exception as exc:
            raise RuntimeError("AI response unavailable") from exc


chat_service = RAGChatService()
