import { prisma } from "../config/config.database.ts";
import type { BenchmarkJobType } from "./benchmark.types.ts";

const QUEUE_NAME: Record<BenchmarkJobType, string> = {
  email: "mailQueue",
  ai: "aiQueue",
  image: "imageQueue",
};

export async function countInFlight(
  jobType: BenchmarkJobType,
  since: Date,
  userId: string,
  runId: string,
): Promise<number> {
  const keyPrefix = `bench-${runId}-`;
  const rows = await prisma.$queryRaw<{ inFlight: number }[]>`
    SELECT COUNT(*)::int AS "inFlight"
    FROM jobs
    WHERE created_at >= ${since}
      AND queue_name = ${QUEUE_NAME[jobType]}
      AND user_id = ${userId}
      AND idempotency_key LIKE ${keyPrefix + "%"}
      AND status IN ('pending', 'active')
  `;
  return rows[0]?.inFlight ?? 0;
}

export async function getResults(
  jobType: BenchmarkJobType,
  since: Date,
  userId: string,
  runId: string,
): Promise<{
  dbTotal: number;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  sampleSize: number;
}> {
  const queueName = QUEUE_NAME[jobType];
  const keyPrefix = `bench-${runId}-`;

  const statusRows = await prisma.$queryRaw<{ count: number }[]>`
    SELECT COUNT(*)::int AS count
    FROM jobs
    WHERE created_at >= ${since}
      AND queue_name = ${queueName}
      AND user_id = ${userId}
      AND idempotency_key LIKE ${keyPrefix + "%"}
      AND status = 'completed'
  `;

  const latencyRows = await prisma.$queryRaw<
    {
      p50_ms: number | null;
      p95_ms: number | null;
      p99_ms: number | null;
      sample_size: number;
    }[]
  >`
    SELECT
      percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p50_ms,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p95_ms,
      percentile_cont(0.99) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p99_ms,
      COUNT(*)::int AS sample_size
    FROM jobs
    WHERE created_at >= ${since}
      AND queue_name = ${queueName}
      AND user_id = ${userId}
      AND idempotency_key LIKE ${keyPrefix + "%"}
      AND status = 'completed'
  `;

  const latency = latencyRows[0];

  return {
    dbTotal: statusRows[0]?.count ?? 0,
    p50Ms: latency?.p50_ms ?? null,
    p95Ms: latency?.p95_ms ?? null,
    p99Ms: latency?.p99_ms ?? null,
    sampleSize: latency?.sample_size ?? 0,
  };
}

export async function getBatchInFlightCount(
  since: Date,
  userId: string,
  runId: string,
): Promise<number> {
  const rows = await prisma.$queryRaw<{ inFlight: number }[]>`
    SELECT COUNT(*)::int AS "inFlight"
    FROM batches
    WHERE created_at >= ${since}
      AND user_id = ${userId}
      AND payload->>'benchmarkRunId' = ${runId}
      AND status IN ('pending', 'active')
  `;
  return rows[0]?.inFlight ?? 0;
}

export async function getBatchResults(since: Date, userId: string, runId: string): Promise<{
  dbTotal: number;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  sampleSize: number;
}> {
  const statusRows = await prisma.$queryRaw<{ count: number }[]>`
    SELECT COUNT(*)::int AS count
    FROM batches
    WHERE created_at >= ${since}
      AND user_id = ${userId}
      AND payload->>'benchmarkRunId' = ${runId}
      AND status = 'completed'
  `;

  const latencyRows = await prisma.$queryRaw<
    {
      p50_ms: number | null;
      p95_ms: number | null;
      p99_ms: number | null;
      sample_size: number;
    }[]
  >`
    SELECT
      percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p50_ms,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p95_ms,
      percentile_cont(0.99) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (completed_at - created_at)) * 1000) AS p99_ms,
      COUNT(*)::int AS sample_size
    FROM batches
    WHERE created_at >= ${since}
      AND user_id = ${userId}
      AND payload->>'benchmarkRunId' = ${runId}
      AND status = 'completed'
  `;

  const latency = latencyRows[0];
  return {
    dbTotal: statusRows[0]?.count ?? 0,
    p50Ms: latency?.p50_ms ?? null,
    p95Ms: latency?.p95_ms ?? null,
    p99Ms: latency?.p99_ms ?? null,
    sampleSize: latency?.sample_size ?? 0,
  };
}

export async function markBenchmarkRunning(data: {
  userId: string;
  runId: string;
  benchmarkType: BenchmarkJobType | "batch";
}) {
  return prisma.userBenchmark.upsert({
    where: {
      userId_benchmarkType: {
        userId: data.userId,
        benchmarkType: data.benchmarkType,
      },
    },
    create: {
      userId: data.userId,
      runId: data.runId,
      benchmarkType: data.benchmarkType,
      status: "running",
    },
    update: {
      runId: data.runId,
      status: "running",
      requestsSent: 0,
      accepted: 0,
      rejected: 0,
      ratePerSec: 0,
      dbTotal: 0,
      matches: false,
      p50Ms: null,
      p95Ms: null,
      p99Ms: null,
      sampleSize: 0,
      error: null,
    },
  });
}

export async function saveCompletedBenchmark(data: {
  userId: string;
  runId: string;
  benchmarkType: BenchmarkJobType | "batch";
  requestsSent: number;
  accepted: number;
  rejected: number;
  ratePerSec: number;
  dbTotal: number;
  matches: boolean;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  sampleSize: number;
}) {
  return prisma.userBenchmark.update({
    where: {
      userId_benchmarkType: {
        userId: data.userId,
        benchmarkType: data.benchmarkType,
      },
    },
    data: {
      runId: data.runId,
      status: "completed",
      userId: data.userId,
      requestsSent: data.requestsSent,
      accepted: data.accepted,
      rejected: data.rejected,
      ratePerSec: data.ratePerSec,
      dbTotal: data.dbTotal,
      matches: data.matches,
      p50Ms: data.p50Ms,
      p95Ms: data.p95Ms,
      p99Ms: data.p99Ms,
      sampleSize: data.sampleSize,
      error: null,
    },
  });
}

export async function markBenchmarkFailed(
  userId: string,
  benchmarkType: BenchmarkJobType | "batch",
  runId: string,
  error: string,
) {
  return prisma.userBenchmark.updateMany({
    where: { userId, benchmarkType, runId },
    data: {
      status: "failed",
      requestsSent: 0,
      accepted: 0,
      rejected: 0,
      ratePerSec: 0,
      dbTotal: 0,
      matches: false,
      p50Ms: null,
      p95Ms: null,
      p99Ms: null,
      sampleSize: 0,
      error,
    },
  });
}

export async function getLatestResults(userId: string) {
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000);
  await prisma.userBenchmark.updateMany({
    where: {
      userId,
      status: "running",
      updatedAt: { lt: staleBefore },
    },
    data: {
      status: "failed",
      requestsSent: 0,
      accepted: 0,
      rejected: 0,
      ratePerSec: 0,
      dbTotal: 0,
      matches: false,
      p50Ms: null,
      p95Ms: null,
      p99Ms: null,
      sampleSize: 0,
      error: "Benchmark became stale while running.",
    },
  });

  const rows = await prisma.userBenchmark.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return rows;
}
