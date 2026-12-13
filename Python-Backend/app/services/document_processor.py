from pathlib import Path
from threading import Lock

import requests
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.logger import logger
from app.core.settings import settings
from app.services.parsers import PARSERS
from app.services.vector_store import vector_store

# PyMuPDF documents must not be processed concurrently in threads.
processing = Lock()


def process_file(file_path: str, file_name: str, progress=None):
    ext = Path(file_name).suffix.lower()
    if (
        ext not in PARSERS
        or ext != Path(file_path).suffix.lower()
        or not 0 < Path(file_path).stat().st_size <= 50 * 1024**2
    ):
        raise ValueError("Unsupported file")
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.CHUNK_SIZE,
        chunk_overlap=settings.CHUNK_OVERLAP,
        separators=["\n\n", "\n", " ", ""],
    )
    return PARSERS[ext](splitter, progress).extract(file_path, file_name)


def notify(document_id, status, **details):
    url = (
        f"{settings.NODE_WEBHOOK_URL.rstrip('/')}/api/v1/documents/{document_id}/status"
    )
    for _ in range(3):
        try:
            response = requests.patch(
                url,
                json={"status": status, **details},
                headers={"x-webhook-secret": settings.WEBHOOK_SECRET},
                timeout=5,
                allow_redirects=False,
            )
            if response.status_code == 200:
                return True
            if response.status_code in (401, 404, 409):
                break
        except requests.RequestException:
            continue
    logger.error("Document status callback unavailable")
    return False


def process_document_pipeline(request):
    doc = request.documentId
    reported = set()

    def progress(stage):
        if stage not in reported:
            reported.add(stage)
            if not notify(doc, "processing", stage=stage):
                raise RuntimeError("Processing no longer active")

    try:
        with processing:
            progress("extracting")
            chunks = process_file(request.filePath, request.fileName, progress)
            for chunk in chunks:
                chunk.metadata.update(
                    document_id=doc, vector_namespace=request.vectorNamespace
                )
            progress("embedding")
            vector_store.create_vector_store(
                chunks, request.vectorNamespace, on_index=lambda: progress("indexing")
            )
            notify(doc, "processed", pageCount=chunks[0].metadata.get("page_count"))
    except Exception as exc:  # noqa: BLE001 - A failed background task must mark its MongoDB record failed.
        logger.error("Document processing failed (%s)", type(exc).__name__)
        notify(
            doc,
            "failed",
            errorMessage="File unreadable, unsupported or indexing failed.",
        )
