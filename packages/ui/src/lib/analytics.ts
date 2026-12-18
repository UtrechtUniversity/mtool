declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

// nginx writes GA_MEASUREMENT_ID of the web container into this meta tag (deploy/nginx.conf).
// Without a valid ID, such as in development and the e2e tests, nothing is loaded.
export function readMeasurementId(doc: Document): string | null {
  const id = doc.querySelector<HTMLMetaElement>('meta[name="ga-measurement-id"]')?.content.trim() ?? "";
  return /^G-[A-Z0-9]+$/.test(id) ? id : null;
}

/**
 * Loads Google Analytics (#428). Call before the app hydrates, as React may drop the meta tag.
 * Page changes of the client-side router are counted by the data stream's enhanced measurement
 * ("Page changes based on browser history events", on by default).
 */
export function startAnalytics() {
  if (typeof document === "undefined") return;
  const id = readMeasurementId(document);
  if (!id) return;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js only reads the arguments object, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(script);
}
