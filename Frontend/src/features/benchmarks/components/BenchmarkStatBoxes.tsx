import React from 'react';
import { Zap, Clock, CheckCircle2, AlertTriangle, Layers } from 'lucide-react';
import type { JobBenchmarkResult, BatchBenchmarkResult } from '../../../shared/types/api';
import styles from './BenchmarkStatBoxes.module.css';
import { formatBenchmarkNumber } from './benchmarkFormat';

interface BenchmarkStatBoxesProps {
  result?: JobBenchmarkResult | BatchBenchmarkResult | null;
}

export const BenchmarkStatBoxes: React.FC<BenchmarkStatBoxesProps> = ({ result }) => {
  if (!result) {
    return null;
  }

  return (
    <div className={styles.grid}>
      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>Throughput Rate</span>
          <Zap size={18} style={{ color: 'var(--primary)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.ratePerSec)}</div>
        <div className={styles.statSubtext}>Requests per second</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>P50 Latency</span>
          <Clock size={18} style={{ color: 'var(--secondary)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.p50Ms)}</div>
        <div className={styles.statSubtext}>Milliseconds</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>P95 Latency</span>
          <Clock size={18} style={{ color: 'var(--secondary)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.p95Ms)}</div>
        <div className={styles.statSubtext}>Milliseconds</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>P99 Latency</span>
          <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.p99Ms)}</div>
        <div className={styles.statSubtext}>Milliseconds</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>Sample Size</span>
          <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.sampleSize)}</div>
        <div className={styles.statSubtext}>Completed samples</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>DB Reconciliation</span>
          {result.matches ? (
            <CheckCircle2 size={18} style={{ color: 'var(--status-completed-text)' }} />
          ) : (
            <AlertTriangle size={18} style={{ color: 'var(--status-pending-text)' }} />
          )}
        </div>
        <div className={styles.statValue}>
          <span className={result.matches ? styles.passText : styles.failText}>
            {result.matches ? 'Reconciled' : 'Mismatch'}
          </span>
        </div>
        <div className={styles.statSubtext}>Completed database records match</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>Requests Sent</span>
          <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.requestsSent)}</div>
        <div className={styles.statSubtext}>Total requests in this run</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>Accepted Requests</span>
          <CheckCircle2 size={18} style={{ color: 'var(--status-completed-text)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.accepted)}</div>
        <div className={styles.statSubtext}>Successfully accepted</div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statHeader}>
          <span className={styles.statTitle}>Completed DB Jobs</span>
          <CheckCircle2 size={18} style={{ color: 'var(--status-completed-text)' }} />
        </div>
        <div className={styles.statValue}>{formatBenchmarkNumber(result.dbTotal)}</div>
        <div className={styles.statSubtext}>Completed persisted records</div>
      </div>
    </div>
  );
};
