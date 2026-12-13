import { matchesSession } from "../utils/jwt.js";
import { runTurn } from "../services/chat.service.js";
import { User } from "../models/User.model.js";
export async function handleSocketChatMessage(socket, data) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  socket.once("disconnect", cancel);
  try {
    const user = await User.findOne({
      _id: socket.user.id,
      isActive: true,
    }).select("+refreshToken");
    if (!matchesSession(socket, user)) throw Error();
    const { conversationId } = data;
    const room = socket.nsp.to(conversationId);
    const result = await runTurn(
      user,
      conversationId,
      data,
      controller.signal,
      ({ userMessage }) => {
        if (userMessage) room.emit("newMessage", userMessage);
      },
    );
    room.emit("newMessage", result.assistantMessage);
    room.emit("conversationUpdated", { conversationId });
  } catch {
    socket.emit("chatError", { message: "Could not send message." });
  } finally {
    socket.off("disconnect", cancel);
  }
}
