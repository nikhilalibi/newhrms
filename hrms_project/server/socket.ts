import { Server as HttpServer } from "http";
import { Server as SocketIOServer, Socket } from "socket.io";

let io: SocketIOServer;

// userId → Set of socketIds (one user may have multiple tabs)
const userSockets = new Map<number, Set<string>>();
// socketId → userId (for efficient disconnect lookup)
const socketToUser = new Map<string, number>();

function broadcastOnlineUsers() {
  if (!io) return;
  const onlineIds = Array.from(userSockets.entries())
    .filter(([, sockets]) => sockets.size > 0)
    .map(([userId]) => userId);
  io.emit("online_users", onlineIds);
}

export function setupSocket(httpServer: HttpServer): SocketIOServer {
  const isProduction = process.env.NODE_ENV === "production";
  io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      // In production, allow same-origin only (the app and server share the same host).
      // In development, allow any origin for Vite HMR and Replit preview compatibility.
      origin: isProduction ? false : "*",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.on("connection", (socket: Socket) => {
    console.log("[socket] User connected:", socket.id);

    // Join a userId room — used for targeted notification delivery
    socket.on("join", (userId: number) => {
      socket.join(userId.toString());
      console.log("[socket] User joined room:", userId);

      if (!userSockets.has(userId)) userSockets.set(userId, new Set());
      userSockets.get(userId)!.add(socket.id);
      socketToUser.set(socket.id, userId);
      broadcastOnlineUsers();
    });

    // Typing indicators — forward to the receiver via their room
    socket.on("typing", ({ receiverId }: { receiverId: number }) => {
      const senderId = socketToUser.get(socket.id);
      if (!senderId) return;
      io.to(receiverId.toString()).emit("typing", { senderId });
    });

    socket.on("stop_typing", ({ receiverId }: { receiverId: number }) => {
      const senderId = socketToUser.get(socket.id);
      if (!senderId) return;
      io.to(receiverId.toString()).emit("stop_typing", { senderId });
    });

    // Real-time message delivery via receiver's room
    socket.on("send_message", ({ receiverId, message }: { receiverId: number; message: unknown }) => {
      io.to(receiverId.toString()).emit("new_message", message);
    });

    socket.on("disconnect", () => {
      const userId = socketToUser.get(socket.id);
      socketToUser.delete(socket.id);
      if (userId !== undefined) {
        const sockets = userSockets.get(userId);
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) userSockets.delete(userId);
        }
        broadcastOnlineUsers();
      }
    });
  });

  return io;
}

export function emitToUser(userId: number, event: string, data: unknown) {
  if (!io) return;
  console.log(`[socket] Sending ${event} to userId ${userId}`);
  io.to(userId.toString()).emit(event, data);
}

export function emitToAll(event: string, data: unknown) {
  if (io) io.emit(event, data);
}

export function getOnlineUserIds(): number[] {
  return Array.from(userSockets.entries())
    .filter(([, sockets]) => sockets.size > 0)
    .map(([userId]) => userId);
}
