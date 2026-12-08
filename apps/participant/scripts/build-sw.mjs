// Writes build/client/sw.js: the service worker with the app shell of this build to precache.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const client = path.join(root, "build", "client");

// The default videos and audio are large; a study's download caches the ones it uses.
const skip = (rel) => rel === "sw.js" || rel.startsWith("participant/video/") || rel.startsWith("participant/audio/");

const files = (await readdir(client, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile())
  .map((e) => path.relative(client, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
  .filter((rel) => !skip(rel))
  .sort();

const hash = createHash("sha256");
for (const rel of files) hash.update(rel).update(await readFile(path.join(client, rel)));
const version = hash.digest("hex").slice(0, 12);

const precache = files.map((rel) => `/${rel}`);
const source = await readFile(path.join(root, "sw", "sw.js"), "utf8");
await writeFile(path.join(client, "sw.js"), `const VERSION = ${JSON.stringify(version)};\nconst PRECACHE = ${JSON.stringify(precache)};\n${source}`);
console.log(`sw.js: ${precache.length} files precached, version ${version}`);
