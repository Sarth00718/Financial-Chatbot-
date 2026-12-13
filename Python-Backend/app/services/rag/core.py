from functools import lru_cache
from typing import Any, List, Dict, Optional, Union
import json
from pydantic import BaseModel, Field
from openai import AsyncOpenAI
from app.core.prompts import TASKS
from app.services.rag.stream import generate, emit
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI
from langchain_core.prompts import PromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.documents import Document

from app.core.settings import settings
from app.services.vector_store import vector_store

SYSTEM = (
    "You are FinChat AI, a financial document analyst and educator. Answer directly and briefly. "
    "Use only the supplied sources for document questions."
)


@lru_cache(maxsize=2)
def client(provider):
    if provider == "groq":
        key, url = settings.GROQ_API_KEY, "https://api.groq.com/openai/v1"
    else:
        key, url = (
            settings.GEMINI_API_KEY,
            "https://generativelanguage.googleapis.com/v1beta/openai/",
        )
    return AsyncOpenAI(
        api_key=key, base_url=url, timeout=settings.LLM_TIMEOUT, max_retries=0
    )


def messages(mode, variables):
    task = TASKS.get(mode, "Answer the current financial question.")
    if mode == "Analytical_Insights":
        task = "Identify financial metrics, trends and anomalies."
    return [
        {"role": "system", "content": SYSTEM + "\n" + task},
        {"role": "user", "content": json.dumps(variables, ensure_ascii=False)},
    ]


class Provider:
    def __init__(self, provider, mode):
        self.name = settings.DEFAULT_PROVIDER if provider == "auto" else provider
        self.mode = mode

    async def astream(self, variables):
        model = models().get(self.name)
        if not model:
            raise ValueError("Provider unavailable")
        response = await client(self.name).chat.completions.create(
            model=model,
            messages=messages(self.mode, variables),
            temperature=settings.LLM_TEMPERATURE,
            max_tokens=settings.LLM_MAX_TOKENS,
            response_format={"type": "json_object"},
            stream=True,
        )
        async for chunk in response:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                yield delta


def models():
    return {
        name: model
        for name, model, key in [
            ("groq", settings.LLM_MODEL, settings.GROQ_API_KEY),
            ("gemini", settings.GEMINI_MODEL, settings.GEMINI_API_KEY),
        ]
        if key and model
    }


class StructuredLLMResponse(BaseModel):
    answer: str = ""
    analysisType: Optional[str] = None
    documents: Dict[str, Any] = Field(default_factory=dict)
    insights: Union[List[Any], Dict[str, Any]] = Field(default_factory=list)
    general: Dict[str, Any] = Field(default_factory=dict)
    visualizations: List[Dict[str, Any]] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class RAGCore:
    """
    Base RAG Core providing LLM initialization, context retrieval, and shared utilities.
    Uses Gemini as the primary LLM with Groq as a fallback provider.
    """

    def __init__(self):
        self.groq_llm = ChatGroq(
            model=settings.LLM_MODEL,
            temperature=settings.LLM_TEMPERATURE,
            max_tokens=4000,
            timeout=settings.LLM_TIMEOUT,
            api_key=settings.GROQ_API_KEY,
        )

        self.gemini_llm = None
        if settings.GEMINI_API_KEY:
            try:
                self.gemini_llm = ChatOpenAI(
                    model=settings.GEMINI_MODEL,
                    api_key=settings.GEMINI_API_KEY,
                    base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
                    temperature=settings.LLM_TEMPERATURE,
                    timeout=settings.LLM_TIMEOUT,
                )
                print(f"[LLM] Primary: Gemini ({settings.GEMINI_MODEL}) | Fallback: Groq ({settings.LLM_MODEL})")
            except Exception as e:
                print(f"[WARNING] Failed to setup Gemini LLM: {e}. Defaulting to Groq.")
                self.gemini_llm = None

        # Primary reference for LangChain standard calls
        self.llm = self.gemini_llm if self.gemini_llm else self.groq_llm

    def _format_documents(self, docs: List[Document]) -> str:
        if not docs:
            return "No relevant context was found in the uploaded documents."

        import re

        error_patterns = [
            "does not support image input",
            "vision model not available",
            "vision model unavailable",
            "image could not be processed",
            "cannot read",
            "[VISION]",
            "[WARNING]",
            "[ERROR]",
        ]
        error_re = re.compile("|".join(error_patterns), re.IGNORECASE)

        parts = []
        for doc in docs:
            content = (doc.page_content or "").strip()
            if len(content) < 20 and error_re.search(content):
                continue

            meta = doc.metadata or {}
            page = meta.get("page", "N/A")
            dtype = meta.get("type", "text")
            src = meta.get("source", "")
            filename = meta.get("filename", "")
            doc_identifier = f"Document: {filename}" if filename else "Document"

            if dtype == "image":
                header = f"[{doc_identifier} | Page {page} — Chart/Image Description]"
            elif dtype == "scanned_page":
                header = f"[{doc_identifier} | Page {page} — Scanned Page (Vision-extracted)]"
            elif "table" in src.lower() or "[TABLE" in content:
                header = f"[{doc_identifier} | Page {page} — Table Extraction]"
            else:
                header = f"[{doc_identifier} | Page {page}]"

            parts.append(f"{header}\n{content}")

        if not parts:
            return "No relevant context was found in the uploaded documents."
        return "\n\n---\n\n".join(parts)

    def _build_citations(self, docs: List[Document]) -> List[Dict]:
        citations = []
        seen = set()

        for doc in docs:
            meta = doc.metadata or {}
            page = str(meta.get("page", "N/A"))
            source = meta.get("source", "")
            dtype = meta.get("type", "text")
            namespace = meta.get("namespace") or meta.get("vector_namespace", "")
            document_id = str(meta.get("document_id", ""))
            key = (page, source, namespace, meta.get("sheet"))

            if key in seen:
                continue
            seen.add(key)

            content = doc.page_content or ""
            snippet = content[:300] + "..." if len(content) > 300 else content

            filename = meta.get("filename", "")

            citations.append(
                {
                    "sourceId": f"S{len(citations) + 1}",
                    "documentId": document_id,
                    "page": page,
                    "source": source,
                    "type": dtype,
                    "snippet": snippet,
                    "namespace": namespace,
                    "filename": filename,
                    "sheet": meta.get("sheet", ""),
                }
            )

        return citations

    def _format_chat_history(self, chat_history: List[Dict[str, str]]) -> str:
        if not chat_history:
            return "No previous conversation."

        return "\n".join(
            [
                f"{msg.get('role', 'unknown').capitalize()}: {msg.get('content', '')}"
                for msg in chat_history
            ]
        )

    def _clean_json_text(self, text: str) -> str:
        if not isinstance(text, str):
            return text
        cleaned = text.strip()
        if cleaned.startswith("```json"):
            cleaned = cleaned[7:].strip()
        if cleaned.startswith("```"):
            cleaned = cleaned[3:].strip()
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
        return cleaned

    def _extract_json_segment(self, text: str):
        if not isinstance(text, str):
            return None
        cleaned = text.strip()
        braces = ["{", "["]
        for start in range(len(cleaned)):
            if cleaned[start] not in braces:
                continue
            segment = self._extract_balanced_segment(cleaned, start)
            if not segment:
                continue
            try:
                return json.loads(segment)
            except Exception:
                continue
        return None

    def _extract_balanced_segment(self, text: str, start_index: int):
        open_char = text[start_index]
        close_char = "}" if open_char == "{" else "]"
        stack = []
        in_string = False
        escape = False

        for i in range(start_index, len(text)):
            char = text[i]
            if escape:
                escape = False
                continue
            if char == "\\":
                escape = True
                continue
            if char == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if char == open_char:
                stack.append(close_char)
            elif char == close_char:
                if not stack:
                    return None
                stack.pop()
                if not stack:
                    return text[start_index : i + 1]
        return None

    def _parse_json_output(self, raw_answer: str):
        cleaned = self._clean_json_text(raw_answer)
        try:
            return json.loads(cleaned)
        except Exception:
            pass

        segment = self._extract_json_segment(cleaned)
        if segment is not None:
            return segment

        return None

    def _expand_query(self, query: str) -> str:
        stop_words = {
            "what",
            "is",
            "are",
            "the",
            "a",
            "an",
            "of",
            "in",
            "on",
            "for",
            "to",
            "with",
            "about",
            "describe",
            "summarize",
            "list",
            "show",
            "give",
            "me",
            "how",
            "why",
            "where",
            "when",
            "who",
            "please",
            "can",
            "you",
            "tell",
            "explain",
            "info",
            "information",
            "find",
            "document",
            "documents",
            "pdf",
            "file",
            "files",
            "uploaded",
        }
        words = [w for w in query.lower().split() if w.strip() and w not in stop_words]
        if words:
            return " ".join(words)
        return query

    def _retrieve_context(self, question: str, namespaces: List[str], k: int = None) -> List[Document]:
        if not namespaces:
            return []

        top_k = k or settings.TOP_K_RESULTS
        emit(status="Searching your documents")
        results = vector_store.search(
            query=question, namespaces=namespaces, k=top_k
        )

        if not results:
            expanded = self._expand_query(question)
            if expanded != question:
                print("[SEARCH] Retrying expanded query")
                results = vector_store.search(
                    query=expanded, namespaces=namespaces, k=top_k
                )

        if not results:
            print("[SEARCH] Falling back to representative document chunks")
            results = vector_store.get_representative_chunks(namespaces, k=top_k)

        print(f"[OK] Retrieved {len(results)} relevant chunks")

        for doc in results:
            if doc.metadata is None:
                doc.metadata = {}
            if "namespace" not in doc.metadata:
                doc.metadata["namespace"] = doc.metadata.get("vector_namespace", "")

        return results

    def _get_document_context(self, question: str, namespaces: List[str], k: int = None) -> tuple[List[Document], str, dict]:
        """
        Standardizes document retrieval and formatting.
        Returns: (relevant_docs, context_string, error_dict_if_any)
        """
        if not namespaces:
            return [], "", {
                "answer": "Please upload a document to analyze.",
                "citations": []
            }

        relevant_docs = self._retrieve_context(question, namespaces, k=k)

        if not relevant_docs:
            if not vector_store.has_available_index(namespaces):
                return [], "", {
                    "answer": "The selected document index is unavailable or still processing. Please retry processing in the Document Library.",
                    "citations": []
                }
            return [], "", {
                "answer": "I searched the selected document(s) but could not find information about that topic.",
                "citations": []
            }

        context = self._format_documents(relevant_docs)
        emit(status="Retrieved document context")
        return relevant_docs, context, None

    def _extract_answer_from_raw(self, raw_text: str) -> str:
        if not raw_text or not isinstance(raw_text, str):
            return ""
        stripped = raw_text.strip()
        ans_key = '"answer":'
        idx = stripped.find(ans_key)
        if idx != -1:
            after_colon = stripped.find('"', idx + len(ans_key))
            if after_colon != -1:
                i = after_colon + 1
                escaped = False
                while i < len(stripped):
                    ch = stripped[i]
                    if escaped:
                        escaped = False
                        i += 1
                        continue
                    if ch == "\\":
                        escaped = True
                        i += 1
                        continue
                    if ch == '"':
                        # Lookahead to verify if this quote actually closes the string
                        lookahead = stripped[i+1:].lstrip()
                        is_closing = False
                        if lookahead.startswith(',') or lookahead.startswith('}'):
                            if lookahead.startswith(','):
                                after_comma = lookahead[1:].lstrip()
                                if after_comma.startswith('"'):
                                    is_closing = True
                            elif lookahead.startswith('}'):
                                after_brace = lookahead[1:].lstrip()
                                if not after_brace or after_brace.startswith(',') or after_brace.startswith(']'):
                                    is_closing = True
                        if is_closing:
                            break
                    i += 1
                raw = stripped[after_colon + 1 : i]
                raw = (
                    raw.replace("\\n", "\n")
                    .replace("\\t", "\t")
                    .replace('\\"', '"')
                    .replace("\\\\", "\\")
                )
                return raw.strip()
        if not stripped.startswith("{"):
            return stripped
        return ""

    def _clean_answer_text(self, text: str) -> str:
        if not text or not isinstance(text, str):
            return text or ""
        import re

        text = re.sub(
            r'^[\s,]*"(?:insights|general|visualizations|documents|metadata|citations|analysisType)"\s*:\s*',
            "",
            text,
        )
        text = re.sub(
            r'(?mi)^(?:"?(?:visualizations|insights|documents|general|metadata|citations|sources)"?\s*:?\s*(?:\[\s*\]|\{\s*\})),?\s*$',
            "",
            text,
        )
        text = re.sub(r"[\s,]*[\}]+\s*$", "", text)
        text = re.sub(r"\n[\s,]*[\}]+", "", text)
        text = re.sub(
            r"(?:\n|^)#{0,6}\s*\*{0,2}(?:Visualizations|Insights|Sources)\*{0,2}\s*:?\s*\n+(?:\s*[-*]\s*)?\[\s*\]\s*$",
            "",
            text,
            flags=re.IGNORECASE,
        )
        text = re.sub(r"\n{3,}", "\n\n", text)
        return text.strip()

    def _filter_real_visualizations(self, vizs) -> list:
        if not isinstance(vizs, list):
            return []
        import re

        placeholder_pattern = re.compile(
            r"^(year|item\s*\d+|label\d*|value|series|data|category\s*\d*)$",
            re.IGNORECASE,
        )
        real = []
        for v in vizs:
            if not isinstance(v, dict):
                continue
            if not str(v.get("title") or "").strip():
                continue
            xaxis = v.get("xAxis", [])
            if not isinstance(xaxis, list) or not xaxis:
                continue
            non_placeholder = [
                x for x in xaxis if not placeholder_pattern.match(str(x).strip())
            ]
            if not non_placeholder:
                continue
            series = v.get("series", [])
            if not isinstance(series, list) or not series:
                continue
            valid_series = []
            for s in series:
                if not isinstance(s, dict):
                    continue
                data = s.get("data", [])
                if isinstance(data, list) and len(data) == len(xaxis) and any(isinstance(d, (int, float)) for d in data):
                    valid_series.append(s)
            if not valid_series:
                continue
            all_data = []
            for s in valid_series:
                all_data.extend(s.get("data", []))
            try:
                numeric = [float(d) for d in all_data]
                if numeric == list(range(len(numeric))):
                    continue
            except (TypeError, ValueError):
                pass
            real.append({**v, "series": valid_series})
        return real

    async def _invoke_llm(
        self, prompt_template: str, variables: Dict, stream_output: bool = False
    ) -> str:
        """Invoke primary LLM (Gemini) with safe fallback to Groq when distinct."""
        prompt = PromptTemplate.from_template(prompt_template)

        async def _run(llm_client):
            chain = prompt | llm_client | StrOutputParser()
            if stream_output:
                return await generate(chain, variables)
            return await chain.ainvoke(variables)

        if self.gemini_llm:
            try:
                return await _run(self.gemini_llm)
            except Exception as e:
                print(f"[LLM WARNING] Primary provider failed ({type(e).__name__}); checking fallback")

        if self.groq_llm and self.groq_llm is not self.gemini_llm:
            return await _run(self.groq_llm)

        raise RuntimeError("No available LLM provider succeeded")

    async def _run_rag_chain(
        self,
        prompt_template: str,
        variables: Dict,
        relevant_docs: List[Document],
        strict_json: bool = False,
    ) -> Dict:
        if strict_json:
            json_instruction = """

CRITICAL INSTRUCTION: You MUST format your entire response as a single valid JSON object. Do not wrap the JSON in Markdown block quotes, just return the raw JSON object.

ABSOLUTELY FORBIDDEN: The "answer" field MUST contain ONLY plain markdown text and natural language. Never include raw JSON syntax inside the answer field. Put all chart/visualization data exclusively in the separate "visualizations" array. Use markdown tables for tabular data.

The JSON object must have exactly this structure:
{{
  "answer": "Your detailed answer in markdown format.",
  "documents": {{
    "referenced_documents": [],
    "pages_used": [],
    "matching_text": [],
    "confidence_score": "High/Medium/Low"
  }},
  "insights": {{
    "executive_summary": "Short summary",
    "key_findings": []
  }},
  "general": {{
    "entities": [],
    "dates": [],
    "companies": [],
    "currency": [],
    "keywords": []
  }},
  "visualizations": [
    {{
      "title": "Chart Title",
      "type": "line|bar|pie|area|radar|composed",
      "xAxis": ["label1", "label2"],
      "series": [
        {{
          "name": "Series Name",
          "data": [10, 20]
        }}
      ]
    }}
  ]
}}

If you do not have data for a specific field, leave it empty or null. But always return this exact JSON structure. Do NOT include markdown code blocks around your response, just the raw JSON text. Do NOT generate Python scripts, Plotly, or Matplotlib code. Only generate this JSON format.

VISUALIZATION RULE: ONLY populate visualizations if the document contains ACTUAL explicit numerical data (specific figures, percentages, or counts stated verbatim in the document). Do NOT invent or estimate numbers. If no chartable data exists, set visualizations to [].

CRITICAL: You are a document-grounded AI. Your ONLY knowledge source is the document context provided. If you cannot find the answer, set "answer" to "I searched the uploaded document but couldn't find information about that topic."
"""
            if (
                "CRITICAL INSTRUCTION: You MUST format your entire response as a single valid JSON object"
                not in prompt_template
            ):
                if variables.get("analysis_type") == "kpi_extraction":
                    # Keep the per-metric insights array required by the KPI prompt.
                    prompt_template += """
Use the insights schema above. For explicit multi-period data, visualizations may contain
objects with title (including units), type (line or bar), xAxis (period strings), and
series (objects with name and a data array of matching numbers). Do not mix units or
invent missing periods, points, or values. Otherwise leave visualizations empty.
"""
                else:
                    prompt_template += json_instruction

        print("[LLM] Generating answer...")
        raw_answer = await self._invoke_llm(prompt_template, variables, stream_output=True)
        citations = self._build_citations(relevant_docs)

        print("[OK] Answer generated")

        def _normalize_insights(raw):
            """Normalize insights to always return a list for enterprise responses."""
            if isinstance(raw, list):
                return raw
            if isinstance(raw, dict):
                # Convert dict format to list format
                items = []
                if raw.get("executive_summary"):
                    items.append({
                        "title": "Executive Summary",
                        "description": str(raw["executive_summary"]),
                        "category": "Summary"
                    })
                if raw.get("key_findings"):
                    for finding in (raw["key_findings"] if isinstance(raw["key_findings"], list) else [raw["key_findings"]]):
                        items.append({
                            "title": "Key Finding",
                            "description": str(finding),
                            "category": "Finding"
                        })
                if raw.get("trends"):
                    for trend in (raw["trends"] if isinstance(raw["trends"], list) else [raw["trends"]]):
                        items.append({
                            "title": "Trend",
                            "description": str(trend),
                            "category": "Trend"
                        })
                if raw.get("swot"):
                    for swot_item in (raw["swot"] if isinstance(raw["swot"], list) else [raw["swot"]]):
                        items.append({
                            "title": "SWOT Analysis",
                            "description": str(swot_item),
                            "category": "SWOT"
                        })
                return items
            return []

        parsed = self._parse_json_output(raw_answer)
        if isinstance(parsed, dict):
            try:
                parsed = StructuredLLMResponse.model_validate(parsed).model_dump()
            except Exception:
                pass
        if strict_json and isinstance(parsed, dict):
            raw_answer_text = parsed.get("answer", "")
            if not raw_answer_text or str(raw_answer_text).strip().startswith("{"):
                nested = self._parse_json_output(str(raw_answer_text))
                if isinstance(nested, dict) and nested.get("answer"):
                    raw_answer_text = nested["answer"]
                else:
                    raw_answer_text = self._extract_answer_from_raw(raw_answer)
            if not raw_answer_text or not raw_answer_text.strip():
                raw_answer_text = self._extract_answer_from_raw(raw_answer)
            raw_answer_text = self._clean_answer_text(raw_answer_text)
            return {
                "analysisType": parsed.get(
                    "analysisType", variables.get("analysis_type")
                ),
                "answer": raw_answer_text,
                "citations": citations,
                "documents": parsed.get("documents", {}),
                "insights": _normalize_insights(parsed.get("insights", [])),
                "general": parsed.get("general", {}),
                "visualizations": self._filter_real_visualizations(
                    parsed.get("visualizations", [])
                ),
                "metadata": parsed.get("metadata", {}),
            }

        if strict_json:
            print(
                "[WARNING] Strict JSON mode failed to parse LLM output, falling back to raw string"
            )
            answer_only = self._extract_answer_from_raw(raw_answer)
            return {
                "analysisType": variables.get("analysis_type"),
                "answer": answer_only,
                "citations": citations,
                "documents": {},
                "insights": [],
                "general": {},
                "visualizations": [],
                "metadata": {},
            }

        parsed = self._parse_json_output(raw_answer)
        if isinstance(parsed, dict):
            raw_answer_text = parsed.get("answer", "")
            if not raw_answer_text or str(raw_answer_text).strip().startswith("{"):
                raw_answer_text = self._extract_answer_from_raw(raw_answer)
            if not raw_answer_text or not raw_answer_text.strip():
                raw_answer_text = raw_answer
            raw_answer_text = self._clean_answer_text(raw_answer_text)
            return {
                "answer": raw_answer_text,
                "analysisType": parsed.get(
                    "analysisType", variables.get("analysis_type")
                ),
                "citations": citations,
                "documents": parsed.get("documents", {}),
                "insights": _normalize_insights(parsed.get("insights", [])),
                "general": parsed.get("general", {}),
                "visualizations": self._filter_real_visualizations(
                    parsed.get("visualizations", [])
                ),
                "metadata": parsed.get("metadata", {}),
            }

        answer_only = self._extract_answer_from_raw(raw_answer)
        return {
            "answer": answer_only,
            "citations": citations,
            "documents": {},
            "insights": [],
            "general": {},
            "visualizations": [],
            "metadata": {},
        }
