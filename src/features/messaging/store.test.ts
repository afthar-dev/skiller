import { beforeEach, describe, expect, it } from "vitest";
import { addMessages, catchUpFrom, getThread, ingest, markCaughtUp, newestId, resetMessaging, setStreamStatus, getStreamStatus } from "./store";
import { message } from "./test-support";

beforeEach(() => resetMessaging());

describe("message store", () => {
  it("keeps one copy of a message that arrives from several places", () => {
    expect(addMessages("c1", [message("m1")])).toBe(true);
    expect(addMessages("c1", [message("m1"), message("m2")])).toBe(true);
    expect(addMessages("c1", [message("m2")])).toBe(false);
    expect(getThread("c1").map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("orders by the API timestamp, then by id", () => {
    const t = "2026-11-13T09:00:00.000Z";
    addMessages("c1", [message("m3", { createdAt: "2026-11-13T09:05:00.000Z" }), message("mb", { createdAt: t }), message("ma", { createdAt: t })]);
    expect(getThread("c1").map((m) => m.id)).toEqual(["ma", "mb", "m3"]);
  });

  it("takes the newer copy of a message that changed (hidden by a moderator)", () => {
    addMessages("c1", [message("m1")]);
    addMessages("c1", [message("m1", { body: null, status: "HIDDEN" })]);
    expect(getThread("c1")[0]).toMatchObject({ body: null, status: "HIDDEN" });
  });

  it("keeps threads apart and ignores a message that names another conversation", () => {
    addMessages("c1", [message("m1"), message("m2", { conversationId: "c2" })]);
    expect(getThread("c1")).toHaveLength(1);
    expect(getThread("c2")).toHaveLength(0);
  });

  it("knows the newest id for ?after=", () => {
    expect(newestId("c1")).toBeNull();
    addMessages("c1", [message("m1"), message("m9")]);
    expect(newestId("c1")).toBe("m9");
  });

  it("the watermark follows catch-up results only, never stream events (a dropped message must stay fetchable)", () => {
    addMessages("c1", [message("m1"), message("m2")]);
    markCaughtUp("c1", "m2");
    setStreamStatus("live");
    markCaughtUp("c1", "m2");
    ingest("c1", message("m4")); // m3 was lost between m2 and m4
    expect(getThread("c1").map((m) => m.id)).toEqual(["m1", "m2", "m4"]);
    expect(catchUpFrom("c1")).toBe("m2");
    markCaughtUp("c1", "m4"); // a catch-up that returned up to m4 vouches for it
    expect(catchUpFrom("c1")).toBe("m4");
  });

  it("forgets everything on reset", () => {
    addMessages("c1", [message("m1")]);
    setStreamStatus("live");
    resetMessaging();
    expect(getThread("c1")).toHaveLength(0);
    expect(getStreamStatus()).toBe("connecting");
  });
});
