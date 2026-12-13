import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { Readable } from "node:stream";
import axios from "axios";
import { Conversation } from "../src/models/Conversation.model.js";
import { Message } from "../src/models/Message.model.js";
import { Document } from "../src/models/Document.model.js";
import { stream, feedback } from "../src/controllers/stream.controller.js";
import {
  download,
  rename,
  retry,
} from "../src/controllers/document.controller.js";

const id = "abcde1234567890123456789";
const question = {
  content: "Test",
  requestId: "test-request-0001",
  documentIds: [id],
  provider: "groq",
};
async function workspace(t) {
  const app = express();
  app.use(express.json(), (req, res, next) => {
    req.user = { _id: id };
    next();
  });
  app.post("/:conversationId/stream", stream);
  app.patch("/:messageId/feedback", feedback);
  app.get("/:documentId/file", download);
  app.patch("/:documentId", rename);
  app.post("/:documentId/retry", retry);
  app.use((err, req, res, next) => res.sendStatus(err.statusCode || 500));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, method = "POST", body = question) =>
    fetch("http://127.0.0.1:" + server.address().port + "/" + id + path, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(body),
    });
}
test("unowned originals, retry, rename and ratings cannot be accessed", async (t) => {
  const send = await workspace(t);
  t.mock.method(Document, "findById", async () => ({ conversation: id }));
  t.mock.method(Message, "findOne", async () => ({ conversation: id }));
  t.mock.method(Conversation, "exists", async (query) => {
    assert.equal(query.user, id);
    return null;
  });
  for (const [path, verb] of [
    ["/file", "GET"],
    ["/retry", "POST"],
    ["", "PATCH"],
    ["/feedback", "PATCH"],
  ]) {
    assert.equal((await send(path, verb, { feedback: "up" })).status, 404);
  }
});
test("stream rejects inaccessible selections before saving messages", async (t) => {
  const send = await workspace(t);
  t.mock.method(Conversation, "findOne", async () => ({}));
  t.mock.method(Conversation, "distinct", async () => [id]);
  t.mock.method(Document, "find", async (filter) => {
    assert.equal(filter.status, "processed");
    assert.deepEqual(filter.conversation.$in, [id]);
    return [];
  });
  assert.equal((await send("/stream")).status, 409);
});
test("stream forwards provider and only resolved namespaces, replays a saved turn", async (t) => {
  const send = await workspace(t);
  let saved;
  t.mock.method(Conversation, "findOne", async () => ({
    featureUsed: "Smart_Chat",
  }));
  t.mock.method(Conversation, "distinct", async () => [id]);
  t.mock.method(Document, "find", async () => [
    { vectorNamespace: "unit-test" },
  ]);
  t.mock.method(Message, "findOneAndUpdate", async (filter) => ({
    _id: filter._id,
    content: question.content,
  }));
  t.mock.method(Message, "findOne", async () => saved);
  t.mock.method(Message, "find", () => ({
    sort() {
      return this;
    },
    select() {
      return this;
    },
    limit() {
      return this;
    },
    lean: async () => [],
  }));
  t.mock.method(Message, "create", async (m) => (saved = m));
  t.mock.method(Conversation, "updateOne", async () => ({}));
  t.mock.method(Document, "updateMany", async () => ({}));
  const ai = t.mock.method(axios, "post", async (url, payload) => {
    assert.deepEqual(payload.vectorNamespaces, ["unit-test"]);
    assert.equal(payload.provider, "groq");
    return {
      data: Readable.from([
        JSON.stringify({ delta: "ok" }) + "\n",
        JSON.stringify({ final: { answer: "ok", citations: [] } }) + "\n",
      ]),
    };
  });
  for (let n = 0; n < 2; n++) {
    const response = await send("/stream");
    const lines = (await response.text())
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    assert.equal(lines.at(-1).result.assistantMessage.content, "ok");
    if (!n) assert.equal(lines[1].delta, "ok");
  }
  assert.equal(ai.mock.callCount(), 1);
});

import { verifySources } from "../src/services/ai.service.js";
import { authorize } from "../src/middlewares/auth.middleware.js";
import { registerSchema } from "../src/validators/auth.validator.js";
import { verifyAccessToken, matchesSession, digest } from "../src/utils/jwt.js";
import jwt from "jsonwebtoken";
test("server rejects expired tokens, revoked sessions and user access to analyst operations", (t) => {
  const secret = "isolated-unit-test";
  const previous = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = secret;
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previous;
  });
  assert.throws(
    () =>
      verifyAccessToken(jwt.sign({ userId: id }, secret, { expiresIn: -1 })),
    /expired/,
  );
  assert.throws(() => verifyAccessToken("invalid"));
  const decoded = { session: digest("digest") };
  assert.equal(matchesSession(decoded, { refreshToken: "digest" }), true);
  assert.equal(matchesSession(decoded, {}), false);
  assert.throws(
    () =>
      authorize("admin", "analyst")({ user: { role: "user" } }, {}, () => {}),
    { statusCode: 403 },
  );
  assert.equal(
    registerSchema.safeParse({
      body: {
        name: "Test",
        email: "bad",
        password: "password",
        confirmPassword: "password",
      },
    }).success,
    false,
  );
});
test("source names come from owned metadata and citation identifiers must match", () => {
  const docs = [{ _id: id, fileName: "real.txt", vectorNamespace: "one" }];
  const citation = {
    documentId: id,
    sourceId: "S1",
    namespace: "one",
    filename: "model.txt",
  };
  verifySources({ citations: [citation] }, docs);
  assert.equal(citation.filename, "real.txt");
  for (const change of [
    { namespace: "two" },
    { documentId: "other" },
    { sourceId: "fake" },
  ]) {
    assert.throws(
      () => verifySources({ citations: [{ ...citation, ...change }] }, docs),
      { statusCode: 502 },
    );
  }
});
test("invalid stream input never reaches the database", async (t) => {
  const send = await workspace(t);
  for (const invalid of [
    { provider: "unknown" },
    { content: " " },
    { content: "x".repeat(4001) },
    { requestId: "short" },
    { documentIds: ["not-an-id"] },
  ]) {
    assert.equal(
      (await send("/stream", "POST", { ...question, ...invalid })).status,
      400,
    );
  }
});
