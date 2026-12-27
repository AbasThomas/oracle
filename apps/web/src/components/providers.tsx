"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ConnectionNotice } from "@/components/oracle/connection-notice";
import { ApiError } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { isAway, subscribeConnection } from "@/lib/connection";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // "Not found" and "not allowed" won't change by asking again.
            retry: (count, e) => !(e instanceof ApiError && (e.unreachable || (e.status >= 400 && e.status < 500))) && count < 1,
          },
        },
      })
  );
  // Whatever failed to load while the server was away loads now.
  useEffect(() => subscribeConnection(() => void (!isAway() && queryClient.invalidateQueries())), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {children}
        <ConnectionNotice />
      </AuthProvider>
    </QueryClientProvider>
  );
}
