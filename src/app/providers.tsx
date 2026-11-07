"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, E2eHook, StepUpDialog } from "@/features/auth";
import { makeQueryClient } from "@/lib/api";

export function Providers({ children }: { children: ReactNode }) {
  // One client per browser session; created lazily so it is never shared between server requests.
  const [queryClient] = useState(makeQueryClient);
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {children}
          <StepUpDialog />
          <E2eHook />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
