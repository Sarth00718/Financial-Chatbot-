from app.core.prompts import TASKS
from app.schemas.domain_schemas import EnterpriseAnalysisRequest, QueryResponse
from app.services.rag.chat_workflow import RAGChatService
from fastapi import APIRouter, HTTPException

router = APIRouter()


@router.post("/analyze", response_model=QueryResponse)
async def enterprise_analyze(request: EnterpriseAnalysisRequest):
    if not request.vectorNamespaces or request.analysisType not in TASKS:
        raise HTTPException(400, "Invalid analysis request")
    if (
        request.analysisType in ("company_comparison", "multi_document_comparison")
        and len(set(request.vectorNamespaces)) < 2
    ):
        raise HTTPException(400, "Select at least two documents")
    return await RAGChatService(request.provider).get_answer(
        request.question,
        request.chatHistory,
        request.vectorNamespaces,
        request.analysisType,
    )


@router.post("/charts")
async def enterprise_charts(request: EnterpriseAnalysisRequest):
    result = await enterprise_analyze(request)
    return {
        k: result[k]
        for k in ("analysisType", "visualizations", "metadata", "citations")
    }


@router.get("/analysis-types")
async def get_analysis_types():
    return {"analysisTypes": list(TASKS), "descriptions": TASKS}
