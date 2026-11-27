// client/src/utils/queryClient.js
// Singleton TanStack QueryClient shared across App and session cleanup handlers (Module 23).

import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default queryClient;
