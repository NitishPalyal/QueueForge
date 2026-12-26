import { getIO, getUserRoom } from "../sockets/sockets.server.ts";
import { subscriber } from "./notification.subscriber.ts";
import { logger } from "../shared/logger.ts";
import * as jobRepo from "../job/job.repository.ts";

export async function startNotificationSubscriber() {
  subscriber.on("error", (error) => {
    logger.error(
      "Redis notification subscriber error",
      "notification.server",
      error,
    );
  });

  await subscriber.subscribe("job-events");

  subscriber.on("message", async (_, message) => {
    try {
      const event = JSON.parse(message);
      if (typeof event.jobId !== "string") {
        return;
      }

      const userId = await jobRepo.findUserIdById(event.jobId);
      if (userId) {
        getIO().to(getUserRoom(userId)).emit("job-update", event);
      }
    } catch (error) {
      logger.error("Failed to send job update", "notification.server", error);
    }
  });
}
