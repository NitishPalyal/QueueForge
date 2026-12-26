import { Queue, QueueEvents } from "bullmq";
import { triggerEvent } from "../../notification/notification.service.ts";
import { EventStatus } from "../../shared/types.ts";
import { connection } from "../../shared/connection.ts";
import { logger } from "../../shared/logger.ts";
import { runWorkerEventHandler } from "../worker.utils.ts";

const aiEvents = new QueueEvents("ai", { connection });
const aiQueue = new Queue("ai", { connection });

async function publishAiEvent({
  jobId,
  status,
  message,
}: {
  jobId: string;
  status: EventStatus;
  message: string;
}) {
  const job = await aiQueue.getJob(jobId);
  const databaseJobId =
    job?.data && typeof job.data.jobId === "string" ? job.data.jobId : jobId;
  const batchId =
    job?.data && typeof job.data.batchId === "string"
      ? job.data.batchId
      : undefined;

  await triggerEvent({
    jobId: databaseJobId,
    batchId,
    status,
    message,
    queue: "aiQueue",
    timestamp: Date.now(),
    type: "ai-response",
  });
}

aiEvents.on("waiting", ({ jobId }) => {
  void runWorkerEventHandler("ai.events", "waiting", jobId, async () => {
    await publishAiEvent({
      jobId,
      status: EventStatus.waiting,
      message: "Preparing to generate AI response.",
    });
  });
});

aiEvents.on("active", ({ jobId }) => {
  void runWorkerEventHandler("ai.events", "active", jobId, async () => {
    await publishAiEvent({
      jobId,
      status: EventStatus.active,
      message: "Generating AI response.",
    });
  });
});

aiEvents.on("completed", ({ jobId }) => {
  void runWorkerEventHandler("ai.events", "completed", jobId, async () => {
    await publishAiEvent({
      jobId,
      status: EventStatus.completed,
      message: "AI response generated successfully.",
    });
  });
});

aiEvents.on("failed", ({ jobId }) => {
  void runWorkerEventHandler("ai.events", "failed", jobId, async () => {
    await publishAiEvent({
      jobId,
      status: EventStatus.failed,
      message: "Failed to generate AI response.",
    });
  });
});

aiEvents.on("error", (error) => {
  logger.error("Queue events infrastructure error", "ai.events", error);
});

aiQueue.on("error", (error) => {
  logger.error("Queue infrastructure error", "ai.events", error);
});

export async function closeAiEventResources(): Promise<void> {
  await Promise.all([aiEvents.close(), aiQueue.close()]);
}
