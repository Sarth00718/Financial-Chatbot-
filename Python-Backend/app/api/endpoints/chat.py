from app.schemas.domain_schemas import QueryRequest, QueryResponse, SearchRequest
from app.services.rag.chat_workflow import RAGChatService
from app.services.rag.core import models
from app.services.rag.stream import events
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

router = APIRouter()


@router.get("/models")
async def available_models():
    return [
        {"id": key, "label": key.title(), "model": model}
        for key, model in models().items()
    ]


@router.post("/query-stream")
async def query_stream(request: QueryRequest):
    return StreamingResponse(
        events(RAGChatService(request.provider), request),
        media_type="application/x-ndjson",
    )


@router.post("/query", response_model=QueryResponse)
async def query_documents(request: QueryRequest):
    return await RAGChatService(request.provider).get_answer(
        request.question,
        request.chatHistory,
        request.vectorNamespaces,
        request.featureUsed,
    )


@router.post("/audit-summary")
async def audit_summary(request: SearchRequest):
    if not request.vectorNamespaces:
        raise HTTPException(400, "Select documents")
    answer = await RAGChatService(request.provider).get_answer(
        "", [], request.vectorNamespaces, "kpi_extraction"
    )
    return {
        "status": "ok",
        "data": {
            f"{i['sourceId']} {n + 1} {i['name']} {i['period']} {i['currency']}": i[
                "value"
            ]
            for n, i in enumerate(answer["insights"])
        },
        "insights": answer["insights"],
        "citations": answer["citations"],
        "answer": answer["answer"],
    }
