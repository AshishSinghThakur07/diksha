import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import api from './api';

export const operations = {
  get: (path, params, signal) => api.get(path, { params, signal }).then(({ data }) => data.data),
  send: (method, url, data, config) => api.request({ ...config, method, url, data }).then((response) => response.data?.data),
};

export function useOperations(path, params, { key, enabled = true, ...options } = {}) {
  return useQuery({
    queryKey: ['operations', path, key, params],
    queryFn: ({ signal }) => operations.get(path, params, signal),
    enabled,
    retry: false,
    ...options,
  });
}

export function usePublicBrand() {
  return useOperations('/public/branding', undefined, { staleTime: 60_000 });
}

export function useWorkspaceBrand() {
  const { user } = useAuth();
  return useOperations('/workspace/branding', undefined, {
    key: user?.instituteId, enabled: Boolean(user && user.role !== 'super_admin'), staleTime: 60_000,
  });
}

export async function downloadCollections(params) {
  const { data } = await api.get('/platform/analytics.csv', { params, responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'diksha-saas-collections.csv';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
