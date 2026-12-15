import type { FlowJob } from "bullmq";
import { flowProducer } from "./batchJob.producer.ts";
import * as BatchJobRepo from "./batchJob.repository.ts";
import * as JobRepo from "../job/job.repository.ts";
import type { Batch, Job, Prisma } from "../../generated/prisma/client.ts";
import { ImageJobPayloadSchema } from "../shared/zod.schema.ts";
import { logger } from "../shared/logger.ts";
import {
  QUEUE_BY_TYPE,
  type buildFlowTreeServiceParam,
  type createBatchParam,
  type setBatchStatusCompletedParam,
  type getAllBatchesServiceParams,
  type JobRow,
  type toFlowJobParam,
  type setBatchStatusFailedParam,
} from "./batchJob.types.ts";
import {
  createAiResponseJobService,
  createImageProcessingJobService,
  createMailJobService,
  deleteImageJobUploadedAndProcessedImageService,
  getImageJobUploadedAndProcessedImageUrlService,
} from "../job/job.service.ts";

function buildFlowTreeService({
  steps,
  jobs,
  batchId,
}: buildFlowTreeServiceParam): FlowJob {
  try {
    const toFlowJob = ({ step, job, isLastStep }: toFlowJobParam): FlowJob => {
      const meta = { jobId: job.id, batchId, isLastStep };

      if (step.type === "mail") {
        return {
          name: "mail",
          queueName: "ai", // enters through AI, not mail, directly
          data: {
            jobData: step.data,
            ...meta,
            isMail: true, // tells the AI worker to use email handler
          },
        };
      }

      return {
        name: step.type,
        queueName: QUEUE_BY_TYPE[step.type],
        data: {
          jobData: step.data,
          ...meta,
        },
        opts: { attempts: 3, backoff: { type: "exponential", delay: 3000 } },
      };
    };

    return steps.slice(1).reduce<FlowJob>(
      (childNode, step, i) => ({
        ...toFlowJob({
          step,
          job: jobs[i + 1]!,
          isLastStep: i + 1 === steps.length - 1,
        }),
        children: [childNode],
      }),
      toFlowJob({
        step: steps[0]!,
        job: jobs[0]!,
        isLastStep: steps.length === 1,
      }),
    );
  } catch (error) {
    logger.error("Error in buildFlowTreeService", "batchJob.service", error);
    throw error;
  }
}

export async function createBatchService({
  userId,
  steps,
}: createBatchParam): Promise<Batch> {
  try {
    const data: Prisma.BatchCreateInput = {
      type: steps.map((s) => s.type).join("-then-"),
      totalSteps: steps.length,
      status: "pending",
      payload: "null",
      user: { connect: { id: userId } },
    };
    const batch = await BatchJobRepo.create(data);

    const jobs: JobRow[] = [];
    for (let i = 0; i < steps.length; i++) {
      const idempotencyKey = `batch-${batch.id}-step-${i}`;
      const step = steps[i];
      const job =
        step!.type === "image"
          ? await createImageProcessingJobService({
              userId,
              idempotency_key: idempotencyKey,
              uploadedImageKey: step!.data.uploadedImageKey,
              priority: 5,
            })
          : step!.type === "mail"
            ? await createMailJobService({
                userId,
                idempotency_key: idempotencyKey,
                prompt: step!.data.prompt,
                to: step!.data.to,
                priority: 5,
              })
            : await createAiResponseJobService({
                userId,
                idempotency_key: idempotencyKey,
                prompt: step!.data.prompt,
                priority: 5,
              });

      await JobRepo.setBatchIdAndStepOrder(job.id, batch.id, i);
      jobs.push(job);
    }

    await flowProducer.add(
      buildFlowTreeService({ steps, jobs, batchId: batch.id }),
    );
    return batch;
  } catch (error) {
    logger.error("Error in createBatchService", "batchJob.service", error);
    throw error;
  }
}

export async function setBatchStatusCompletedService({
  dbJobId,
  batchId,
  isLastStep,
}: setBatchStatusCompletedParam) {
  try {
    await JobRepo.setStatusCompleted(dbJobId);
    if (isLastStep && batchId) {
      await BatchJobRepo.setStatusCompleted(batchId);
    }
  } catch (error) {
    logger.error("Error in finishStepService", "batchJob.service", error);
    throw error;
  }
}

export async function setBatchStatusActiveService({
  dbJobId,
  batchId,
}: {
  dbJobId: string;
  batchId: string | undefined;
}) {
  try {
    await JobRepo.setStatusActive(dbJobId);
    if (batchId) {
      await BatchJobRepo.setStatusActive(batchId);
    }
  } catch (error) {
    logger.error(
      "Error in setBatchStatusActiveService",
      "batchJob.service",
      error,
    );
    throw error;
  }
}

export async function setBatchStatusFailedService({
  dbJobId,
  batchId,
  isFinalFailure,
  error,
}: setBatchStatusFailedParam) {
  try {
    await JobRepo.setStatusFailed(dbJobId, error);
    // A final failure in any step fails the whole batch.
    if (isFinalFailure && batchId) {
      await BatchJobRepo.setStatusFailed(batchId);
    }
  } catch (error) {
    logger.error("Error in finishStepService", "batchJob.service", error);
    throw error;
  }
}

export async function getBatchJobsService(batchId: string, userId: string): Promise<Job[]> {
  try {
    const batch = await BatchJobRepo.findById(batchId, userId);
    if (!batch) {
      return [];
    }
    const batchJobs = await JobRepo.findByBatch(batchId);
    return await Promise.all(
      batchJobs.map(async (job) => {
        if (job.type !== "image") {
          return job;
        }

        const payload = ImageJobPayloadSchema.parse(job.payload);

        const { uploadedImageUrl, processedImageUrl } =
          await getImageJobUploadedAndProcessedImageUrlService({
            uploadedImageKey: payload.uploadedImageKey,
            processedImageKey: payload.processedImageKey ?? "",
          });

        return {
          ...job,
          uploadedImageUrl,
          processedImageUrl,
        };
      }),
    );
  } catch (error) {
    logger.error("Error in getBatchJobsService", "batchJob.service", error);
    throw error;
  }
}

export async function deleteBatchService(batchId: string, userId: string): Promise<void> {
  try {
    const batchJobs = await getBatchJobsService(batchId, userId);
    await Promise.all(
      batchJobs.map(async (job) => {
        if (job.type === "image") {
          const imagePayload = ImageJobPayloadSchema.parse(job.payload);

          await deleteImageJobUploadedAndProcessedImageService({
            uploadedImageKey: imagePayload.uploadedImageKey,
            processedImageKey: imagePayload.processedImageKey ?? "",
          });
        }
      }),
    );
    await BatchJobRepo.deleteBatch(batchId, userId);
  } catch (error) {
    logger.error("Error in deleteBatchJobService", "batchJob.service", error);
    throw error;
  }
}

export async function getBatchService(batchId: string, userId: string): Promise<boolean> {
  try {
    const batch = await BatchJobRepo.findById(batchId, userId);
    return Boolean(batch);
  } catch (error) {
    logger.error("Error in getBatchService", "batchJob.service", error);
    throw error;
  }
}

export async function getAllBatchesService({
  userId,
  limit,
  page,
}: getAllBatchesServiceParams) {
  try {
    const skip = (page - 1) * limit;
    const { batches, totalBatches } = await BatchJobRepo.findAll(userId, limit, skip);
    const totalPages = Math.ceil(totalBatches / limit);

    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;

    return { batches, totalBatches, hasNextPage, hasPreviousPage };
  } catch (error) {
    logger.error("Error in getAllBatchesService", "batchJob.service", error);
    throw error;
  }
}
