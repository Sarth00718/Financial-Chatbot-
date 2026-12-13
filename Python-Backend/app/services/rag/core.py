"""OpenAI-compatible transport for Groq and Gemini. Never retry on another provider."""

import json
from functools import lru_cache

from app.core.prompts import SYSTEM, TASKS
from app.core.settings import settings
from openai import AsyncOpenAI


def models():
    return {
        name: model
        for name, model, key in [
            ("groq", settings.LLM_MODEL, settings.GROQ_API_KEY),
            ("gemini", settings.GEMINI_MODEL, settings.GEMINI_API_KEY),
        ]
        if key and model
    }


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
        finished = False
        async with response:
            async for part in response:
                if not part.choices:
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
