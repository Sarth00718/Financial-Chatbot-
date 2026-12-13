import axios from "axios";
import { ApiError } from "../utils/ApiError.js";
import { Conversation } from "../models/Conversation.model.js";
import { Document } from "../models/Document.model.js";
import mongoose from "mongoose";

export function aiOptions(options = {}) {
  return {
    timeout: 100000,
    maxRedirects: 0,
    proxy: false,
    headers: { "x-webhook-secret": process.env.WEBHOOK_SECRET || "" },
    ...options,
  };
}
export async function sourcesFor(user, documentIds) {
  if (
    !Array.isArray(documentIds) ||
    documentIds.length > 10 ||
    documentIds.some((id) => !mongoose.isObjectIdOrHexString(id))
  )
    throw new ApiError(400, "Select up to ten documents");
  if (!documentIds.length) return [];
  const ids = await Conversation.distinct("_id", { user });
  const sources = await Document.find({
    _id: { $in: documentIds },
    conversation: { $in: ids },
    status: "processed",
  });
  if (sources.length !== documentIds.length)
    throw new ApiError(409, "Documents unavailable");
  return sources;
}
export function verifySources(answer, sources) {
  if (!Array.isArray(answer.citations))
    throw new ApiError(502, "Invalid citations");
  for (const citation of answer.citations) {
    const source = sources.find(
      (d) =>
        d.vectorNamespace === citation.namespace &&
        String(d._id) === citation.documentId,
    );
    if (!source || !/^S[1-9]\d*$/.test(citation.sourceId))
      throw new ApiError(502, "Unknown source");
    citation.filename = source.fileName;
  }
  return answer;
}
export async function removeFiles(user, files) {
  for (const doc of files) {
    if (["processing", "uploading"].includes(doc.status))
      throw new ApiError(409, "Wait for processing to finish");
    const locked = await Document.findOneAndUpdate(
      { _id: doc._id, status: doc.status, stage: { $ne: "deleting" } },
      { $set: { status: "failed", stage: "deleting" } },
      { returnDocument: "after" },
    );
    if (!locked) throw new ApiError(409, "Document changed");
    try {
      const { data } = await axios.post(
        process.env.PYTHON_SERVICE_URL + "/delete-document",
        { filePath: doc.filePath, vectorNamespace: doc.vectorNamespace },
        aiOptions({ timeout: 15000 }),
      );
      if (!data.fileDeleted || !data.vectorStoreDeleted) throw Error();
      await Conversation.updateMany(
        { user, $or: [{ sourceIds: doc._id }, { documents: doc._id }] },
        { $pull: { sourceIds: doc._id, documents: doc._id } },
      );
      await Document.deleteOne({ _id: doc._id });
    } catch {
      await Document.updateOne(
        { _id: doc._id },
        { $set: { stage: "cleanup-failed" } },
      );
      throw new ApiError(502, "Cleanup incomplete. Retry deletion.");
    }
  }
}
