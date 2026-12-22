import type { Request, Response } from "express";
import { addJobInAiQueueService } from "../queues/ai/ai.service.ts";
import type { APIResponse } from "../shared/types.ts";
import type { Status } from "../../generated/prisma/enums.ts";
import { logger } from "../shared/logger.ts";
import { FolderName, isMimeType } from "../queues/image/image.types.ts";
import { ImageJobPayloadSchema } from "../shared/zod.schema.ts";
import {
  QUEUES,
  DEFAULT_JOB_PRIORITY,
  normalizeJobPriority,
  type CreateAiResponseJobControllerBody,
  type CreateEmailJobControllerBody,
  type getAllJobsControllerQueries,
} from "./job.types.ts";
import {
  addJobInImageQueueService,
  uploadToStorageService,
} from "../queues/image/image.service.ts";
import {
  createAiResponseJobService,
  createImageProcessingJobService,
  createMailJobService,
  deleteJobService,
  getAllJobsService,
  getAllQueueJobsService,
  getAllQueueStatusJobsService,
  getAllStatusJobsService,
  getImageJobUploadedAndProcessedImageUrlService,
  getJobService,
  retryJobService,
} from "./job.service.ts";

export async function createEmailJobController(
  req: Request<{}, {}, CreateEmailJobControllerBody>,
  res: Response<APIResponse>,
) {
  try {
    const { to, prompt, idempotency_key, priority } = req.body;

    if (!to || !prompt || !idempotency_key || priority === undefined) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields in request body.",
      });
    }

    const job = await createMailJobService({
      userId: req.user.id,
      to,
      prompt,
      idempotency_key,
      priority,
    });

    if (!job) {
      return res.status(401).json({
        success: false,
        message: "Failed to Create Email Job.",
      });
    }

    await addJobInAiQueueService({
      isMail: true,
      jobId: job.id,
      payload: { to, prompt },
      ...(job.batchId ? { batchId: job.batchId } : {}),
      isLastStep: false,
      priority,
    });

    res.status(202).json({
      success: true,
      message: "Email Job created and added to Queue successfully.",
      data: { jobId: job.id, jobStatus: job.status, createdAt: job.createdAt },
    });
  } catch (error) {
    logger.error("Error in createEmailJobController", "job.controller", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create email job.",
    });
  }
}

export async function createAiResponseJobController(
  req: Request<{}, {}, CreateAiResponseJobControllerBody>,
  res: Response<APIResponse>,
) {
  try {
    const { prompt, idempotency_key, priority } = req.body;
    if (!prompt || !idempotency_key || priority === undefined) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields in request body.",
      });
    }

    const job = await createAiResponseJobService({
      userId: req.user.id,
      prompt,
      idempotency_key,
      priority,
    });

    if (!job) {
      return res.status(500).json({
        success: false,
        message: "Failed to Create Ai Response Job.",
      });
    }

    await addJobInAiQueueService({
      isMail: false,
      jobId: job.id,
      payload: { prompt },
      ...(job.batchId ? { batchId: job.batchId } : {}),
      isLastStep: false,
      priority,
    });

    res.status(202).json({
      success: true,
      message: "Ai Job created and added to Queue successfully.",
      data: { jobId: job.id, jobStatus: job.status, createdAt: job.createdAt },
    });
  } catch (error) {
    logger.error(
      "Error in createAiResponseJobController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to create Ai Response job.",
    });
  }
}

export async function createImageProcessingJobController(
  req: Request<{}, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const idempotency_key = req.get("idempotency_key");
    const priorityRaw = req.get("x-job-priority");
    const parsedPriority = priorityRaw ? Number(priorityRaw) : undefined;

    if (!idempotency_key) {
      return res.status(400).json({
        success: false,
        message: "Idempotency_key is required",
      });
    }

    if (
      parsedPriority === undefined ||
      !Number.isInteger(parsedPriority) ||
      parsedPriority < 1 ||
      parsedPriority > 10
    ) {
      return res.status(400).json({
        success: false,
        message: "Priority header must be an integer between 1 and 10.",
      });
    }

    const priority = normalizeJobPriority(parsedPriority);

    const file = req.file;

    if (!file) {
      return res.status(400).json({
        success: false,
        message: "Image file is required.",
      });
    }

    if (!isMimeType(file.mimetype)) {
      return res.status(401).json({
        success: false,
        message: "Unsupported image type.",
      });
    }

    const uploadedImageKey = await uploadToStorageService({
      buffer: file.buffer,
      mimeType: file.mimetype,
      folderName: FolderName.uploaded,
    });

    const job = await createImageProcessingJobService({
      userId: req.user.id,
      uploadedImageKey,
      idempotency_key,
      priority,
    });

    if (!job) {
      return res.status(401).json({
        success: false,
        message: "Failed to Create Image Processing Job.",
      });
    }

    await addJobInImageQueueService({
      jobId: job.id,
      uploadedImageKey,
      ...(job.batchId ? { batchId: job.batchId } : {}),
      isLastStep: false,
      priority,
    });

    res.status(202).json({
      success: true,
      message: "Image Processing Job created and added to Queue successfully.",
      data: { jobId: job.id, jobStatus: job.status, createdAt: job.createdAt },
    });
  } catch (error) {
    logger.error(
      "Error in createImageProcessingJobController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to create Image Processing job.",
    });
  }
}

export async function getAllJobsController(
  req: Request<{}, {}, {}, getAllJobsControllerQueries>,
  res: Response<APIResponse>,
) {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 50);

    const { jobs, totalJobs, hasNextPage, hasPreviousPage } =
      await getAllJobsService({
        userId: req.user.id,
        limit,
        page,
      });

    if (!jobs) {
      return res.status(404).json({
        success: false,
        message: "No Jobs Found.",
      });
    }

    res.status(200).json({
      success: true,
      message: "All jobs fetched successfully.",
      data: {
        limit: Number(limit),
        page: Number(page),
        totalJobs,
        jobs,
        hasNextPage,
        hasPreviousPage,
      },
    });
  } catch (error) {
    logger.error("Error in getAllJobsController", "job.controller", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch all jobs.",
    });
  }
}

export async function retryJobByQueueAndIdController(
  req: Request<{ queue: string; id: string }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const { id, queue } = req.params;

    if (!id || !queue) {
      return res.status(400).json({
        success: false,
        message: "Job id and queue name are required.",
      });
    }

    const retriedJob = await retryJobService({
      userId: req.user.id,
      jobId: id,
      queueName: queue,
    });

    return res.status(200).json({
      success: true,
      message: "Job retried successfully.",
      data: { job: retriedJob },
    });
  } catch (error) {
    logger.error(
      "Error in retryJobByQueueAndIdController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : "Failed to retry job.",
    });
  }
}

export async function getJobByIdController(
  req: Request<{ id: string }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const id = req.params.id;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Job id is required.",
      });
    }

    const job = await getJobService(id, req.user.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: `No Job with id:- "${id}" found.`,
      });
    }
    if (job.type === "image") {
      const payload = ImageJobPayloadSchema.parse(job.payload);

      const { uploadedImageUrl, processedImageUrl } =
        await getImageJobUploadedAndProcessedImageUrlService({
          uploadedImageKey: payload.uploadedImageKey,
          processedImageKey: payload.processedImageKey ?? "",
        });

      if (!processedImageUrl) {
        return res.status(200).json({
          success: true,
          message: `Job: "${id}" fetched successfully.`,
          data: { job, uploadedImageUrl },
        });
      }

      return res.status(200).json({
        success: true,
        message: `Job: "${id}" fetched successfully.`,
        data: { job, uploadedImageUrl, processedImageUrl },
      });
    } else {
      return res.status(200).json({
        success: true,
        message: `Job: "${id}" fetched successfully.`,
        data: { job },
      });
    }
  } catch (error) {
    logger.error("Error in getJobController", "job.controller", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch job.",
    });
  }
}

export async function deleteJobByQueueAndIdController(
  req: Request<{ queue: string; id: string }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const { id, queue } = req.params;

    if (!id || !queue) {
      return res.status(400).json({
        success: false,
        message: "Job id and queue name are required.",
      });
    }

    const queueName = QUEUES[queue];

    if (!queueName) {
      return res.status(400).json({
        success: false,
        message: `Invalid queue name: ${queue}`,
      });
    }

    const job = await getJobService(id, req.user.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: `No Job with id:- "${id}" found.`,
      });
    }

    if (job.type === "image") {
      await deleteJobService({
        isImage: true,
        jobId: job.id,
        queueName: queue,
        payload: job.payload,
      });
      return res.status(200).json({
        success: true,
        message: `Job with id: "${id}" deleted Successfully.`,
      });
    } else {
      await deleteJobService({
        isImage: false,
        jobId: job.id,
        queueName: queue,
      });
      return res.status(200).json({
        success: true,
        message: `Job with id: "${id}" deleted Successfully.`,
      });
    }
  } catch (error) {
    logger.error(
      "Error in deleteJobByQueueAndIdController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to delete job.",
    });
  }
}

export async function getJobStatusByIdController(
  req: Request<{ id: string }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const id = req.params.id;
    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Job id is required.",
      });
    }
    const job = await getJobService(id, req.user.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: `No Job with id:- "${id}" found.`,
      });
    }

    res.status(200).json({
      success: true,
      message: `Job: "${id}" status fetched successfully.`,
      data: { status: job.status },
    });
  } catch (error) {
    logger.error(
      "Error in getJobStatusByIdController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch job status.",
    });
  }
}

export async function getAllJobsByStatusController(
  req: Request<{ status: Status }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const status = req.params.status;
    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Job status is required.",
      });
    }
    const jobs = await getAllStatusJobsService(status, req.user.id);

    if (!jobs) {
      return res.status(404).json({
        success: false,
        message: `No jobs with status ${status} found.`,
      });
    }

    res.status(200).json({
      success: true,
      message: `All ${status} jobs fetched successfully.`,
      data: { totalJobs: jobs.length, jobs },
    });
  } catch (error) {
    logger.error(
      "Error in getAllJobsByStatusController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch jobs by status.",
    });
  }
}

export async function getAllJobsByQueueController(
  req: Request<{ queue: string }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const queue = req.params.queue;
    if (!queue) {
      return res.status(400).json({
        success: false,
        message: "Queue name is required.",
      });
    }
    const jobs = await getAllQueueJobsService(queue, req.user.id);

    if (!jobs) {
      return res.status(404).json({
        success: false,
        message: `${queue} have no jobs.`,
      });
    }

    res.status(200).json({
      success: true,
      message: `All ${queue} jobs fetched successfully.`,
      data: { totalJobs: jobs.length, jobs },
    });
  } catch (error) {
    logger.error(
      "Error in getAllJobsByQueueController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch jobs by queue.",
    });
  }
}

export async function getAllJobsByQueueAndStatusController(
  req: Request<{ queue: string; status: Status }, {}, {}, {}>,
  res: Response<APIResponse>,
) {
  try {
    const queue = req.params.queue;
    const status = req.params.status;
    if (!queue || !status) {
      return res.status(400).json({
        success: false,
        message: "Queue name and status are required.",
      });
    }
    const jobs = await getAllQueueStatusJobsService(queue, status, req.user.id);

    if (!jobs) {
      return res.status(404).json({
        success: false,
        message: `No jobs in ${queue} with status ${status} found.`,
      });
    }

    res.status(200).json({
      success: true,
      message: `All ${queue} jobs with ${status} status fetched successfully.`,
      data: { totalJobs: jobs.length, jobs },
    });
  } catch (error) {
    logger.error(
      "Error in getAllJobsByQueueAndStatusController",
      "job.controller",
      error,
    );
    return res.status(500).json({
      success: false,
      message: "Failed to fetch jobs by queue and status.",
    });
  }
}
