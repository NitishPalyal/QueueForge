import autocannon from "autocannon";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import * as benchmarkRepo from "./benchmark.repository.ts";
import type {
  BatchBenchmarkResult,
  BatchStep,
  BenchmarkJobType,
  BenchmarkResult,
} from "./benchmark.types.ts";
import configKeys from "../config/config.keys.ts";

const BASE_URL = `http://localhost:${configKeys.PORT}`;
const DRAIN_TIMEOUT_MS = 120_000;
const DRAIN_POLL_MS = 2000;

const IMAGE_FIXTURE_PATH = path.join(
  import.meta.dirname,
  "fixtures",
  "test-image.jpg",
);
const MULTIPART_BOUNDARY = "----benchmarkBoundary";
const runningBenchmarks = new Set<string>();

const BENCHMARK_CONFIG = {
  ai: { connections: 2, amount: 5, timeout: 60 },
  email: { connections: 2, amount: 3, timeout: 60 },
  image: { connections: 1, amount: 3, timeout: 60 },
  batch: { connections: 1, amount: 1, timeout: 60 },
} as const;

// Uses the benchmark routes, which skip the normal job creation rate limiter.
const TARGET: Record<
  "email" | "ai",
  { path: string; body: (since: Date) => Record<string, unknown> }
> = {
  email: {
    path: "/api/benchmark/sendMail",
    body: (since) => ({
      to: "rocksnitish4@gmail.com",
      prompt: "Benchmark load test prompt for throughput measurement.",
      idempotency_key: `bench-${since.getTime()}-[<id>]`,
      priority: 5,
    }),
  },
  ai: {
    path: "/api/benchmark/aiResponse",
    body: (since) => ({
      prompt: "Benchmark load test prompt for throughput measurement.",
      idempotency_key: `bench-${since.getTime()}-[<id>]`,
      priority: 5,
    }),
  },
};

function buildImageBody(): Buffer {
  const file = readFileSync(IMAGE_FIXTURE_PATH);
  return Buffer.concat([
    Buffer.from(
      `--${MULTIPART_BOUNDARY}\r\nContent-Disposition: form-data; name="image"; filename="test-image.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
    ),
    file,
    Buffer.from(`\r\n--${MULTIPART_BOUNDARY}--\r\n`),
  ]);
}

async function waitForDrain(
  jobType: BenchmarkJobType,
  since: Date,
  userId: string,
  runId: string,
): Promise<boolean> {
  const deadline = Date.now() + DRAIN_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const inFlight = await benchmarkRepo.countInFlight(jobType, since, userId, runId);

    if (inFlight === 0) {
      return true;
    }

    await new Promise((r) => setTimeout(r, DRAIN_POLL_MS));
  }

  return false;
}

export async function runBenchmark(
  jobType: BenchmarkJobType,
  cookie: string,
  userId: string,
): Promise<BenchmarkResult> {
  const lockKey = `${userId}:${jobType}`;
  if (runningBenchmarks.has(lockKey)) {
    throw new Error("A benchmark for this job type is already running.");
  }
  runningBenchmarks.add(lockKey);

  const runId = randomUUID();
  const since = new Date();
  let requestNumber = 0;

  try {
    await benchmarkRepo.markBenchmarkRunning({ userId, runId, benchmarkType: jobType });
    const config = BENCHMARK_CONFIG[jobType];
    const result =
      jobType === "image"
        ? await autocannon({
            url: `${BASE_URL}/api/benchmark/imageProcessing`,
            method: "POST",
            connections: config.connections,
            amount: config.amount,
            timeout: config.timeout,
            headers: {
              "content-type": `multipart/form-data; boundary=${MULTIPART_BOUNDARY}`,
              "x-job-priority": "5",
              cookie,
            },
            body: buildImageBody(),
            requests: [
              {
                setupRequest: (request) => {
                  requestNumber++;
                  request.headers = {
                    ...request.headers,
                    idempotency_key: `bench-${runId}-${requestNumber}`,
                  };
                  return request;
                },
              },
            ],
          })
        : await autocannon({
            url: `${BASE_URL}${TARGET[jobType].path}`,
            method: "POST",
            connections: config.connections,
            amount: config.amount,
            timeout: config.timeout,
            headers: { "content-type": "application/json", cookie },
            requests: [
              {
                setupRequest: (request) => {
                  requestNumber++;
                  request.body = JSON.stringify({
                    ...TARGET[jobType].body(since),
                    idempotency_key: `bench-${runId}-${requestNumber}`,
                  });
                  return request;
                },
              },
            ],
          });

    const drained = await waitForDrain(jobType, since, userId, runId);
    const db = await benchmarkRepo.getResults(jobType, since, userId, runId);

    const benchmarkResult: BenchmarkResult = {
      runId,
      jobType,
      requestsSent: result.requests.sent,
      accepted: result["2xx"],
      rejected: result["4xx"] + result["5xx"],
      ratePerSec: result.requests.average,
      dbTotal: db.dbTotal,
      p50Ms: db.p50Ms,
      p95Ms: db.p95Ms,
      p99Ms: db.p99Ms,
      sampleSize: db.sampleSize,
      matches:
        drained &&
        result.requests.sent > 0 &&
        result["2xx"] > 0 &&
        db.dbTotal === result["2xx"],
    };

    await benchmarkRepo.saveCompletedBenchmark({
      userId,
      runId,
      benchmarkType: jobType,
      requestsSent: benchmarkResult.requestsSent,
      accepted: benchmarkResult.accepted,
      rejected: benchmarkResult.rejected,
      ratePerSec: benchmarkResult.ratePerSec,
      dbTotal: benchmarkResult.dbTotal,
      matches: benchmarkResult.matches,
      p50Ms: benchmarkResult.p50Ms,
      p95Ms: benchmarkResult.p95Ms,
      p99Ms: benchmarkResult.p99Ms,
      sampleSize: benchmarkResult.sampleSize,
    });

    return benchmarkResult;
  } catch (error) {
    await benchmarkRepo.markBenchmarkFailed(
      userId,
      jobType,
      runId,
      error instanceof Error ? error.message : "Benchmark failed.",
    );
    throw error;
  } finally {
    runningBenchmarks.delete(lockKey);
  }
}

//  BATCH BENCHMARK //
const PROMPT = "Benchmark load test prompt for throughput measurement.";

const BENCHMARK_STEPS: BatchStep[] = [
  { type: "ai", data: { prompt: PROMPT } },
  { type: "mail", data: { to: "rocksnitish4@gmail.com", prompt: PROMPT } },
  { type: "image", data: { uploadedImageKey: "" } },
];

async function resolveImageStep(
  steps: BatchStep[],
  cookie: string,
): Promise<BatchStep[]> {
  const res = await fetch(`${BASE_URL}/api/batchJob/uploadImage`, {
    method: "POST",
    headers: {
      "content-type": `multipart/form-data; boundary=${MULTIPART_BOUNDARY}`,
      cookie,
    },
    body: new Uint8Array(buildImageBody()),
  });
  const body = (await res.json()) as {
    data?: { key: string };
    message?: string;
  };
  if (!res.ok || !body.data?.key) {
    throw new Error(body.message ?? "Benchmark image upload failed.");
  }
  const uploadedImageKey = body.data.key;

  return steps.map((step) =>
    step.type === "image"
      ? { type: "image" as const, data: { uploadedImageKey } }
      : step,
  );
}

async function waitForBatchDrain(since: Date, userId: string, runId: string): Promise<void> {
  const deadline = Date.now() + DRAIN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const inFlight = await benchmarkRepo.getBatchInFlightCount(since, userId, runId);
    if (inFlight === 0) return;
    await new Promise((r) => setTimeout(r, DRAIN_POLL_MS));
  }
}

export async function runBatchBenchmark(
  cookie: string,
  userId: string,
): Promise<BatchBenchmarkResult> {
  const lockKey = `${userId}:batch`;
  if (runningBenchmarks.has(lockKey)) {
    throw new Error("A batch benchmark is already running.");
  }
  runningBenchmarks.add(lockKey);

  const runId = randomUUID();
  const since = new Date();
  try {
    await benchmarkRepo.markBenchmarkRunning({ userId, runId, benchmarkType: "batch" });
    const steps = await resolveImageStep(BENCHMARK_STEPS, cookie);
    const config = BENCHMARK_CONFIG.batch;

    const result = await autocannon({
      url: `${BASE_URL}/api/benchmark/createBatchJob`,
      method: "POST",
      connections: config.connections,
      amount: config.amount,
      timeout: config.timeout,
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ benchmarkRunId: runId, steps }),
    });

    await waitForBatchDrain(since, userId, runId);
    const db = await benchmarkRepo.getBatchResults(since, userId, runId);

    const benchmarkResult: BatchBenchmarkResult = {
      runId,
      stepTypes: BENCHMARK_STEPS.map((step) => step.type),
      requestsSent: result.requests.sent,
      accepted: result["2xx"],
      rejected: result["4xx"] + result["5xx"],
      ratePerSec: result.requests.average,
      dbTotal: db.dbTotal,
      matches: db.dbTotal === result["2xx"],
      p50Ms: db.p50Ms,
      p95Ms: db.p95Ms,
      p99Ms: db.p99Ms,
      sampleSize: db.sampleSize,
    };

    await benchmarkRepo.saveCompletedBenchmark({
      userId,
      runId,
      benchmarkType: "batch",
      requestsSent: benchmarkResult.requestsSent,
      accepted: benchmarkResult.accepted,
      rejected: benchmarkResult.rejected,
      ratePerSec: benchmarkResult.ratePerSec,
      dbTotal: benchmarkResult.dbTotal,
      matches: benchmarkResult.matches,
      p50Ms: benchmarkResult.p50Ms,
      p95Ms: benchmarkResult.p95Ms,
      p99Ms: benchmarkResult.p99Ms,
      sampleSize: benchmarkResult.sampleSize,
    });

    return benchmarkResult;
  } catch (error) {
    await benchmarkRepo.markBenchmarkFailed(
      userId,
      "batch",
      runId,
      error instanceof Error ? error.message : "Batch benchmark failed.",
    );
    throw error;
  } finally {
    runningBenchmarks.delete(lockKey);
  }
}
