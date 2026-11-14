"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, E2eHook, StepUpDialog } from "@/features/auth";
import { makeQueryClient } from "@/lib/api";
import { UploadProvider } from "@/lib/upload";

export function Providers({ children, nonce }: { children: ReactNode; nonce?: string }) {
  // One client per browser session; created lazily so it is never shared between server requests.
  const [queryClient] = useState(makeQueryClient);
  return (
    <ThemeProvider nonce={nonce} attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {/* Above every layout, so an upload keeps going between the member and studio areas. */}
          <UploadProvider>{children}</UploadProvider>
          <StepUpDialog />
          <E2eHook />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
