import autocannon from "autocannon";
import { readFileSync } from "node:fs";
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

// Uses the benchmark routes, which skip the normal job creation rate limiter.
const TARGET: Record<
  "email" | "ai",
  { path: string; body: (since: Date) => Record<string, unknown> }
> = {
  email: {
    path: "/api/benchmark/sendMail",
    body: (since) => ({
      to: "loadtest@queueforge.test",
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
): Promise<boolean> {
  const deadline = Date.now() + DRAIN_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const inFlight = await benchmarkRepo.countInFlight(jobType, since, userId);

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
  connections = 10,
  durationSec = 20,
): Promise<BenchmarkResult> {
  const since = new Date();
  let imageRequestNumber = 0;

  const result =
    jobType === "image"
      ? await autocannon({
          url: `${BASE_URL}/api/benchmark/imageProcessing`,
          method: "POST",
          connections: 2,
          amount: 20,
          timeout: 60,
          headers: {
            "content-type": `multipart/form-data; boundary=${MULTIPART_BOUNDARY}`,
            "x-job-priority": "5",
            cookie,
          },
          body: buildImageBody(),
          requests: [
            {
              setupRequest: (request) => {
                imageRequestNumber++;

                request.headers = {
                  ...request.headers,
                  idempotency_key: `bench-${since.getTime()}-${imageRequestNumber}`,
                };

                return request;
              },
            },
          ],
        })
      : await autocannon({
          url: `${BASE_URL}${TARGET[jobType].path}`,
          method: "POST",
          connections,
          duration: durationSec,
          idReplacement: true,
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(TARGET[jobType].body(since)),
        });

  const drained = await waitForDrain(jobType, since, userId);

  const db = await benchmarkRepo.getResults(jobType, since, userId);

  return {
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
}

//  BATCH BENCHMARK //
const PROMPT = "Benchmark load test prompt for throughput measurement.";

const BENCHMARK_STEPS: BatchStep[] = [
  { type: "ai", data: { prompt: PROMPT } },
  { type: "mail", data: { to: "loadtest@queueforge.test", prompt: PROMPT } },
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
  const body = (await res.json()) as { data: { key: string } };

  return steps.map((step) =>
    step.type === "image"
      ? { type: "image" as const, data: { uploadedImageKey: body.data.key } }
      : step,
  );
}

async function waitForBatchDrain(since: Date, userId: string): Promise<void> {
  const deadline = Date.now() + DRAIN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const inFlight = await benchmarkRepo.getBatchInFlightCount(since, userId);
    if (inFlight === 0) return;
    await new Promise((r) => setTimeout(r, DRAIN_POLL_MS));
  }
}

export async function runBatchBenchmark(
  cookie: string,
  userId: string,
  connections = 10,
  durationSec = 20,
): Promise<BatchBenchmarkResult> {
  const since = new Date();
  const steps = await resolveImageStep(BENCHMARK_STEPS, cookie);

  const result = await autocannon({
    url: `${BASE_URL}/api/benchmark/createBatchJob`,
    method: "POST",
    connections,
    duration: durationSec,
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ steps }),
  });

  await waitForBatchDrain(since, userId);
  const db = await benchmarkRepo.getBatchResults(since, userId);

  return {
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
}
