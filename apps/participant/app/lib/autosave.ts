import type { SessionData } from "@mtool/schemas";

export type SaveStatus = "idle" | "saved" | "retrying";

export interface AutosaveOptions<K extends string> {
  /** The upload with the current results of the changed screens, or null when there is nothing to send. */
  build: (keys: K[]) => SessionData | null;
  send: (data: SessionData) => Promise<boolean>;
  onStatus: (status: SaveStatus) => void;
  delay?: number;
  retryDelay?: number;
}

/** Uploads changed screens a while after the last change, and retries until the upload succeeds. */
export class Autosave<K extends string> {
  private readonly dirty = new Set<K>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = 0;
  private again = false;

  private readonly o: AutosaveOptions<K>;

  constructor(o: AutosaveOptions<K>) {
    this.o = o;
  }

  change(key: K) {
    this.dirty.add(key);
    this.schedule(this.o.delay ?? 2000);
  }

  /**
   * Uploads what has changed right away, e.g. when leaving a screen. When the page is closing
   * (`exit`) it does not wait for an earlier upload, since the page may be gone by then; the
   * server keeps the newest version of a screen when the uploads arrive out of order.
   */
  flush(exit = false) {
    clearTimeout(this.timer);
    void this.save(exit);
  }

  dispose() {
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), ms);
  }

  private async save(exit = false) {
    if (this.pending && !exit) {
      this.again = true;
      return;
    }
    if (!this.dirty.size) return;
    const keys = [...this.dirty];
    this.dirty.clear();
    const data = this.o.build(keys);
    if (!data) return;
    this.pending++;
    const ok = await this.o.send(data);
    this.pending--;
    if (!ok) {
      this.again = false;
      for (const k of keys) this.dirty.add(k);
      this.o.onStatus("retrying");
      this.schedule(this.o.retryDelay ?? 5000);
    } else if (this.again && this.dirty.size) {
      this.again = false;
      void this.save();
    } else if (!this.pending && !this.dirty.size) {
      this.again = false;
      this.o.onStatus("saved");
    }
  }
}
