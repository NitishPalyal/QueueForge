import configKeys from "./src/config/config.keys.ts";
import app from "./src/app.ts";
import http from "http";
import { prisma } from "./src/config/config.database.ts";
import { startNotificationSubscriber } from "./src/notification/notification.server.ts";
import { subscriber } from "./src/notification/notification.subscriber.ts";
import { initializeSocket } from "./src/sockets/sockets.server.ts";
import { logger } from "./src/shared/logger.ts";
import { closeWorkers } from "./src/queues/worker.ts";
import { closeAiEventResources } from "./src/queues/ai/ai.events.ts";
import { closeMailEventResources } from "./src/queues/mail/mail.events.ts";
import { closeImageEventResources } from "./src/queues/image/image.events.ts";

const PORT = configKeys.PORT || 3000;
const httpServer = http.createServer(app);
const socketServer = initializeSocket(httpServer);

let shutdownStarted = false;

function closeServers(): Promise<void> {
  return new Promise((resolve) => {
    socketServer.close(() => resolve());
  });
}

async function gracefulShutdown(exitCode = 0): Promise<void> {
  if (shutdownStarted) return;
  shutdownStarted = true;
  process.exitCode = exitCode;

  logger.warn("Server shutdown started", "server", { exitCode });
  await closeServers();

  try {
    await Promise.all([
      closeWorkers(),
      closeAiEventResources(),
      closeMailEventResources(),
      closeImageEventResources(),
    ]);
  } catch (error) {
    logger.error("Failed to close queue resources", "server", error);
    process.exitCode = 1;
  }

  try {
    if (subscriber.status !== "end") await subscriber.quit();
  } catch (error) {
    logger.error("Failed to close Redis subscriber", "server", error);
    process.exitCode = 1;
  }

  try {
    await prisma.$disconnect();
  } catch (error) {
    logger.error("Failed to disconnect from database", "server", error);
    process.exitCode = 1;
  }

  logger.warn("Server shutdown complete", "server", {
    exitCode: process.exitCode,
  });
}

httpServer.on("error", (error) => {
  logger.error("HTTP server error", "server", error);
  void gracefulShutdown(1);
});

process.on("SIGINT", () => void gracefulShutdown(0));
process.on("SIGTERM", () => void gracefulShutdown(0));

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", "process", reason);
  void gracefulShutdown(1);
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", "process", error);
  void gracefulShutdown(1);
});

try {
  await prisma.$connect();
  await startNotificationSubscriber();

  httpServer.listen(PORT, () => {
    logger.warn("HTTP server listening", "server", { port: PORT });
  });
} catch (error) {
  logger.error("Server startup failed", "server", error);
  await gracefulShutdown(1);
}
