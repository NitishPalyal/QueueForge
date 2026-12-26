CREATE TYPE "BenchmarkStatus" AS ENUM ('running', 'completed', 'failed');

CREATE TABLE "user_benchmarks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" VARCHAR(255) NOT NULL,
    "benchmark_type" VARCHAR(20) NOT NULL,
    "status" "BenchmarkStatus" NOT NULL DEFAULT 'running',
    "requests_sent" INTEGER NOT NULL DEFAULT 0,
    "accepted" INTEGER NOT NULL DEFAULT 0,
    "rejected" INTEGER NOT NULL DEFAULT 0,
    "rate_per_sec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "db_total" INTEGER NOT NULL DEFAULT 0,
    "matches" BOOLEAN NOT NULL DEFAULT false,
    "p50_ms" DOUBLE PRECISION,
    "p95_ms" DOUBLE PRECISION,
    "p99_ms" DOUBLE PRECISION,
    "sample_size" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "user_benchmarks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_benchmarks_run_id_key" ON "user_benchmarks"("run_id");
CREATE UNIQUE INDEX "user_benchmarks_user_id_benchmark_type_key"
ON "user_benchmarks"("user_id", "benchmark_type");
CREATE INDEX "user_benchmarks_user_id_created_at_idx"
ON "user_benchmarks"("user_id", "created_at" DESC);

ALTER TABLE "user_benchmarks"
ADD CONSTRAINT "user_benchmarks_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
