import { Worker } from "bullmq";
import { connection } from "../../shared/connection.ts";
import { logger } from "../../shared/logger.ts";
import { sendEmailService } from "./mail.service.ts";
import * as jobRepo from "../../job/job.repository.ts";
import {
  setBatchStatusActiveService,
  setBatchStatusCompletedService,
  setBatchStatusFailedService,
} from "../../batchJob/batchJob.service.ts";
import { WorkerSchema } from "../../shared/zod.schema.ts";
import type { MailWorkerJobData } from "./mail.types.ts";
import {
  getWorkerErrorMessage,
  logWorkerJobFailure,
  runWorkerEventHandler,
} from "../worker.utils.ts";

export const mailWorker = new Worker(
  "mail",
  async (job) => {
    const { to, subject, html, text } = (job.data as MailWorkerJobData).jobData;
    await sendEmailService({
      to,
      subject,
      html,
      ...(text !== undefined ? { text } : {}),
    });
  },
  {
    connection,
    removeOnComplete: {
      age: 3600, // 1 hour
      count: 1000,
    },
    removeOnFail: {
      age: 604800, // 7 days
      count: 5000,
    },
    concurrency: 8,
    limiter: { max: 5, duration: 1000 },
  },
);

mailWorker.on("active", (job) => {
  void runWorkerEventHandler("mail.worker", "active", job.id, async () => {
    const jobPayload = WorkerSchema.parse(job.data);
    await Promise.all([
      setBatchStatusActiveService({
        dbJobId: jobPayload.jobId,
        batchId: jobPayload.batchId,
      }),
      jobRepo.updateJobAttempt(jobPayload.jobId),
    ]);
  });
});

mailWorker.on("completed", (job) => {
  void runWorkerEventHandler("mail.worker", "completed", job.id, async () => {
    const jobPayload = WorkerSchema.parse(job.data);
    await setBatchStatusCompletedService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
      isLastStep: jobPayload.isLastStep,
    });
  });
});

mailWorker.on("failed", (job, err) => {
  if (!job) return;
  logWorkerJobFailure(
    "mail",
    job.id ?? "unknown",
    job.attemptsMade,
    job.opts.attempts ?? 1,
    err,
  );

  void runWorkerEventHandler("mail.worker", "failed", job.id, async () => {
    const jobPayload = WorkerSchema.parse(job.data);
    // Wait until this step has used all its attempts before failing the batch.
    const isFinalFailure = job.attemptsMade >= (job.opts.attempts ?? 1);

    await setBatchStatusFailedService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
      isFinalFailure,
      error: getWorkerErrorMessage(err),
    });
  });
});

mailWorker.on("error", (error) => {
  logger.error("Worker infrastructure error", "mail.worker", error);
});
