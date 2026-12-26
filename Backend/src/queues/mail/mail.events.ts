import { Queue, QueueEvents } from "bullmq";
import { triggerEvent } from "../../notification/notification.service.ts";
import { EventStatus } from "../../shared/types.ts";
import { connection } from "../../shared/connection.ts";
import { logger } from "../../shared/logger.ts";
import { runWorkerEventHandler } from "../worker.utils.ts";

const emailEvents = new QueueEvents("mail", { connection });
const emailQueue = new Queue("mail", { connection });

async function publishEmailEvent({
  jobId,
  status,
  message,
}: {
  jobId: string;
  status: EventStatus;
  message: string;
}) {
  const job = await emailQueue.getJob(jobId);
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
    queue: "mailQueue",
    timestamp: Date.now(),
    type: "sending-mail",
  });
}

emailEvents.on("waiting", ({ jobId }) => {
  void runWorkerEventHandler("mail.events", "waiting", jobId, async () => {
    await publishEmailEvent({
      jobId,
      status: EventStatus.waiting,
      message: "Preparing to send mail.",
    });
  });
});

emailEvents.on("active", ({ jobId }) => {
  void runWorkerEventHandler("mail.events", "active", jobId, async () => {
    await publishEmailEvent({
      jobId,
      status: EventStatus.active,
      message: "Sending Mail.",
    });
  });
});

emailEvents.on("completed", ({ jobId }) => {
  void runWorkerEventHandler("mail.events", "completed", jobId, async () => {
    await publishEmailEvent({
      jobId,
      status: EventStatus.completed,
      message: "Mail send successfully.",
    });
  });
});

emailEvents.on("failed", ({ jobId }) => {
  void runWorkerEventHandler("mail.events", "failed", jobId, async () => {
    await publishEmailEvent({
      jobId,
      status: EventStatus.failed,
      message: "Failed to send mail.",
    });
  });
});

emailEvents.on("error", (error) => {
  logger.error("Queue events infrastructure error", "mail.events", error);
});

emailQueue.on("error", (error) => {
  logger.error("Queue infrastructure error", "mail.events", error);
});

export async function closeMailEventResources(): Promise<void> {
  await Promise.all([emailEvents.close(), emailQueue.close()]);
}
