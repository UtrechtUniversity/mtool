import { expect, test } from "@playwright/test";
import { createReadStream } from "node:fs";
import { cp, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEFAULT_MEDIA } from "@mtool/schemas";
import { createStudy, studySettings } from "./canvas";
import { API, apiAccount } from "./helpers";

const build = path.join(import.meta.dirname, "..", "apps", "participant", "build", "client");
const types: Record<string, string> = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".mp4": "video/mp4", ".mp3": "audio/mpeg" };

/** Serves a build as deploy/nginx.conf does: index.html for unknown paths, without Cache-Control except for /assets/ and /participant/; no one is logged in, unless `api` passes the API requests on. */
function serve(root: string, api?: string): Server {
  return createServer((req, res) => {
    void (async () => {
      const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
      if (api && pathname.startsWith("/api/")) {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const headers = { cookie: req.headers.cookie ?? "", "content-type": req.headers["content-type"] ?? "application/json" };
        const answer = await fetch(`${api}${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
        res.writeHead(answer.status, { "Content-Type": answer.headers.get("content-type") ?? "application/json", "Set-Cookie": answer.headers.getSetCookie() });
        res.end(Buffer.from(await answer.arrayBuffer()));
        return;
      }
      if (pathname.startsWith("/api/")) {
        res.writeHead(401, { "Content-Type": "application/json" }).end("{}");
        return;
      }
      let file = path.join(root, pathname);
      if (!(await stat(file).catch(() => null))?.isFile()) file = path.join(root, "index.html");
      const { mtime, size } = await stat(file);
      const modified = mtime.toUTCString();
      const since = req.headers["if-modified-since"];
      if (pathname.startsWith("/assets/")) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      // Not kept by the browser's own cache, so only the service worker can answer with an old file.
      if (pathname.startsWith("/participant/")) res.setHeader("Cache-Control", "no-store");
      res.setHeader("Last-Modified", modified);
      if (since && Date.parse(since) >= Date.parse(modified)) {
        res.writeHead(304).end();
        return;
      }
      res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream", "Content-Length": size });
      createReadStream(file).pipe(res);
    })();
  });
}

// An index.html without Cache-Control, built days before, is fresh in the browser's cache for hours (#191).
test("online, the first page load after a deploy runs the new version, and offline the app starts from the new version (#191)", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  const root = await mkdtemp(path.join(tmpdir(), "mtool-sw-update-"));
  const server = serve(root);
  try {
    await cp(build, root, { recursive: true });
    const daysAgo = new Date(Date.now() - 6 * 24 * 3600 * 1000);
    for (const e of await readdir(root, { recursive: true, withFileTypes: true })) if (e.isFile()) await utimes(path.join(e.parentPath, e.name), daysAgo, daysAgo);
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
    const base = `http://localhost:${(server.address() as AddressInfo).port}`;

    await page.goto(`${base}/offline`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.goto(`${base}/studies/some-study`);

    // The deploy: a new entry file in place of the old one, and a new service worker.
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const entry = /\/assets\/entry\.client-[\w-]+\.js/.exec(html)![0];
    const newEntry = "/assets/entry.client-new.js";
    await writeFile(path.join(root, newEntry), `${await readFile(path.join(root, entry), "utf8")}\nwindow.__build = "new";\n`);
    await rm(path.join(root, entry));
    await writeFile(path.join(root, "index.html"), html.replaceAll(entry, newEntry));
    const sw = await readFile(path.join(root, "sw.js"), "utf8");
    await writeFile(path.join(root, "sw.js"), sw.replaceAll(entry, newEntry).replace(/^const VERSION = .*$/m, 'const VERSION = "new";'));

    await page.goto(`${base}/studies/some-study`);
    await expect.poll(() => page.evaluate(() => (window as { __build?: string }).__build)).toBe("new");

    await page.goto(`${base}/offline`);
    await expect.poll(() => page.evaluate(() => (window as { __build?: string }).__build)).toBe("new");
    await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 30_000 }).toEqual(["mtool-shell-new"]);

    await context.setOffline(true);
    await page.reload();
    await expect.poll(() => page.evaluate(() => (window as { __build?: string }).__build)).toBe("new");
    await expect(page.getByRole("heading", { name: "Using M-Tool without internet" })).toBeVisible();
  } finally {
    await context.setOffline(false);
    server.close();
    server.closeAllConnections();
    await rm(root, { recursive: true, force: true });
  }
});

test("default media replaced after a study was downloaded play with the online link, and offline once the offline page was opened online (#446)", async ({ page, context, request, browserName }) => {
  test.skip(browserName !== "chromium", "service worker offline emulation");
  test.setTimeout(120_000);
  const root = await mkdtemp(path.join(tmpdir(), "mtool-media-update-"));
  const server = serve(root, API);
  const link = DEFAULT_MEDIA.introductionAudio;
  const played = () => page.evaluate(async (l) => (await fetch(l)).text().then((t) => t.slice(0, 20)), link);
  const replace = async (text: string, day: number) => {
    const file = path.join(root, link);
    await writeFile(file, text);
    await utimes(file, new Date(2026, 0, day), new Date(2026, 0, day));
  };
  try {
    await cp(build, root, { recursive: true });
    await replace("first recording", 1);
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
    const base = `http://localhost:${(server.address() as AddressInfo).port}`;
    const { email, password } = await apiAccount(request);
    const settings = studySettings({ topic: "Replaced media", practice: { ...studySettings().practice, activated: false } }, 1);
    const id = await createStudy(request, { ...settings, introduction: { ...settings.introduction, audio: { link } } });
    const row = page.locator(`tr[data-study="${id}"]`);

    await page.goto(`${base}/offline`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
    await row.getByRole("button", { name: "Download", exact: true }).click();
    await expect(row.getByText(/^Downloaded /)).toBeVisible({ timeout: 60_000 });
    expect(await played()).toBe("first recording");

    // The online link plays the new file, also while the device still has the old one.
    await replace("second recording", 2);
    await page.goto(`${base}/studies/${id}`);
    expect(await played()).toBe("second recording");
    await context.setOffline(true);
    expect(await played()).toBe("first recording");
    await context.setOffline(false);

    // Automatic, the default: opening the offline page online downloads the new file.
    await page.goto(`${base}/offline`);
    await expect.poll(played, { timeout: 30_000 }).toBe("second recording");
    await expect(row.getByText("Update available")).toBeHidden();
    // By hand: the page only offers the update.
    await page.getByLabel("Keep studies up to date automatically").uncheck();
    await replace("third recording", 3);
    await page.reload();
    await expect(row.getByText("Update available")).toBeVisible();
    expect(await played()).toBe("second recording");
    await row.getByRole("button", { name: "Download update" }).click();
    // "Update available" is already hidden while the download runs, so wait for the file itself.
    await expect.poll(played, { timeout: 30_000 }).toBe("third recording");
    await expect(row.getByText("Update available")).toBeHidden();

    await context.setOffline(true);
    await page.reload();
    expect(await played()).toBe("third recording");
  } finally {
    await context.setOffline(false);
    server.close();
    server.closeAllConnections();
    await rm(root, { recursive: true, force: true });
  }
});
