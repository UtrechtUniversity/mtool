import checkIcon from "@material-symbols/svg-400/outlined/check_circle-fill.svg";
import warningIcon from "@material-symbols/svg-400/outlined/warning-fill.svg";
import { account, study as studySchema, type Account, type ParticipantStudy } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Input } from "@mtool/ui/components/input";
import { Label } from "@mtool/ui/components/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@mtool/ui/components/table";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useRevalidator } from "react-router";
import { deleteStudy, listStudies, type StoredStudy } from "../offline/db";
import { closeOfflineSession } from "../lib/session";
import { autoUpdate, downloadStudy, findUpdates, formatDownloadedAt, freeStorage, requestPersistentStorage, setAutoUpdate, type DownloadProgress } from "../offline/download";
import { install, needsManualInstall, useInstalled, useInstallPrompt } from "../offline/install";
import { sync, useOfflineSync } from "../offline/sync";
import type { Route } from "./+types/offline";

export const meta = () => [
  { title: "M-Tool offline" },
  { name: "theme-color", content: "#5B9BD5" },
  { name: "apple-mobile-web-app-capable", content: "yes" },
  { name: "apple-mobile-web-app-title", content: "M-Tool" },
];

export const links = () => [
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "apple-touch-icon", href: "/icons/icon-192.png" },
];

interface Row {
  id: string;
  title: string;
  stored?: StoredStudy;
}

// "unavailable": the server answers, but not with the login state, e.g. a 500 or an HTML page (#340).
type Login = { state: "offline" } | { state: "unavailable" } | { state: "loggedOut" } | { state: "loggedIn"; account: Account };

const studyList = studySchema.array();

/** When the server was last asked for the login state, so a failing server is asked again only after a pause. */
let checkedAt = 0;
const retryAfter = 5000;

async function loadServer(): Promise<{ login: Login; studies: { id: string; title: string }[] }> {
  const offline = { login: { state: "offline" as const }, studies: [] };
  const unavailable = { login: { state: "unavailable" as const }, studies: [] };
  checkedAt = Date.now();
  let me: Response;
  try {
    me = await fetch("/api/me", { cache: "no-store" });
  } catch {
    return offline;
  }
  try {
    if (me.status === 401) return { login: { state: "loggedOut" }, studies: [] };
    if (!me.ok) return unavailable;
    const acc = account.parse(await me.json());
    const res = await fetch("/api/studies", { cache: "no-store" });
    if (!res.ok) return unavailable;
    const studies = studyList.parse(await res.json()).map((s) => ({ id: s.id, title: s.settings.topic }));
    // Studies the researcher deleted also disappear from the device.
    const ids = new Set(studies.map((s) => s.id));
    for (const s of await listStudies()) if (s.accountId === acc.id && !ids.has(s.study.id)) await deleteStudy(s.study.id);
    return { login: { state: "loggedIn", account: acc }, studies };
  } catch {
    return unavailable;
  }
}

export async function clientLoader() {
  const removed = await freeStorage().catch(() => []);
  const server = await loadServer();
  try {
    const stored = await listStudies();
    const updates = server.login.state === "offline" || server.login.state === "unavailable" ? [] : await findUpdates(stored);
    return { ...server, stored, updates, removed, autoUpdate: autoUpdate(), storageError: false };
  } catch {
    return { ...server, stored: [], updates: [], removed, autoUpdate: autoUpdate(), storageError: true };
  }
}

/** The studies of the researcher on this device, as `StudiesOverview.jsx` in Surya's participant app. */
export default function Offline({ loaderData }: Route.ComponentProps) {
  const { login, studies: serverStudies, stored, updates, removed, storageError } = loaderData;
  const status = useOfflineSync();
  const revalidator = useRevalidator();
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({});
  const [message, setMessage] = useState("");
  const appReady = useServiceWorker();
  const installPrompt = useInstallPrompt();
  const installed = useInstalled();
  const [manualInstall] = useState(needsManualInstall);

  // Not in the loader: Firefox asks the user, and the overview must not wait for the answer.
  useEffect(() => {
    const ask = (installed?: boolean) => void requestPersistentStorage(installed).catch(() => null);
    ask();
    // Installing usually lets the browser store permanently, so it is asked again (#206).
    const onInstalled = () => ask(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);
  const reload = () => void revalidator.revalidate();
  const [auto, setAuto] = useState(loaderData.autoUpdate);
  const updating = useRef(new Set<string>());
  const mediaUpdated = useRef(new Set<string>());

  // Coming back online: check the login again, so the list and downloads become available. A server
  // that fails or can't be reached is asked again only after a pause: /api/health can answer, or the
  // device can count as online, while /api/me fails, and asking at once looped (#340).
  const checking = revalidator.state !== "idle";
  const wasOnline = useRef(status.online);
  const cameOnline = useRef(false);
  useEffect(() => {
    if (status.online && !wasOnline.current) cameOnline.current = true;
    wasOnline.current = status.online;
    if (!status.online || checking || (login.state !== "offline" && login.state !== "unavailable")) return;
    const wait = cameOnline.current ? 0 : Math.max(0, checkedAt + retryAfter - Date.now());
    const timer = setTimeout(() => {
      cameOnline.current = false;
      void revalidator.revalidate();
    }, wait);
    return () => clearTimeout(timer);
  }, [status.online, login.state, checking, revalidator]);

  async function download(id: string, accountId: string, fresh?: ParticipantStudy) {
    let note = "";
    try {
      const failed = await downloadStudy(id, accountId, (p) => setProgress((all) => ({ ...all, [id]: p })), fresh);
      if (failed.length) note = `Some media could not be downloaded and only play when online: ${failed.join(", ")}`;
    } catch (err) {
      note = err instanceof Error ? err.message : "The study could not be downloaded.";
    }
    setMessage(note);
    setProgress((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)));
    await revalidator.revalidate();
  }

  // Studies changed on the server since their download are downloaded again, unless the
  // researcher chose to do that by hand, as Surya's app did with `useDifferentialCacheSync`.
  useEffect(() => {
    if (!auto) return;
    for (const u of updates) {
      if (updating.current.has(u.stored.study.id)) continue;
      // Once per visit: a file that fails to download stays replaced, and would be tried again without end.
      if (u.mediaOnly) {
        if (mediaUpdated.current.has(u.stored.study.id)) continue;
        mediaUpdated.current.add(u.stored.study.id);
      }
      updating.current.add(u.stored.study.id);
      void download(u.stored.study.id, u.stored.accountId, u.study).finally(() => updating.current.delete(u.stored.study.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `download` is recreated every render; the updates and the setting decide
  }, [auto, updates]);

  const storedById = new Map(stored.map((s) => [s.study.id, s]));
  const rows: Row[] = [
    ...serverStudies.map((s) => ({ ...s, stored: storedById.get(s.id) })),
    ...stored.filter((s) => !serverStudies.some((r) => r.id === s.study.id)).map((s) => ({ id: s.study.id, title: s.study.title, stored: s })),
  ];
  const waiting = Object.values(status.pending).reduce((a, b) => a + b, 0);

  return (
    <div className="h-screen overflow-y-auto supports-[height:100dvh]:h-dvh">
      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">M-Tool offline</h1>
          <p className="text-sm text-muted-foreground" data-testid="sync-status" aria-live="polite">
            {status.online ? "Online" : "Offline"}
            {", "}
            {waiting === 0 ? "all responses uploaded" : `${waiting} ${waiting === 1 ? "response" : "responses"} waiting for upload`}
            {status.syncing && ", uploading"}
          </p>
        </div>

        <section className="space-y-2 rounded-md border p-4 text-sm" aria-labelledby="offline-intro">
          <h2 id="offline-intro" className="font-semibold">
            Using M-Tool without internet
          </h2>
          <p>
            Complete these three steps before you go into the field, while this device is connected to Wi-Fi or a mobile network. After that, you can collect
            responses without an internet connection.
          </p>
        </section>

        <Step n={1} title="Install the app" done={installed}>
          <p>
            Installing M-Tool keeps your study and responses safely stored on this device. Without installing it, the browser may delete stored data when the
            device runs low on space.
          </p>
          {installed ? (
            <p data-testid="installed">App installed</p>
          ) : (
            <>
              {installPrompt && (
                <Button type="button" onClick={() => void install()}>
                  Install app
                </Button>
              )}
              {manualInstall && (
                <p data-testid="ios-install">
                  To install M-Tool on this iPad, tap Share, then Add to Home Screen, and open M-Tool from the home screen from then on. Installed, the stored
                  responses are not removed after 7 days.
                </p>
              )}
            </>
          )}
          {appReady === false && <p>The app is being saved on this device. Stay online until this message disappears.</p>}
          {appReady === null && <p>This browser cannot save the app on the device, so it only works online.</p>}
        </Step>

        <Step n={2} title="Log in" done={login.state === "loggedIn"}>
          <p>Log in with your M-Tool researcher account (the same account you use to create studies).</p>
          {login.state === "loggedOut" && <LoginForm onLogin={reload} />}
          {login.state === "offline" && <p>You are offline. Only the studies already on this device are shown.</p>}
          {login.state === "unavailable" && <p>The server cannot be reached for now. Only the studies already on this device are shown.</p>}
          {login.state === "loggedIn" && (
            <p className="flex flex-wrap gap-x-3">
              <span>Logged in as {login.account.email}</span>
              <button type="button" className="underline" onClick={() => void fetch("/api/logout", { method: "POST" }).then(reload, reload)}>
                Log out
              </button>
            </p>
          )}
        </Step>

        <Step n={3} title="Download your study" done={stored.length > 0}>
          <p>Tap Download next to the study you want to use. This saves the study and all its images and audio to this device.</p>
          <div className="space-y-1">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={auto}
                aria-describedby="auto-update-help"
                onChange={(e) => {
                  setAutoUpdate(e.target.checked);
                  setAuto(e.target.checked);
                }}
              />
              Keep studies up to date automatically
            </label>
            {/* The overview looks for changes when it opens online, not in the background (#245). */}
            <div id="auto-update-help" className="space-y-1 pl-6 text-muted-foreground">
              <p>
                When this is ticked, any changes you make to a study in the researcher environment are downloaded automatically the next time this page is opened
                while the device is online.
              </p>
              <p>
                When it is not ticked, changes are not downloaded. The study then shows <em>Update available</em>, and you need to tap Download update yourself.
              </p>
            </div>
          </div>
          {storageError && <p>This browser does not allow storing studies on the device. Private browsing may be on.</p>}
          {removed.length > 0 && <p>The device was nearly full, so these studies were removed from it: {removed.join(", ")}.</p>}
          {message && <p role="status">{message}</p>}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Study</TableHead>
                <TableHead className="whitespace-normal">On this device</TableHead>
                <TableHead className="whitespace-normal">Waiting for upload</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="whitespace-normal text-muted-foreground">
                    {login.state === "loggedIn"
                      ? "No studies yet. Create a study in the researcher environment first, then return here."
                      : "No studies on this device."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row) => {
                const p = progress[row.id];
                const pending = status.pending[row.id] ?? 0;
                const update = updates.find((u) => u.stored.study.id === row.id);
                return (
                  <TableRow key={row.id} data-study={row.id}>
                    <TableCell className="font-medium whitespace-normal">{row.title}</TableCell>
                    <TableCell className="whitespace-normal">
                      {p ? `Downloading ${p.done} of ${p.total}` : row.stored ? `Downloaded ${formatDownloadedAt(row.stored.downloadedAt)}` : "No"}
                      {!p && update && <span className="block text-sm font-medium">Update available</span>}
                    </TableCell>
                    <TableCell data-testid="pending">{pending}</TableCell>
                    <TableCell className="text-right">
                      {/* Stacked on a phone, so the table fits without scrolling sideways (#245). */}
                      <div className="flex flex-col items-end gap-2 sm:flex-row sm:justify-end">
                        {update && !auto ? (
                          <Button type="button" variant="outline" size="sm" disabled={!!p || !status.online} onClick={() => void download(row.id, update.stored.accountId, update.study)}>
                            Download update
                          </Button>
                        ) : (
                          login.state === "loggedIn" &&
                          serverStudies.some((s) => s.id === row.id) && (
                            <Button type="button" variant="outline" size="sm" disabled={!!p || !status.online} onClick={() => void download(row.id, login.account.id)}>
                              {row.stored ? "Download again" : "Download"}
                            </Button>
                          )
                        )}
                        <Button type="button" variant="outline" size="sm" disabled={pending === 0 || !status.online || status.syncing} onClick={() => void sync()}>
                          Upload
                        </Button>
                        {row.stored && (
                          <Button size="sm" asChild>
                            <Link to={`/offline/studies/${row.id}`} onClick={() => closeOfflineSession(row.id)}>
                              Start
                            </Link>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Step>

        <section className="space-y-2 text-sm" aria-labelledby="offline-upload">
          <h2 id="offline-upload" className="text-lg font-semibold">
            After collecting data: Uploading responses
          </h2>
          <p>
            Responses are stored on this device until they are uploaded. When the device is back online, M-Tool uploads them automatically. You can also tap
            Upload to do this yourself.
          </p>
          <p>The Waiting for upload column shows how many responses have not been uploaded yet.</p>
          <p className="flex items-start gap-2 rounded-md bg-warning p-3 text-warning-foreground" data-testid="retention-warning">
            <Icon icon={warningIcon} className="mt-px" />
            <span>
              <strong>Upload within 7 days.</strong> Stored responses are kept for up to 7 days. On iPhone and iPad, iOS may delete them after that. Upload as
              soon as you have internet access.
            </span>
          </p>
        </section>

        <section className="space-y-2 text-sm" aria-labelledby="offline-tip">
          <h2 id="offline-tip" className="text-lg font-semibold">
            Tip
          </h2>
          <p>
            Before going into the field, test the setup: switch the device to flight mode, tap Start and complete one test response. Then reconnect and check that
            it uploads.
          </p>
        </section>
      </main>
    </div>
  );
}

/** Registers the service worker that keeps the app on the device; true once it is installed. */
function useServiceWorker(): boolean | null {
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
  // The development server has no sw.js; the offline app is tried with a build (`pnpm build`, `pnpm preview`).
  const usable = supported && !import.meta.env.DEV;
  const [ready, setReady] = useState<boolean | null>(usable ? false : null);
  useEffect(() => {
    if (!usable) return;
    navigator.serviceWorker.register("/sw.js").catch(() => setReady(null));
    void navigator.serviceWorker.ready.then(() => setReady(true));
  }, [usable]);
  return ready;
}

/** One of the three steps of getting ready, with a tick once the page sees it is done (#245). */
function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <section className="space-y-3 text-sm" aria-labelledby={`offline-step-${n}`} data-done={done}>
      <h2 id={`offline-step-${n}`} className="flex items-center gap-2 text-lg font-semibold">
        Step {n}: {title}
        {done && (
          <>
            <Icon icon={checkIcon} className="text-success" data-testid="step-done" />
            <span className="sr-only">(done)</span>
          </>
        )}
      </h2>
      {children}
    </section>
  );
}

function LoginForm({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState("");
  async function submit(form: FormData) {
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (res.ok) return onLogin();
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setError(body.message ?? "Login failed.");
    } catch {
      setError("Login failed. Are you online?");
    }
  }
  return (
    <form action={(f) => void submit(f)} className="max-w-sm space-y-3 rounded-md border p-4">
      <div className="space-y-1">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit">Log in</Button>
    </form>
  );
}
