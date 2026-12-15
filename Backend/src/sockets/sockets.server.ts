import { Server } from "socket.io";
import { Server as HttpServer } from "http";
import jwt from "jsonwebtoken";
import configKeys from "../config/config.keys.ts";
import type { JwtPayloadWithId } from "../auth/auth.types.ts";

let io: Server;

export function initializeSocket(server: HttpServer) {
  io = new Server(server, {
    cors: {
      origin: configKeys.FRONTEND_URL || "http://localhost:5173",
      credentials: true,
    },
  });

  // Check the login cookie before allowing a socket connection.
  io.use((socket, next) => {
    const tokenCookie = socket.handshake.headers.cookie
      ?.split(";")
      .find((cookie) => cookie.trim().startsWith("token="));
    const token = tokenCookie?.trim().slice("token=".length);

    if (!token) {
      return next(new Error("Unauthorized"));
    }

    try {
      const decoded = jwt.verify(token, configKeys.JWT_SECRET) as JwtPayloadWithId;
      if (typeof decoded === "string" || !decoded.id) {
        return next(new Error("Unauthorized"));
      }

      socket.data.userId = decoded.id;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  // Put the connection in its owner's room for private job updates.
  io.on("connection", (socket) => {
    socket.join(getUserRoom(socket.data.userId));
  });

  return io;
}

export function getUserRoom(userId: string) {
  return `user:${userId}`;
}

export function getIO() {
  if (!io) {
    throw new Error("Socket.IO is not initialized");
  }

  return io;
}
