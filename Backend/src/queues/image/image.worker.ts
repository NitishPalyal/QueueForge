import { Worker } from "bullmq";
import { connection } from "../../shared/connection.ts";
import os from "node:os";
import { logger } from "../../shared/logger.ts";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as jobRepo from "../../job/job.repository.ts";
import {
  setBatchStatusActiveService,
  setBatchStatusCompletedService,
  setBatchStatusFailedService,
} from "../../batchJob/batchJob.service.ts";
import { WorkerSchema } from "../../shared/zod.schema.ts";
import {
  getWorkerErrorMessage,
  logWorkerJobFailure,
  runWorkerEventHandler,
} from "../worker.utils.ts";

const imageConcurrency = 2;

console.log("[IMAGE WORKER CONFIG]", {
  cpuCount: os.cpus().length,
  concurrency: imageConcurrency,
});

export const imageWorker = new Worker(
  "image",
  join(
    dirname(fileURLToPath(import.meta.url)),
    existsSync(
      join(dirname(fileURLToPath(import.meta.url)), "image.processor.js"),
    )
      ? "image.processor.js"
      : "image.processor.ts",
  ),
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
    concurrency: imageConcurrency,
    useWorkerThreads: true,
  },
);

imageWorker.on("active", (job) => {
  void runWorkerEventHandler("image.worker", "active", job.id, async () => {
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

imageWorker.on("completed", (job) => {
  void runWorkerEventHandler("image.worker", "completed", job.id, async () => {
    const jobPayload = WorkerSchema.parse(job.data);
    await setBatchStatusCompletedService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
      isLastStep: jobPayload.isLastStep,
    });
  });
});

imageWorker.on("failed", (job, err) => {
  if (!job) return;
  logWorkerJobFailure(
    "image",
    job.id ?? "unknown",
    job.attemptsMade,
    job.opts.attempts ?? 1,
    err,
  );

  void runWorkerEventHandler("image.worker", "failed", job.id, async () => {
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

imageWorker.on("error", (error) => {
  logger.error("Worker infrastructure error", "image.worker", error);
});
