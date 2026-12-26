import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Play, Info, Loader2, BarChart2, Zap, AlertTriangle } from 'lucide-react';
import { Button } from '../../../shared/components/Button';
import { BenchmarkStatBoxes } from './BenchmarkStatBoxes';
import { useJobBenchmark, useBatchBenchmark, useBenchmarkResults } from '../hooks/useBenchmarks';
import { formatBenchmarkNumber } from './benchmarkFormat';
import styles from './AnalyticsPage.module.css';

type BenchmarkType = 'ai' | 'email' | 'image' | 'batch';

const BENCHMARK_OPTIONS: { type: BenchmarkType; label: string }[] = [
  { type: 'ai', label: 'AI' },
  { type: 'email', label: 'Email' },
  { type: 'image', label: 'Image' },
  { type: 'batch', label: 'Batch' },
];

export const AnalyticsPage: React.FC = () => {
  const [selectedBenchmark, setSelectedBenchmark] = useState<BenchmarkType>('ai');
  const jobBenchmarkMutation = useJobBenchmark();
  const batchBenchmarkMutation = useBatchBenchmark();
  const benchmarkResultsQuery = useBenchmarkResults();
  const savedResults = benchmarkResultsQuery.data ?? [];
  const selectedResult = savedResults.find((result) => result.jobType === selectedBenchmark);

  const latencyData = [
    { name: 'Email Queue', jobType: 'email' },
    { name: 'AI LLM Queue', jobType: 'ai' },
    { name: 'Image Processing', jobType: 'image' },
    { name: 'Batch Flow Chain', jobType: 'batch' },
  ].map((item) => {
    const saved = savedResults.find((result) => result.jobType === item.jobType);
    const benchmarkRunning =
      (jobBenchmarkMutation.isPending && jobBenchmarkMutation.variables === item.jobType) ||
      (batchBenchmarkMutation.isPending && item.jobType === 'batch') ||
      (jobBenchmarkMutation.isError && jobBenchmarkMutation.variables === item.jobType) ||
      (batchBenchmarkMutation.isError && item.jobType === 'batch');
    const completed = saved?.status === 'completed' && !benchmarkRunning;
    const asChartValue = (value: number | null | undefined) =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    return {
      name: item.name,
      p50: completed ? asChartValue(saved?.p50Ms) : null,
      p95: completed ? asChartValue(saved?.p95Ms) : null,
      p99: completed ? asChartValue(saved?.p99Ms) : null,
    };
  });

  const isRunning = jobBenchmarkMutation.isPending || batchBenchmarkMutation.isPending;
  const selectedBenchmarkIsRunning =
    (jobBenchmarkMutation.isPending && jobBenchmarkMutation.variables === selectedBenchmark) ||
    (batchBenchmarkMutation.isPending && selectedBenchmark === 'batch');
  const selectedBenchmarkHasFailed =
    (jobBenchmarkMutation.isError && jobBenchmarkMutation.variables === selectedBenchmark) ||
    (batchBenchmarkMutation.isError && selectedBenchmark === 'batch');
  const chartNumberFormatter = (value: unknown) => formatBenchmarkNumber(value);
  const chartTooltipFormatter = (value: unknown) => `${formatBenchmarkNumber(value)} ms`;

  const runSingleBenchmark = async (type: 'email' | 'ai' | 'image') => {
    setSelectedBenchmark(type);
    try {
      await jobBenchmarkMutation.mutateAsync(type);
    } catch {
      // Mutation errors are reported by the benchmark hook.
    }
  };

  const runBatchTest = async () => {
    setSelectedBenchmark('batch');
    try {
      await batchBenchmarkMutation.mutateAsync();
    } catch {
      // Mutation errors are reported by the benchmark hook.
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.title}>System Benchmarks & Latency Analytics</h2>
        <p className={styles.subtitle}>
          Execute live load-testing simulations against QueueForge job endpoints to measure latency percentiles and throughput.
        </p>
      </div>

      {/* Warning / Informational Banner */}
      <div className={styles.noticeBanner}>
        <Info size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} />
        <span>
          <strong>Note:</strong> Benchmark simulations run real jobs synchronously against background workers. Tests can take several seconds to execute and reconcile.
        </span>
      </div>

      {benchmarkResultsQuery.isError && (
        <div className={styles.noticeBanner}>
          <AlertTriangle size={20} style={{ color: 'var(--status-failed-text)', flexShrink: 0 }} />
          <span>Saved benchmark results could not be loaded. Please try again.</span>
        </div>
      )}

      {/* Controls Grid */}
      <div className={styles.controlsGrid}>
        <div className={styles.benchmarkCard}>
          <div>
            <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              Email Job Benchmark
            </h4>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Tests 2-stage AI drafting and email worker pipeline throughput.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={jobBenchmarkMutation.isPending && jobBenchmarkMutation.variables === 'email'}
            disabled={isRunning}
            leftIcon={<Play size={14} />}
            onClick={() => runSingleBenchmark('email')}
          >
            Run Email Benchmark
          </Button>
        </div>

        <div className={styles.benchmarkCard}>
          <div>
            <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              AI Response Benchmark
            </h4>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Tests LLM generation queue concurrency and completion times.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={jobBenchmarkMutation.isPending && jobBenchmarkMutation.variables === 'ai'}
            disabled={isRunning}
            leftIcon={<Play size={14} />}
            onClick={() => runSingleBenchmark('ai')}
          >
            Run AI Benchmark
          </Button>
        </div>

        <div className={styles.benchmarkCard}>
          <div>
            <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              Image Processing Benchmark
            </h4>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Tests WebP re-encoding and Backblaze B2 storage latency.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            isLoading={jobBenchmarkMutation.isPending && jobBenchmarkMutation.variables === 'image'}
            disabled={isRunning}
            leftIcon={<Play size={14} />}
            onClick={() => runSingleBenchmark('image')}
          >
            Run Image Benchmark
          </Button>
        </div>

        <div className={styles.benchmarkCard}>
          <div>
            <h4 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
              Batch Flow Benchmark
            </h4>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Tests BullMQ FlowProducer multi-step job creation rate.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            isLoading={batchBenchmarkMutation.isPending}
            disabled={isRunning}
            leftIcon={<Zap size={14} />}
            onClick={runBatchTest}
          >
            Run Batch Benchmark
          </Button>
        </div>
      </div>

      <section className={styles.detailsSection} aria-labelledby="benchmark-details-title">
        <div className={styles.detailsHeader}>
          <div>
            <h3 id="benchmark-details-title" className={styles.chartTitle}>Benchmark Details</h3>
            <p className={styles.detailsSubtitle}>Choose a saved run to review its metrics.</p>
          </div>
          <div className={styles.benchmarkTabs} role="tablist" aria-label="Select benchmark details">
            {BENCHMARK_OPTIONS.map((option) => (
              <button
                key={option.type}
                type="button"
                role="tab"
                id={`benchmark-tab-${option.type}`}
                aria-selected={selectedBenchmark === option.type}
                aria-controls="benchmark-details-panel"
                className={`${styles.benchmarkTab} ${
                  selectedBenchmark === option.type ? styles.benchmarkTabSelected : ''
                }`}
                onClick={() => setSelectedBenchmark(option.type)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div
          id="benchmark-details-panel"
          role="tabpanel"
          aria-labelledby={`benchmark-tab-${selectedBenchmark}`}
        >
          {benchmarkResultsQuery.isLoading ? (
            <p className={styles.detailsMessage} role="status">Loading saved benchmark results…</p>
          ) : benchmarkResultsQuery.isError ? (
            <p className={styles.detailsMessage} role="alert">Saved benchmark details are unavailable.</p>
          ) : selectedBenchmarkIsRunning || selectedResult?.status === 'running' ? (
            <p className={styles.detailsMessage} role="status">
              This benchmark is running. Its results will appear when it completes.
            </p>
          ) : selectedBenchmarkHasFailed ? (
            <p className={styles.detailsMessage} role="alert">
              Benchmark failed. Saved metrics are being refreshed.
            </p>
          ) : !selectedResult ? (
            <p className={styles.detailsMessage}>No benchmark results available yet.</p>
          ) : selectedResult.status === 'failed' ? (
            <p className={styles.detailsMessage} role="alert">
              Benchmark failed{selectedResult.error ? `: ${selectedResult.error}` : '.'}
            </p>
          ) : selectedResult.status === 'completed' ? (
            <BenchmarkStatBoxes result={selectedResult} />
          ) : (
            <p className={styles.detailsMessage} role="status">
              Benchmark result status is unavailable; metrics are not shown.
            </p>
          )}
        </div>
      </section>

      {/* Recharts Latency Bar Chart */}
      <div className={styles.chartCard}>
        <div className={styles.chartHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BarChart2 size={20} style={{ color: 'var(--primary)' }} />
            <h3 className={styles.chartTitle}>Latency Percentile Distribution (ms)</h3>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Comparing P50, P95, and P99 metrics
          </span>
        </div>

        {isRunning ? (
          <div className={styles.loadingOverlay}>
            <Loader2 className="spinner" size={32} style={{ color: 'var(--primary)' }} />
            <span>Executing synchronous load test simulation...</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Submitting test payloads & waiting for database reconciliation...
            </span>
          </div>
        ) : (
          <div style={{ width: '100%', height: 340 }}>
            <ResponsiveContainer>
              <BarChart data={latencyData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                <YAxis
                  stroke="var(--text-secondary)"
                  fontSize={12}
                  unit="ms"
                  tickFormatter={chartNumberFormatter}
                />
                <Tooltip
                  formatter={chartTooltipFormatter}
                  contentStyle={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-medium)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Legend />
                <Bar dataKey="p50" name="P50 Latency (ms)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="p95" name="P95 Latency (ms)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="p99" name="P99 Latency (ms)" fill="#ec4899" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};
