import { beforeEach, describe, expect, it } from "vitest";
import { createAttemptKeys, sessionAttemptStore } from "./attempt-key";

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

  describe("kept in sessionStorage", () => {
    beforeEach(() => sessionStorage.clear());

    it("gives a new instance (a remounted page) the key of the attempt that was not finished", () => {
      const store = () => sessionAttemptStore("test.attempt");
      const before = createAttemptKeys(counter(), store());
      expect(before.keyFor("100000")).toBe("key-1");
      const after = createAttemptKeys(() => "fresh", store());
      expect(after.keyFor("100000")).toBe("key-1");
      // a different request is a different attempt, as ever
      expect(after.keyFor("200000")).toBe("fresh");
    });

    it("forgets the key on renew(), so the next attempt after a remount is a new one", () => {
      const before = createAttemptKeys(counter(), sessionAttemptStore("test.attempt"));
      before.keyFor("100000");
      before.renew();
      expect(sessionStorage.length).toBe(0);
      expect(createAttemptKeys(counter(), sessionAttemptStore("test.attempt")).keyFor("100000")).toBe("key-1");
    });

    it("stores the key and a digest of the request, never the request itself", () => {
      createAttemptKeys(counter(), sessionAttemptStore("test.attempt")).keyFor("100000");
      const raw = sessionStorage.getItem("test.attempt") ?? "";
      expect(raw).toContain("key-1");
      expect(raw).not.toContain("100000");
    });

    it("works without sessionStorage", () => {
      const keys = createAttemptKeys(counter(), { read: () => { throw new Error("blocked"); }, write: () => { throw new Error("blocked"); } });
      expect(keys.keyFor("x")).toBe("key-1");
      expect(keys.keyFor("x")).toBe("key-1");
    });
  });

  it("makes a new key after renew()", () => {
    const keys = createAttemptKeys(counter());
    keys.keyFor("");
    keys.renew();
    expect(keys.keyFor("")).toBe("key-2");
  });
});
