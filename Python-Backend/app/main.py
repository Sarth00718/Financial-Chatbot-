import os
import secrets

os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_TORCH", "1")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.router import router
from app.core.logger import logger
from app.core.settings import settings

app = FastAPI(
    title="FinChat AI internal service", docs_url=None, redoc_url=None, openapi_url=None
)


async def internal(request: Request):
    if request.url.path == "/health":
        return
    token = request.headers.get("x-webhook-secret", "")
    if not settings.WEBHOOK_SECRET or not secrets.compare_digest(
        token.encode(), settings.WEBHOOK_SECRET.encode()
    ):
        raise HTTPException(401, "Service authentication required")


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Invalid request"}, status_code=422)


@app.middleware("http")
async def failed(request, call_next):
    try:
        return await call_next(request)
    except Exception as exc:  # noqa: BLE001 - Do not forward provider or parser error contents to the client.
        logger.error("Request failed (%s)", type(exc).__name__)
    return JSONResponse({"detail": "AI service unavailable"}, status_code=502)


app.include_router(router, dependencies=[Depends(internal)])

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=settings.PORT, proxy_headers=False)
