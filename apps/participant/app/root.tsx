import "./app.css";
import "./tool.css";
import { startAnalytics } from "@mtool/ui/lib/analytics";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
// Importing the study screens here makes the page preload them with the app (#69), instead of
// discovering their modules one import at a time after the route has loaded.
import "./routes/study";

startAnalytics();

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// Also the page the browser shows before the app has loaded, so a slow connection shows it first (#208).
export function HydrateFallback() {
  return (
    <div className="screen">
      <p className="centered explanation" role="status">
        Loading...
      </p>
    </div>
  );
}

export default function App() {
  return <Outlet />;
}
