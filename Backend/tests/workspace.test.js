import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { Readable } from "node:stream";
import axios from "axios";
import { Conversation } from "../src/models/Conversation.model.js";
import { Message } from "../src/models/Message.model.js";
import { Document } from "../src/models/Document.model.js";
import { User } from "../src/models/User.model.js";
import { generateAccessToken, digest } from "../src/utils/jwt.js";
import enterpriseRoutes from "../src/routes/enterprise.routes.js";
import adminRoutes from "../src/routes/admin.routes.js";
import analyticsRoutes from "../src/routes/analytics.routes.js";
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

test("rbac enforces permissions for user, analyst and admin roles", async (t) => {
  process.env.JWT_ACCESS_SECRET ||= "test-access-secret-0123456789abcdef";
  process.env.PYTHON_SERVICE_URL ||= "http://127.0.0.1:5000";
  const roles = { user: id, analyst: "abcde123456789012345678a", admin: "abcde123456789012345678b" };
  t.mock.method(User, "findById", (uid) => ({
    select: async () => {
      const role = Object.keys(roles).find((r) => roles[r] === uid);
      return role ? { _id: uid, role, isActive: true, refreshToken: "test-refresh" } : null;
    },
  }));
  t.mock.method(axios, "get", async () => ({ data: { analysisTypes: ["executive_summary"] } }));

  const app = express();
  app.use(express.json());
  app.use("/api/v1/enterprise", enterpriseRoutes);
  app.use("/api/v1/admin", adminRoutes);
  app.use("/api/v1/analytics", analyticsRoutes);
  app.use((err, req, res, next) => res.sendStatus(err.statusCode || 500));

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;

  const call = (role, path) =>
    fetch(base + path, {
      headers: { authorization: "Bearer " + generateAccessToken({ userId: roles[role], role, session: digest("test-refresh") }) },
    });

  assert.equal((await call("user", "/api/v1/enterprise/analysis-types")).status, 403);
  assert.equal((await call("user", "/api/v1/admin/health")).status, 403);
  assert.equal((await call("user", "/api/v1/analytics/admin")).status, 403);

  assert.equal((await call("analyst", "/api/v1/enterprise/analysis-types")).status, 200);
  assert.equal((await call("analyst", "/api/v1/admin/health")).status, 403);
  assert.equal((await call("analyst", "/api/v1/analytics/admin")).status, 403);

  assert.equal((await call("admin", "/api/v1/enterprise/analysis-types")).status, 200);
  assert.equal((await call("admin", "/api/v1/admin/health")).status, 200);
});
