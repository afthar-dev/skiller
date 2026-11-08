import { describe, expect, it } from "vitest";
import { createAttemptKeys } from "./attempt-key";

const counter = () => {
  let n = 0;
  return () => `key-${++n}`;
};

describe("attempt keys", () => {
  it("gives the same key for the same request, however often it is asked", () => {
    const keys = createAttemptKeys(counter());
    expect(keys.keyFor("")).toBe("key-1");
    expect(keys.keyFor("")).toBe("key-1");
  });

  it("starts a new attempt when the request itself changed (the server refuses a key reused with another body)", () => {
    const keys = createAttemptKeys(counter());
    expect(keys.keyFor("")).toBe("key-1");
    expect(keys.keyFor("SAVE10")).toBe("key-2");
    expect(keys.keyFor("SAVE10")).toBe("key-2");
  });

  it("makes a new key after renew()", () => {
    const keys = createAttemptKeys(counter());
    keys.keyFor("");
    keys.renew();
    expect(keys.keyFor("")).toBe("key-2");
  });
});
