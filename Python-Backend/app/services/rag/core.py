"""OpenAI-compatible transport for Groq and Gemini. Never retry on another provider."""

import json
from functools import lru_cache

from app.core.prompts import SYSTEM, TASKS
from app.core.settings import settings
from app.services.vector_store import vector_store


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
            namespace = meta.get("namespace", "")
            key = (page, source, namespace, meta.get("sheet"))

            if key in seen:
                continue
            seen.add(key)

            content = doc.page_content or ""
            snippet = content[:300] + "..." if len(content) > 300 else content

            filename = meta.get("filename", "")

            citations.append(
                {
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

    def _retrieve_context(self, question: str, namespaces: List[str]) -> List[Document]:
        if not namespaces:
            return []

        emit(status="Searching your documents")
        results = vector_store.search(
            query=question, namespaces=namespaces, k=settings.TOP_K_RESULTS
        )

        if not results:
            expanded = self._expand_query(question)
            if expanded != question:
                print("[SEARCH] Retrying expanded query")
                results = vector_store.search(
                    query=expanded, namespaces=namespaces, k=settings.TOP_K_RESULTS
                )

        print(f"[OK] Retrieved {len(results)} relevant chunks")

        for doc in results:
            if doc.metadata is None:
                doc.metadata = {}
            if "namespace" not in doc.metadata:
                doc.metadata["namespace"] = doc.metadata.get("vector_namespace", "")

        return results

    def _get_document_context(self, question: str, namespaces: List[str]) -> tuple[List[Document], str, dict]:
        """
        Standardizes document retrieval and formatting.
        Returns: (relevant_docs, context_string, error_dict_if_any)
        """
        if not namespaces:
            return [], "", {
                "answer": "Please upload a document to analyze.",
                "citations": []
            }

        relevant_docs = self._retrieve_context(question, namespaces)

        if not relevant_docs:
            return [], "", {
                "answer": "I searched the uploaded document but couldn't find information about that topic.",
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
        text = re.sub(r"[\s,]*[\}]+\s*$", "", text)
        text = re.sub(r"\n[\s,]*[\}]+", "", text)
        text = re.sub(
            r"(?:\n|^)#{0,6}\s*\*{0,2}Visualizations\*{0,2}\s*:?\s*\n+(?:\s*[-*]\s*)?\[\s*\]\s*$",
            "",
            text,
            flags=re.IGNORECASE,
        )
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
            xaxis = v.get("xAxis", [])
            if not xaxis:
                continue
            non_placeholder = [
                x for x in xaxis if not placeholder_pattern.match(str(x).strip())
            ]
            if not non_placeholder:
                continue
            series = v.get("series", [])
            if not series:
                continue
            all_data = []
            for s in series:
                all_data.extend(s.get("data", []))
            if not all_data:
                continue
            try:
                numeric = [float(d) for d in all_data]
                if numeric == list(range(len(numeric))):
                    continue
                choice = part.choices[0]
                if choice.delta.content:
                    yield choice.delta.content
                if choice.finish_reason == "stop":
                    finished = True
        if not finished:
            raise ValueError("Incomplete provider output")

    async def ainvoke(self, variables):
        return "".join([chunk async for chunk in self.astream(variables)])
