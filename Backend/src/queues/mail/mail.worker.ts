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
  const jobPayload = WorkerSchema.parse(job.data);

  Promise.all([
    setBatchStatusActiveService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
    }),
    jobRepo.updateJobAttempt(jobPayload.jobId),
  ]);
});

mailWorker.on("completed", (job) => {
  const jobPayload = WorkerSchema.parse(job.data);

  setBatchStatusCompletedService({
    dbJobId: jobPayload.jobId,
    batchId: jobPayload.batchId,
    isLastStep: jobPayload.isLastStep,
  });
});

mailWorker.on("failed", (job, err) => {
  if (job) {
    const jobPayload = WorkerSchema.parse(job.data);
    logger.error("Email job attempt failed", "mail.worker", {
      jobId: job.id,
      attempt: job.attemptsMade,
      maxAttempts: job.opts.attempts ?? 1,
      error: err,
    });

    // Wait until this step has used all its attempts before failing the batch.
    const isFinalFailure = job.attemptsMade >= (job.opts.attempts ?? 1);

    setBatchStatusFailedService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
      isFinalFailure,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
