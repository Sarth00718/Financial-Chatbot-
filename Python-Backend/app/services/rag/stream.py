"""Per-request event delivery. Only release the JSON answer string, never model metadata."""

import asyncio
import json
import re
from contextvars import ContextVar

from app.core.logger import logger
from app.services.vector_store import IndexUnavailable

sink = ContextVar("event_sink", default=None)


def emit(**event):
    queue = sink.get()
    if queue is not None:
        queue.put_nowait(event)


def answer_prefix(raw):
    match = re.search(r'"answer"\s*:\s*"', raw)
    if not match:
        return ""
    field = raw[match.end() :]
    try:
        return json.JSONDecoder().raw_decode('"' + field)[0]
    except ValueError:
        # Incomplete JSON escape sequences must wait for the next provider chunk.
        try:
            return json.loads('"' + field + '"')
        except ValueError:
            return ""


async def generate(chain, variables):
    if sink.get() is None:
        return await chain.ainvoke(variables)
    emit(status="Generating response", reset=True)
    raw = ""
    length = 0
    async for chunk in chain.astream(variables):
        raw += chunk
        text = answer_prefix(raw)
        if len(text) > length and not 0xD800 <= ord(text[-1]) <= 0xDBFF:
            emit(delta=text[length:])
            length = len(text)
    return raw


async def events(service, request):
    queue = asyncio.Queue()

    async def produce():
        token = sink.set(queue)
        try:
            result = await service.get_answer(
                request.question,
                request.chatHistory,
                request.vectorNamespaces,
                request.featureUsed,
            )
            emit(final=result)
        except IndexUnavailable:
            emit(error=True, code="REINDEX_REQUIRED")
        except Exception as exc:  # noqa: BLE001 - Terminate the stream with a safe error event after headers have been sent.
            logger.warning("Generation failed (%s)", type(exc).__name__)
            emit(error=True, code="GENERATION_FAILED")
        finally:
            sink.reset(token)
            queue.put_nowait(None)

    task = asyncio.create_task(produce())
    try:
        while (event := await queue.get()) is not None:
            yield json.dumps(event, allow_nan=False) + "\n"
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
