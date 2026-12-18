import "./app.css";
import menuIcon from "@material-symbols/svg-400/outlined/menu.svg";
import { Button } from "@mtool/ui/components/button";
import { Icon } from "@mtool/ui/components/icon";
import { Toaster, toast } from "@mtool/ui/components/sonner";
import { startAnalytics } from "@mtool/ui/lib/analytics";
import { cn } from "@mtool/ui/lib/utils";
import { useEffect, useState } from "react";
import { Link, Links, Meta, NavLink, Outlet, Scripts, ScrollRestoration, useNavigate, useNavigation } from "react-router";
import { Dropdown } from "./components/dropdown";
import { api } from "./lib/api";
import { currentAccount, useAccount, useNotice } from "./lib/store";
// Importing the page researchers come in through here makes the page preload it with the app
// (#69), instead of discovering its modules one import at a time after the route has loaded.
import "./routes/login";

startAnalytics();

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Welcome to M-Tool</title>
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

export async function clientLoader() {
  currentAccount.set(await api.me().catch(() => null));
  return null;
}

export function HydrateFallback() {
  return <div />;
}

function Navbar() {
  const account = useAccount();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const navClass = ({ isActive }: { isActive: boolean }) =>
    cn("flex items-center border-b-4 px-3 py-2 text-nav-foreground hover:bg-white/10", isActive ? "border-nav-accent text-nav-accent!" : "border-nav");

  async function logout() {
    await api.logout().catch(() => undefined);
    currentAccount.set(null);
    navigate("/");
  }

  return (
    <nav className="bg-nav text-nav-foreground" aria-label="main navigation">
      <div className="mx-auto flex min-h-13 max-w-6xl flex-wrap items-stretch">
        <NavLink to="/" end className={(state) => cn(navClass(state), "-ml-3")}>
          <img src="/img/logo.svg" width={40} alt="M-Tool" />
        </NavLink>
        <Button variant="ghost" size="icon" className="my-auto ml-auto text-nav-foreground md:hidden" aria-label="menu" onClick={() => setExpanded(!expanded)}>
          <Icon icon={menuIcon} />
        </Button>
        <div className={cn("w-full flex-col md:flex md:w-auto md:flex-1 md:flex-row", expanded ? "flex" : "hidden")}>
          <NavLink to="/media/overview" prefetch="render" className={navClass}>
            Media
          </NavLink>
          <NavLink to="/study/overview" prefetch="render" className={navClass}>
            Studies
          </NavLink>
          <NavLink to="/practice/overview" prefetch="render" className={navClass}>
            Practice tasks
          </NavLink>
          <div className="flex items-center py-2 md:ml-auto">
            {account ? (
              <Dropdown
                label="Account"
                right
                items={[
                  { key: "cancel", label: "Cancel account", onSelect: () => navigate("/cancellation") },
                  { key: "logout", label: "Log out", onSelect: () => void logout() },
                ]}
              />
            ) : (
              <Button variant="secondary" asChild>
                <Link to="/login">Log in</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

function Notices() {
  const { id, error, message } = useNotice();
  useEffect(() => {
    if (error) toast.error(error, { id });
    else if (message) toast.success(message, { id });
  }, [id, error, message]);
  return (
    <Toaster
      position="top-right"
      duration={5000}
      toastOptions={{
        classNames: { error: "bg-destructive! text-white! border-destructive!", success: "bg-success! text-success-foreground! border-success!" },
      }}
    />
  );
}

/** Shown while the next page loads its data, which can take seconds on a slow connection (#203). */
function PageLoading() {
  const loading = useNavigation().state === "loading";
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!loading) return;
    // A page that loads quickly opens without the message flashing. 100 ms leaves room for a busy device
    // within the 200 ms of #208.
    const timer = setTimeout(() => setDelayed(true), 100);
    return () => {
      clearTimeout(timer);
      setDelayed(false);
    };
  }, [loading]);
  if (!loading || !delayed) return null;
  return (
    <div role="status" className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md bg-nav px-4 py-2 text-sm text-nav-foreground shadow-md">
      <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      Loading...
    </div>
  );
}

export default function App() {
  return (
    <div>
      <PageLoading />
      <Navbar />
      <img src="/img/banner.png" alt="M-Tool, the Mental Model Mapping Tool" className="block w-full" />
      <Notices />
      <Outlet />
    </div>
  );
}
