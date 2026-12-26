import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { benchmarkApi } from '../api/benchmarkApi';
import { toast } from 'sonner';
import { useAuthStore } from '../../auth/state/useAuthStore';

export const useJobBenchmark = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  return useMutation({
    mutationFn: (jobType: 'email' | 'ai' | 'image') => benchmarkApi.runJobBenchmark(jobType),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['benchmark-results', user?.id] });
      toast.success('Benchmark Completed', {
        description: `${data.jobType.toUpperCase()} benchmark: ${data.ratePerSec} req/sec, P99: ${data.p99Ms}ms`,
      });
    },
    onError: (err: any) => {
      toast.error('Benchmark Error', {
        description: err.response?.data?.message || err.message,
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
        description: `Batch Flow benchmark: ${data.ratePerSec} req/sec, P99: ${data.p99Ms}ms`,
      });
    },
    onError: (err: any) => {
      toast.error('Batch Benchmark Error', {
        description: err.response?.data?.message || err.message,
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
