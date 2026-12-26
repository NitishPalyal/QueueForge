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
import path from "node:path";

const imageConcurrency = Math.max(1, os.cpus().length - 1);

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
  const jobPayload = WorkerSchema.parse(job.data);
  Promise.all([
    setBatchStatusActiveService({
      dbJobId: jobPayload.jobId,
      batchId: jobPayload.batchId,
    }),
    jobRepo.updateJobAttempt(jobPayload.jobId),
  ]);
});

imageWorker.on("completed", (job) => {
  const jobPayload = WorkerSchema.parse(job.data);

  setBatchStatusCompletedService({
    dbJobId: jobPayload.jobId,
    batchId: jobPayload.batchId,
    isLastStep: jobPayload.isLastStep,
  });
});

imageWorker.on("failed", (job, err) => {
  if (job) {
    const jobPayload = WorkerSchema.parse(job.data);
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
