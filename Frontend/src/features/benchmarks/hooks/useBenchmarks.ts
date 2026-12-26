import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { benchmarkApi } from '../api/benchmarkApi';
import { toast } from 'sonner';
import { useAuthStore } from '../../auth/state/useAuthStore';
import { formatBenchmarkNumber } from '../components/benchmarkFormat';
import { isAxiosError } from 'axios';

function getBenchmarkErrorMessage(error: unknown): string {
  if (isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? error.message;
  }

  return error instanceof Error ? error.message : 'Benchmark execution failed.';
}

export const useJobBenchmark = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  return useMutation({
    mutationFn: (jobType: 'email' | 'ai' | 'image') => benchmarkApi.runJobBenchmark(jobType),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['benchmark-results', user?.id] });
      toast.success('Benchmark Completed', {
        description: `${data.jobType.toUpperCase()} benchmark: ${formatBenchmarkNumber(data.ratePerSec)} req/sec, P99: ${formatBenchmarkNumber(data.p99Ms)}ms`,
      });
    },
    onError: (err: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ['benchmark-results', user?.id] });
      toast.error('Benchmark Error', {
        description: getBenchmarkErrorMessage(err),
      });
    },
  });
};

export const useBatchBenchmark = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  return useMutation({
    mutationFn: () => benchmarkApi.runBatchBenchmark(),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['benchmark-results', user?.id] });
      toast.success('Batch Benchmark Completed', {
        description: `Batch Flow benchmark: ${formatBenchmarkNumber(data.ratePerSec)} req/sec, P99: ${formatBenchmarkNumber(data.p99Ms)}ms`,
      });
    },
    onError: (err: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ['benchmark-results', user?.id] });
      toast.error('Batch Benchmark Error', {
        description: getBenchmarkErrorMessage(err),
      });
    },
  });
};

export const useBenchmarkResults = () => {
  const user = useAuthStore((state) => state.user);
  return useQuery({
    queryKey: ['benchmark-results', user?.id],
    queryFn: benchmarkApi.getLatestResults,
  });
};
