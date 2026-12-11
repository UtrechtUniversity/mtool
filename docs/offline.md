# Offline version

The participant app has an offline version for tablets at `/offline` on the participant host (e.g. `https://<participant host>/offline`). The admin Study Overview links to it with "Go to offline participant app".

## Reference: Surya's participant app

Konrad's code has no offline version, so Surya's participant app (`legacy/surya/participant-app`) is the reference. It does the following:

- A Workbox service worker (`src/service-worker.js`) precaches the build, caches scripts and styles stale-while-revalidate, images cache-first and pages network-first with a 5 second timeout. A catch-all handler tries the network and falls back to any cache, matching by URL or path.
- The studies overview (`components/StudiesOverview.jsx`) needs a researcher login. It lists the researcher's studies, prefetches their pages and media, and shows per study an upload button that is disabled while offline.
- `hooks/usePrefetchOfflineData.js` stores the study API response, all media links of the study, the practice media and the arrow images in a cache per study.
- Sessions are kept in IndexedDB (`sessions` store, indexed by study). Uploaded sessions are deleted when the overview opens.
- `hooks/useFailedUploadsRetry.js` queues failed uploads and retries them; `hooks/useDifferentialCacheSync.js` refreshes changed cached studies.
- `hooks/useNetworkStatus.js` checks the connection with `HEAD /api/swagger.json` on the `online` and `offline` events; `components/NetworkStatusBar.jsx` shows the status as a bar, including a "back online" message.
- `components/StoragePermissionDialog.jsx` asks for persistent storage (`navigator.storage.persist`) on first use; `hooks/useStorageQuotaMonitor.js` and `utils/storageCleanup.js` remove uploaded sessions and the least recently used study caches when storage runs low.
- `components/offlineNavigation.js` shows a message for pages that are not available offline.

## The new app

- `apps/participant/sw/sw.js` is the service worker. `scripts/build-sw.mjs` adds the files of the build to it after `react-router build`, so the app shell is precached on the first visit of `/offline`. The default videos and audio are left out of the precache; a study's download stores the ones it uses. Pages are fetched from the network with a 4 second timeout and otherwise served from the app shell. Media are served from the cache first, with byte ranges, since Safari only plays video that answers range requests.
- The overview (`app/routes/offline.tsx`) shows the offline text in three steps (Install the app, Log in, Download your study, #245), logs the researcher in with the normal API login, and lists their studies with Download, Upload and Start. Each step shows a tick once the page sees it is done; installing can only be seen in the installed app or right after the browser's own install prompt was accepted. Studies that the researcher deleted are removed from the device the next time the overview is opened online.
- Download stores the study (`GET /api/session-data`) in IndexedDB and every media file it uses in the cache `mtool-study-<id>` (`app/offline/download.ts`).
- Start opens `/offline/studies/<id>`, which runs the same participant flow as the online link from IndexedDB. Start gives a new participant ID; a reload keeps it for that tab, as Surya's per-tab session, so a participant who reloads continues as the same participant.
- Responses are stored in IndexedDB first (`app/offline/db.ts`), validated with the API's Zod schemas when read, and then uploaded (`app/offline/sync.ts`) at start, on the `online` event and every 4 seconds while the app is open. The connection check is `GET /api/health`. The server merges uploads by session ID and keeps the newest version of a screen, so an upload repeated after a lost connection does not create a duplicate. A session is deleted from the device once its upload succeeded and it did not change in the meantime.
- The connection and upload status is a line of text in the overview and a small "Offline" note in the participant flow; there are no pop-ups about the connection.
- When the overview is opened online, it compares every downloaded study with the server. Changed studies are downloaded again automatically, as Surya's `useDifferentialCacheSync` did, unless the researcher turns that off on the device; then the study shows "Update available" and a Download update button. Media the new version no longer uses are removed from the device.
- The overview links a web app manifest (`public/manifest.webmanifest`, with Surya's icons) and shows an Install app button when the browser offers to install it, as Surya's overview did. Only Chromium browsers offer that; on an iPad the overview explains Share, then Add to Home Screen instead.
- On first use the app asks for persistent storage, and asks once more when it is installed, since installed apps usually get it (#206). Step 1 of the overview explains that without installing, the browser may delete stored data when the device runs low on space. When the device is more than 80% full, the overview removes the studies used longest ago that have no responses waiting for upload.

## Known limitations

- Safari and iOS may remove data stored by a website that has not been used for 7 days, unless the app was added to the home screen and is opened from there. Responses must be uploaded within 7 days.
- The service worker only exists in a build (`pnpm build`, then `pnpm preview` or the deployed app). With `pnpm dev` the overview works but the app is not stored on the device.
- Media on another site that does not allow the download is not stored and only plays online; the overview names such files after the download.
- Updates are only checked while the overview is open; a study started without opening the overview first runs the version on the device.
