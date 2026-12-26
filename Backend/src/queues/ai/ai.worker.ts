import { Worker } from "bullmq";
import { connection } from "../../shared/connection.ts";
import { logger } from "../../shared/logger.ts";
import * as jobRepo from "../../job/job.repository.ts";
import {
  generateAiResponseForEmailService,
  generateAiResponseService,
} from "./ai.service.ts";
import {
  setBatchStatusActiveService,
  setBatchStatusCompletedService,
  setBatchStatusFailedService,
} from "../../batchJob/batchJob.service.ts";
import {
  AiWorkerAiResponseDataSchema,
  AiWorkerEmailServiceDataSchema,
} from "./ai.zodSchema.ts";
import { WorkerSchema } from "../../shared/zod.schema.ts";
import {
  getWorkerErrorMessage,
  logWorkerJobFailure,
  runWorkerEventHandler,
} from "../worker.utils.ts";

/**
 * AI Worker processes jobs from the AI queue.
 *
 * Handles two job types:
 * - Email jobs: Generate subject/HTML for a targeted recipient
 * - Response jobs: Generate AI content for a given prompt
 *
 * All jobs follow the canonical queue payload structure with jobData + metadata.
 */
export const aiWorker = new Worker(
  "ai",
  async (job) => {
    // Determine if this is an email job or standard AI response job
    const isMail = (job.data as any).isMail === true;

    if (isMail) {
      const jobPayload = AiWorkerEmailServiceDataSchema.parse(job.data);
      await generateAiResponseForEmailService({
        prompt: jobPayload.jobData.prompt,
        to: jobPayload.jobData.to,
        jobId: jobPayload.jobId,
        batchId: jobPayload.batchId,
        isLastStep: jobPayload.isLastStep,
      });
    } else {
      const jobPayload = AiWorkerAiResponseDataSchema.parse(job.data);
      await generateAiResponseService({
        jobId: jobPayload.jobId,
        prompt: jobPayload.jobData.prompt,
      });
    }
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
    concurrency: 3,
    limiter: { max: 5, duration: 1000 },
  },
);

aiWorker.on("active", (job) => {
  void runWorkerEventHandler("ai.worker", "active", job.id, async () => {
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

aiWorker.on("completed", (job) => {
  if ((job.data as any).isMail) return;
  void runWorkerEventHandler("ai.worker", "completed", job.id, async () => {
    const jobPayload = WorkerSchema.parse(job.data);
    await setBatchStatusCompletedService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
      isLastStep: jobPayload.isLastStep,
    });
  });
});

aiWorker.on("failed", (job, err) => {
  if (!job) return;
  logWorkerJobFailure(
    "ai",
    job.id ?? "unknown",
    job.attemptsMade,
    job.opts.attempts ?? 1,
    err,
  );

  void runWorkerEventHandler("ai.worker", "failed", job.id, async () => {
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

aiWorker.on("error", (error) => {
  logger.error("Worker infrastructure error", "ai.worker", error);
});
