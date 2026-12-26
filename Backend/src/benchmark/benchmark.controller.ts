import type { Request, Response } from "express";
import { runBatchBenchmark, runBenchmark } from "./benchmark.service.ts";
import { logger } from "../shared/logger.ts";
import type { APIResponse } from "../shared/types.ts";
import * as benchmarkRepo from "./benchmark.repository.ts";

export async function getLatestBenchmarksController(
  req: Request,
  res: Response<APIResponse>,
): Promise<Response> {
  const results = await benchmarkRepo.getLatestResults(req.user.id);
  return res.status(200).json({
    success: true,
    message: "Latest benchmark results fetched successfully.",
    data: results.map((row) => ({
      runId: row.runId,
      jobType: row.benchmarkType,
      status: row.status,
      requestsSent: row.requestsSent,
      accepted: row.accepted,
      rejected: row.rejected,
      ratePerSec: row.ratePerSec,
      dbTotal: row.dbTotal,
      matches: row.matches,
      p50Ms: row.p50Ms,
      p95Ms: row.p95Ms,
      p99Ms: row.p99Ms,
      sampleSize: row.sampleSize,
      error: row.error,
      createdAt: row.createdAt,
    })),
  });
}

export async function getJobBenchmarkController(
  req: Request<{ jobType: string }, {}, {}, {}>,
  res: Response<APIResponse>,
): Promise<Response> {
  try {
    const { jobType } = req.params;

    if (jobType !== "email" && jobType !== "ai" && jobType !== "image") {
      return res.status(400).json({
        success: false,
        message: "jobType must be 'email', 'ai', or 'image'.",
      });
    }

    // jobType is validated here

    // No `if (!cookie)` guard here on purpose - userAuthValidator already ran
    // on this route and rejects with 401 before this function is ever reached,
    // so req.headers.cookie is guaranteed to exist by this point.
    const cookie = req.headers.cookie!;

    const result = await runBenchmark(jobType, cookie, req.user.id);
    return res.status(200).json({
      success: true,
      message: `${jobType} benchmark fetched successfully.`,
      data: result,
    });
  } catch (error) {
    logger.error("Benchmark failed", "benchmark.controller", error);
    return res
      .status(500)
      .json({ success: false, message: "Benchmark failed." });
  }
}

export async function getBatchJobBenchmarkController(
  req: Request,
  res: Response,
): Promise<Response> {
  const cookie = req.headers.cookie!;

  try {
    const result = await runBatchBenchmark(cookie, req.user.id);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    logger.error("Batch benchmark failed", "benchmark-batch.controller", error);
    return res
      .status(500)
      .json({ success: false, message: "Batch benchmark failed." });
  }
}
