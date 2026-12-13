import asyncio
import json
import unittest
from types import SimpleNamespace

from app.services.rag.stream import answer_prefix, events, generate


class StreamTest(unittest.IsolatedAsyncioTestCase):
    def test_split_escapes_and_metadata(self):
        raw = json.dumps({"answer": 'Total\n"quoted" ₹', "insights": ["private"]})
        self.assertEqual(answer_prefix(raw), 'Total\n"quoted" ₹')
        for end in range(len(raw)):
            self.assertTrue('Total\n"quoted" ₹'.startswith(answer_prefix(raw[:end])))
        self.assertEqual(answer_prefix("Unstructured model output"), "")

    async def test_concurrent_requests(self):
        class Chain:
            async def astream(self, variables):
                for char in json.dumps({"answer": variables["question"]}):
                    await asyncio.sleep(0)
                    yield char

        class Service:
            async def get_answer(self, question, *_):
                return json.loads(await generate(Chain(), {"question": question}))

        async def collect(text):
            request = SimpleNamespace(
                question=text,
                chatHistory=[],
                vectorNamespaces=[],
                featureUsed="Smart_Chat",
            )
            results = [json.loads(item) async for item in events(Service(), request)]
            self.assertEqual("".join(item.get("delta", "") for item in results), text)
            self.assertEqual(results[-1]["final"]["answer"], text)

        await asyncio.gather(collect('One "A"'), collect("Two ₹"))

    async def test_disconnect_cancels_generation(self):
        cancelled = asyncio.Event()

        class Service:
            async def get_answer(self, *_):
                from app.services.rag.stream import emit

                try:
                    emit(status="Working")
                    await asyncio.sleep(30)
                finally:
                    cancelled.set()

        request = SimpleNamespace(
            question="q", chatHistory=[], vectorNamespaces=[], featureUsed="Smart_Chat"
        )
        iterator = events(Service(), request)
        await anext(iterator)
        await iterator.aclose()
        self.assertTrue(cancelled.is_set())
