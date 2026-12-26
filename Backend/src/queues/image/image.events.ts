import { Queue, QueueEvents } from "bullmq";
import { triggerEvent } from "../../notification/notification.service.ts";
import { EventStatus } from "../../shared/types.ts";
import { connection } from "../../shared/connection.ts";
import { logger } from "../../shared/logger.ts";
import { runWorkerEventHandler } from "../worker.utils.ts";

const imageEvents = new QueueEvents("image", { connection });
const imageQueue = new Queue("image", { connection });

async function publishImageEvent({
  jobId,
  status,
  message,
}: {
  jobId: string;
  status: EventStatus;
  message: string;
}) {
  const job = await imageQueue.getJob(jobId);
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
    queue: "imageQueue",
    timestamp: Date.now(),
    type: "processing-image",
  });
}

imageEvents.on("waiting", ({ jobId }) => {
  void runWorkerEventHandler("image.events", "waiting", jobId, async () => {
    await publishImageEvent({
      jobId,
      status: EventStatus.waiting,
      message: "Preparing to process image.",
    });
  });
});

imageEvents.on("active", ({ jobId }) => {
  void runWorkerEventHandler("image.events", "active", jobId, async () => {
    await publishImageEvent({
      jobId,
      status: EventStatus.active,
      message: "Processing Image.",
    });
  });
});

imageEvents.on("completed", ({ jobId }) => {
  void runWorkerEventHandler("image.events", "completed", jobId, async () => {
    await publishImageEvent({
      jobId,
      status: EventStatus.completed,
      message: "Image processed successfully.",
    });
  });
});

imageEvents.on("failed", ({ jobId }) => {
  void runWorkerEventHandler("image.events", "failed", jobId, async () => {
    await publishImageEvent({
      jobId,
      status: EventStatus.failed,
      message: "Failed to process image.",
    });
  });
});

imageEvents.on("error", (error) => {
  logger.error("Queue events infrastructure error", "image.events", error);
});

imageQueue.on("error", (error) => {
  logger.error("Queue infrastructure error", "image.events", error);
});

export async function closeImageEventResources(): Promise<void> {
  await Promise.all([imageEvents.close(), imageQueue.close()]);
}
