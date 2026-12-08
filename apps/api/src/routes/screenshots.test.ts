import { unzipSync } from "fflate";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client.ts";
import { participantSessions } from "../db/schema.ts";
import { validSettings } from "../fixtures.ts";
import { loggedIn, testApp } from "../test-util.ts";

const layout = {
  width: 1280,
  height: 720,
  icons: [
    { name: "A", fixed: false, x: 500, y: 300, w: 60, h: 70 },
    { name: "B", fixed: false, x: 800, y: 500, w: 60, h: 70 },
  ],
};
const result = { start: "s", duration: 5, connections: [["A", "B", 2]] as [string, string, number][], layout };

describe.runIf(process.env.DATABASE_URL)("study screenshots", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const t = testApp(conn.db);
  afterAll(async () => {
    await t.app.close();
    await conn.close();
  });
  const inject = t.app.inject.bind(t.app);

  async function createStudy(cookie: string) {
    const res = await inject({ method: "POST", url: "/api/studies", payload: { settings: validSettings() }, headers: { cookie } });
    return (res.json() as { id: string }).id;
  }

  it("downloads a zip with an image per session and Mapping screen", async () => {
    const { cookie } = await loggedIn(t);
    const studyId = await createStudy(cookie);
    const post = (session: object) => inject({ method: "POST", url: "/api/session-data", payload: { studyId, session } });
    expect((await post({ id: "p1", startedAt: "2022-09-21T08:00:00.000Z", mapping1Result: result, mapping2Result: result })).statusCode).toBe(200);
    // A result of the reference version has no layout.
    await post({ id: "p/2", startedAt: "2022-09-22T08:00:00.000Z", mapping1Result: { start: "s", duration: 1, connections: [["A", "Y", 1]] } });
    await post({ id: "p3", startedAt: "2022-09-23T08:00:00.000Z", barChartResult: { start: "s", duration: 1, bars: [[2020, 1]] } });

    const res = await inject({ method: "GET", url: `/api/studies/${studyId}/screenshots.zip`, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/zip");
    expect(res.headers["content-disposition"]).toBe(`attachment; filename="mtool_${studyId}_screenshots.zip"`);
    const files = unzipSync(res.rawPayload);
    expect(Object.keys(files)).toEqual(["p1_mapping1.png", "p1_mapping2.png", "p_2_mapping1.png"]);
    for (const png of Object.values(files)) expect(Buffer.from(png.subarray(1, 4)).toString()).toBe("PNG");
    const size = (png: Uint8Array) => [Buffer.from(png).readUInt32BE(16), Buffer.from(png).readUInt32BE(20)];
    expect(size(files["p1_mapping1.png"]!)).toEqual([1280, 720]);

    const other = await loggedIn(t);
    expect((await inject({ method: "GET", url: `/api/studies/${studyId}/screenshots.zip`, headers: { cookie: other.cookie } })).statusCode).toBe(404);
  });

  it("starts the download of a study with 500 sessions within 10 seconds", { timeout: 60_000 }, async () => {
    const { cookie } = await loggedIn(t);
    const studyId = await createStudy(cookie);
    await conn.db
      .insert(participantSessions)
      .values(Array.from({ length: 500 }, (_, i) => ({ studyId, id: `s${i}`, startedAt: new Date(), mapping1Result: result, mapping2Result: result })));
    const address = await t.app.listen({ port: 0, host: "127.0.0.1" });

    const started = performance.now();
    const res = await fetch(`${address}/api/studies/${studyId}/screenshots.zip`, { headers: { cookie } });
    const reader = res.body!.getReader();
    const first = await reader.read();
    const elapsed = performance.now() - started;
    await reader.cancel();

    expect(res.status).toBe(200);
    expect(Buffer.from(first.value!.subarray(0, 4))).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(elapsed).toBeLessThan(10_000);
  });
});
