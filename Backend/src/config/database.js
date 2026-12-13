import mongoose from "mongoose";
export default async function connectDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw Error("MONGODB_URI required");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
}
