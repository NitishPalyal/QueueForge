import type { Step } from "../batchJob/batchJob.zodSchema.ts";

export type BenchmarkJobType = "email" | "ai" | "image";

export interface BenchmarkResult {
  runId: string;
  jobType: BenchmarkJobType;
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
}

export type BatchStep = Step;

export interface BatchBenchmarkResult {
  runId: string;
  stepTypes: BatchStep["type"][];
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
}
