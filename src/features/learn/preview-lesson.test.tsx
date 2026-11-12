import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let status: "loading" | "signedIn" | "signedOut" = "signedOut";
let error: unknown = null;
const retry = vi.fn();
vi.mock("@/features/auth", () => ({ useSession: () => ({ status, error, retry }) }));
vi.mock("./lesson-view", () => ({ LessonView: ({ preview, visitor }: { preview?: boolean; visitor?: boolean }) => <div data-testid="lesson" data-preview={String(preview)} data-visitor={String(visitor)} /> }));

import { PreviewLesson } from "./preview-lesson";

describe("PreviewLesson", () => {
  it("opens the lesson for a signed-out visitor, without asking them to sign in first", () => {
    status = "signedOut";
    render(<PreviewLesson slug="intro" lessonId="l1" />);
    expect(screen.getByTestId("lesson")).toHaveAttribute("data-preview", "true");
    expect(screen.getByTestId("lesson")).toHaveAttribute("data-visitor", "true");
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the course" })).toHaveAttribute("href", "/courses/intro");
  });

  it("opens it for a signed-in learner too, and waits while the session is being restored", () => {
    status = "loading";
    const { rerender } = render(<PreviewLesson slug="intro" lessonId="l1" />);
    expect(screen.queryByTestId("lesson")).not.toBeInTheDocument();
    status = "signedIn";
    rerender(<PreviewLesson slug="intro" lessonId="l1" />);
    expect(screen.getByTestId("lesson")).toBeInTheDocument();
  });

  it("does not wait forever when restoring the session failed: it says so and offers Retry", async () => {
    status = "loading";
    error = new Error("network down");
    render(<PreviewLesson slug="intro" lessonId="l1" />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    screen.getByRole("button", { name: "Retry" }).click();
    expect(retry).toHaveBeenCalledTimes(1);
    error = null;
  });
});
