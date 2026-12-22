import type { Prisma } from "../../generated/prisma/client.ts";
import { Queue } from "bullmq";
import { imageQueue } from "../queues/image/image.queue.ts";
import { aiQueue } from "../queues/ai/ai.queue.ts";
import { mailQueue } from "../queues/mail/mail.queue.ts";
import { getAllJobsController } from "./job.controller.ts";

/**
 * Registry of known queues used by the application.
 *
 * This central map allows service-layer logic to resolve a queue by name
 * without hardcoding the queue instances across the project.
 */
export const QUEUES: Record<string, Queue> = {
  imageQueue,
  aiQueue,
  mailQueue,
};

export const URGENT_JOB_PRIORITY = 1;
export const HIGH_JOB_PRIORITY = 5;
export const NORMAL_JOB_PRIORITY = 10;

export const VALID_JOB_PRIORITIES = [
  URGENT_JOB_PRIORITY,
  HIGH_JOB_PRIORITY,
  NORMAL_JOB_PRIORITY,
] as const;
export type JobPriority = (typeof VALID_JOB_PRIORITIES)[number];
export const DEFAULT_JOB_PRIORITY: JobPriority = HIGH_JOB_PRIORITY;

export function isValidJobPriority(value: unknown): value is JobPriority {
  return (
    (typeof value === "number" &&
      VALID_JOB_PRIORITIES.includes(value as JobPriority)) ||
    (typeof value === "string" &&
      VALID_JOB_PRIORITIES.some((priority) => value === String(priority)))
  );
}

export function normalizeJobPriority(
  value: number | undefined,
  fallback: JobPriority = DEFAULT_JOB_PRIORITY,
): JobPriority {
  if (isValidJobPriority(value)) {
    return value;
  }

  return fallback;
}

/**
 * Request body for creating an AI response job from the controller layer.
 */
export interface CreateAiResponseJobControllerBody {
  prompt: string;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * Parameters accepted by createAiResponseJobService.
 */
export interface CreateAiResponseJobServiceParams {
  userId: string;
  prompt: string;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * JSON payload stored for AI response jobs.
 */
export interface CreateAiResponseJobPayload extends Prisma.InputJsonObject {
  prompt: string;
}

/**
 * Database input used when creating an AI response job record.
 */
export interface CreateAiResponseJobRepositoryInput {
  user: { connect: { id: string } };
  type: string;
  queue_name: string;
  payload: CreateAiResponseJobPayload;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * Request body for creating an email-generation job from the controller layer.
 */
export interface CreateEmailJobControllerBody {
  to: string;
  prompt: string;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * Parameters accepted by createMailJobService.
 */
export interface CreateMailJobServiceParams {
  userId: string;
  to: string;
  prompt: string;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * JSON payload stored for mail jobs.
 */
export interface CreateMailJobPayload extends Prisma.InputJsonObject {
  to: string;
  subject?: string;
  html?: any;
  prompt: string;
}

/**
 * Database input used when creating a mail job record.
 */
export interface CreateMailJobRepositoryInput {
  user: { connect: { id: string } };
  type: string;
  queue_name: string;
  payload: CreateMailJobPayload;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * Request body for creating an image-processing job from the controller layer.
 */
export interface CreateImageProcessingJobControllerBody {
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * Parameters accepted by createImageProcessingJobService.
 */
export interface CreateImageProcessingJobServiceParams {
  userId: string;
  uploadedImageKey: string;
  idempotency_key: string;
  priority: JobPriority;
}

/**
 * JSON payload stored for image-processing jobs.
 */
export interface CreateImageProcessingJobPayload
  extends Prisma.InputJsonObject {
  uploadedImageKey: string;
}

/**
 * Database input used when creating an image-processing job record.
 */
export interface CreateImageProcessingJobRepositoryInput {
  user: { connect: { id: string } };
  type: string;
  queue_name: string;
  payload: CreateImageProcessingJobPayload;
  idempotency_key: string;
  priority: JobPriority;
}

export enum JobType {
  "ai",
  "mail",
  "image",
}

/**
 * Parameters for resolving uploaded and processed image URLs.
 */
export interface GetImageJobUploadedAndProcessedImageUrlServiceParams {
  uploadedImageKey: string;
  processedImageKey: string;
}

/**
 * Queries for retrieving a limited number of jobs from the database.
 */
export interface getAllJobsControllerQueries {
  page?: string | undefined;
  limit?: string | undefined;
}
/**
 * Params for retrieving limited no of jobs from database.
 */
export interface getAllJobsServiceParams {
  userId: string;
  page: number;
  limit: number;
}

/**
 * Parameters for deleting uploaded and processed image files from storage.
 */
export interface DeleteImageJobUploadedAndProcessedImageServiceParams {
  uploadedImageKey: string;
  processedImageKey: string;
}

/**
 * Parameters for removing a job from a queue.
 */
export interface RemoveJobServiceParams {
  jobId: string;
  queueName: string;
}

/**
 * Parameters for retrying a failed or pending job.
 */
export interface RetryJobServiceParams {
  userId: string;
  jobId: string;
  queueName: string;
}

/**
 * Parameters for deleting a persisted job and its queue record.
 */
export interface DeleteJobServiceParams {
  payload?: unknown;
  jobId: string;
  isImage: boolean;
  queueName: string;
}
