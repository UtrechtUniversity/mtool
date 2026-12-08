import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosave, type SaveStatus } from "./autosave.ts";

describe("Autosave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Surya's version showed "Progress saved successfully!" before the save had finished (#75).
  it("reports saved only after the upload succeeded, and never for a failed one", async () => {
    const statuses: SaveStatus[] = [];
    let finish: (ok: boolean) => void = () => undefined;
    const send = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const saver = new Autosave<"mapping1">({ build: () => ({ id: "p1", duration: 1 }), send, onStatus: (s) => statuses.push(s), delay: 10, retryDelay: 10 });

    saver.change("mapping1");
    await vi.advanceTimersByTimeAsync(10);
    expect(send).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual([]);

    finish(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual(["retrying"]);

    await vi.advanceTimersByTimeAsync(10);
    expect(send).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["retrying"]);
    finish(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual(["retrying", "saved"]);
    saver.dispose();
  });
});
