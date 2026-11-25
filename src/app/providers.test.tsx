import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  E2eHook: () => null,
  onSessionEnded: () => () => undefined,
  StepUpDialog: () => null,
}));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));

import { useUploadEngine } from "@/lib/upload/provider";
import { Providers } from "./providers";

function Probe({ name }: { name: string }) {
  const engine = useUploadEngine();
  return <p data-testid={name}>{engine ? "has engine" : "none"}</p>;
}

describe("Providers", () => {
  it("owns the upload engine above every layout, so an upload survives a move between the member and studio areas", () => {
    // Each layout renders its own subtree under Providers; both must find the same engine without mounting a provider of their own.
    const seen: unknown[] = [];
    function Capture() {
      seen.push(useUploadEngine());
      return null;
    }
    const { rerender } = render(
      <Providers>
        <Probe name="studio" />
        <Capture />
      </Providers>,
    );
    expect(screen.getByTestId("studio")).toHaveTextContent("has engine");
    rerender(
      <Providers>
        <Probe name="member" />
        <Capture />
      </Providers>,
    );
    expect(screen.getByTestId("member")).toHaveTextContent("has engine");
    expect(new Set(seen).size).toBe(1);
  });
});
