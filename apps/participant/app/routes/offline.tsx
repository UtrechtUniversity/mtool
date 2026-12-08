import { account, study as studySchema, type Account, type ParticipantStudy } from "@mtool/schemas";
import { Button } from "@mtool/ui/components/button";
import { Input } from "@mtool/ui/components/input";
import { Label } from "@mtool/ui/components/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@mtool/ui/components/table";
import { useEffect, useRef, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { deleteStudy, listStudies, type StoredStudy } from "../offline/db";
import { closeOfflineSession } from "../lib/session";
import { autoUpdate, downloadStudy, findUpdates, freeStorage, requestPersistentStorage, setAutoUpdate, type DownloadProgress } from "../offline/download";
import { install, needsManualInstall, useInstallPrompt } from "../offline/install";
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

type Login = { state: "offline" } | { state: "loggedOut" } | { state: "loggedIn"; account: Account };

const studyList = studySchema.array();

async function loadServer(): Promise<{ login: Login; studies: { id: string; title: string }[] }> {
  const offline = { login: { state: "offline" as const }, studies: [] };
  try {
    const me = await fetch("/api/me", { cache: "no-store" });
    if (me.status === 401) return { login: { state: "loggedOut" }, studies: [] };
    if (!me.ok) return offline;
    const acc = account.parse(await me.json());
    const res = await fetch("/api/studies", { cache: "no-store" });
    if (!res.ok) return offline;
    const studies = studyList.parse(await res.json()).map((s) => ({ id: s.id, title: s.settings.topic }));
    // Studies the researcher deleted also disappear from the device.
    const ids = new Set(studies.map((s) => s.id));
    for (const s of await listStudies()) if (s.accountId === acc.id && !ids.has(s.study.id)) await deleteStudy(s.study.id);
    return { login: { state: "loggedIn", account: acc }, studies };
  } catch {
    return offline;
  }
}

export async function clientLoader() {
  const removed = await freeStorage().catch(() => []);
  const server = await loadServer();
  try {
    const stored = await listStudies();
    const updates = server.login.state === "offline" ? [] : await findUpdates(stored);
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
  const [manualInstall] = useState(needsManualInstall);
  const [persistent, setPersistent] = useState<boolean | null>(null);

  // Not in the loader: Firefox asks the user, and the overview must not wait for the answer.
  useEffect(() => {
    const ask = (installed?: boolean) => void requestPersistentStorage(installed).then(setPersistent, () => setPersistent(null));
    ask();
    // Installing usually lets the browser store permanently, so it is asked again (#206).
    const installed = () => ask(true);
    window.addEventListener("appinstalled", installed);
    return () => window.removeEventListener("appinstalled", installed);
  }, []);
  const reload = () => void revalidator.revalidate();
  const [auto, setAuto] = useState(loaderData.autoUpdate);
  const updating = useRef(new Set<string>());

  // Coming back online: check the login again, so the list and downloads become available.
  useEffect(() => {
    if (status.online && login.state === "offline") void revalidator.revalidate();
  }, [status.online, login.state, revalidator]);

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
      <main className="mx-auto max-w-4xl space-y-6 p-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">M-Tool offline</h1>
          <p className="text-sm text-muted-foreground" data-testid="sync-status" aria-live="polite">
            {status.online ? "Online" : "Offline"}
            {", "}
            {waiting === 0 ? "all responses uploaded" : `${waiting} ${waiting === 1 ? "response" : "responses"} waiting for upload`}
            {status.syncing && ", uploading"}
          </p>
        </div>

        <OfflineText />

        {installPrompt && (
          <Button type="button" onClick={() => void install()}>
            Install app
          </Button>
        )}
        {manualInstall && (
          <p className="text-sm" data-testid="ios-install">
            To install M-Tool on this iPad, tap Share, then Add to Home Screen, and open M-Tool from the home screen from then on. Installed, the stored responses
            are not removed after 7 days.
          </p>
        )}

        {appReady === false && <p className="text-sm">The app is being saved on this device. Stay online until this message disappears.</p>}
        {appReady === null && <p className="text-sm">This browser cannot save the app on the device, so it only works online.</p>}

        {persistent === false && (
          <p className="text-sm text-muted-foreground" data-testid="storage-warning">
            The browser does not allow permanent storage. Study and response data on your device may be lost when it runs out of space. You can avoid this by
            installing the app.
          </p>
        )}
        {storageError && <p className="text-sm">This browser does not allow storing studies on the device. Private browsing may be on.</p>}
        {removed.length > 0 && <p className="text-sm">The device was nearly full, so these studies were removed from it: {removed.join(", ")}.</p>}
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setAutoUpdate(e.target.checked);
              setAuto(e.target.checked);
            }}
          />
          Download changes to a study automatically when online. When this is off, a changed study shows &quot;Update available&quot; in the list below, with a
          Download update button.
        </label>

        {login.state === "loggedOut" && <LoginForm onLogin={reload} />}
        {login.state === "offline" && <p className="text-sm">You are offline. Only the studies already on this device are shown.</p>}
        {login.state === "loggedIn" && (
          <p className="text-sm">
            Logged in as {login.account.email}.{" "}
            <button
              type="button"
              className="underline"
              onClick={() =>
                void fetch("/api/logout", { method: "POST" }).then(reload, reload)
              }
            >
              Log out
            </button>
          </p>
        )}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Study</TableHead>
              <TableHead>On this device</TableHead>
              <TableHead>Waiting for upload</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">
                  {login.state === "loggedIn" ? "You have no studies yet." : "No studies on this device."}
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
                  <TableCell>
                    {p ? `Downloading ${p.done} of ${p.total}` : row.stored ? `Downloaded ${new Date(row.stored.downloadedAt).toLocaleString()}` : "No"}
                    {!p && update && <span className="block text-sm font-medium">Update available</span>}
                  </TableCell>
                  <TableCell data-testid="pending">{pending}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    {update && !auto ? (
                      <Button type="button" variant="outline" size="sm" disabled={!!p || !status.online} onClick={() => void download(row.id, update.stored.accountId, update.study)}>
                        Download update
                      </Button>
                    ) : (
                      login.state === "loggedIn" &&
                      serverStudies.some((s) => s.id === row.id) && (
                        <Button type="button" variant="outline" size="sm" disabled={!!p || !status.online} onClick={() => void download(row.id, login.account.id)}>
                          {row.stored ? "Download again" : "Download study"}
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
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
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

function OfflineText() {
  return (
    <section className="space-y-2 rounded-md border p-4 text-sm" aria-label="How to use the offline version">
      <p className="font-semibold">Welcome to the offline version of M-Tool.</p>
      <p>
        Before going into the field, connect this device to Wi-Fi or a mobile network, log in below and tap Download study next to the study in the list. This
        saves the study and all its media to the device so it can be used without internet. If the browser offers it, also tap Install app to keep M-Tool on
        the device.
      </p>
      <p>You can then collect participant responses as normal. Responses are stored on the device until they are uploaded.</p>
      <p>
        When you reconnect to the internet, M-Tool will upload any stored responses automatically. You can also tap Upload to trigger this manually. The studies
        overview shows how many responses are still waiting to be uploaded.
      </p>
      <p>
        <strong>Important:</strong> responses stored on the device are retained for <strong>up to 7 days</strong>. On Apple devices (iPhone, iPad), iOS may remove stored data after this period.
        Upload your data as soon as internet is available.
      </p>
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
      <p className="text-sm">Log in with your researcher account to download your studies to this device.</p>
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
