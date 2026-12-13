from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Namespace = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,100}$")]


class DeleteDocumentRequest(BaseModel):
    filePath: str = Field(min_length=1, max_length=2048)
    vectorNamespace: Namespace


class ProcessDocumentRequest(DeleteDocumentRequest):
    documentId: str = Field(pattern=r"^[0-9a-f]{24}$")
    fileName: str = Field(min_length=1, max_length=200)


class SearchRequest(BaseModel):
    vectorNamespaces: list[Namespace] = Field(default_factory=list, max_length=10)
    provider: Literal["auto", "groq", "gemini"] = "auto"
    chatHistory: list[dict[str, str]] = Field(default_factory=list, max_length=20)


class QueryRequest(SearchRequest):
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
    ]
    featureUsed: str = "Smart_Chat"


class EnterpriseAnalysisRequest(SearchRequest):
    analysisType: str
    question: str = Field("", max_length=4000)


class Citation(BaseModel):
    sourceId: str
    documentId: str
    chunkId: str
    namespace: Namespace
    filename: str
    snippet: str
    page: str = "N/A"
    sheet: str = ""
    type: str = "text"


class QueryResponse(BaseModel):
    answer: str = Field(min_length=1)
    citations: list[Citation] = Field(default_factory=list)
    insights: list[dict] = Field(default_factory=list)
    visualizations: list[dict] = Field(default_factory=list)
    analysisType: str | None = None
    metadata: dict = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str
    message: str
