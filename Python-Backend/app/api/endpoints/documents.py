from pathlib import Path

from app.core.settings import settings
from app.schemas.domain_schemas import DeleteDocumentRequest, ProcessDocumentRequest
from app.services.document_processor import process_document_pipeline
from app.services.vector_store import vector_store
from fastapi import APIRouter, BackgroundTasks, HTTPException

router = APIRouter()


def original(path: str) -> Path:
    file = Path(path)
    if file.is_symlink() or file.resolve().parent != settings.UPLOADS_DIR.resolve():
        raise HTTPException(400, "Invalid upload path")
    return file.resolve()


@router.post("/process-document", status_code=202)
def process_document(
    request: ProcessDocumentRequest, background_tasks: BackgroundTasks
):
    file = original(request.filePath)
    if not file.is_file():
        raise HTTPException(404, "Original unavailable")
    background_tasks.add_task(process_document_pipeline, request)
    return {"documentId": request.documentId, "message": "Processing accepted"}


@router.post("/delete-document")
def delete_document(request: DeleteDocumentRequest):
    file = original(request.filePath)
    vector_store.delete_vector_store(request.vectorNamespace)
    file.unlink(missing_ok=True)
    return {"vectorStoreDeleted": True, "fileDeleted": True}


@router.post("/delete-documents")
def delete_documents(request: dict[str, list[DeleteDocumentRequest]]):
    if not request.get("documents"):
        raise HTTPException(400, "Documents required")
    return {"results": [delete_document(d) for d in request["documents"]]}
