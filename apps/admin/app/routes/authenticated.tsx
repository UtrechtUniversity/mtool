import { Button } from "@mtool/ui/components/button";
import { useState } from "react";
import { Outlet, redirect, useLocation, useNavigate, useRevalidator } from "react-router";
import { AuthBox, LargeInput, largeButton } from "../components/auth-box";
import { api, errorMessage, loginLink } from "../lib/api";
import { currentAccount, expiries, sessionExpired, setError, useExpiries, useSessionExpired } from "../lib/store";
import type { Route } from "./+types/authenticated";

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const account = currentAccount.get() ?? (await api.me());
  if (!account) {
    if (sessionExpired.get()) return { accountId: null, expiries: expiries.get() };
    setError("Sorry, you're not authorized! Please log in!");
    const url = new URL(request.url);
    throw redirect(loginLink(url.pathname + url.search));
  }
  currentAccount.set(account);
  // The researcher may have logged in again in another tab.
  sessionExpired.set(false);
  return { accountId: account.id, expiries: expiries.get() };
}

// Also on a navigation between two pages, so the account above is always that of the page's data.
export const shouldRevalidate = () => true;

export default function Authenticated({ loaderData }: Route.ComponentProps) {
  const expired = useSessionExpired();
  const { pathname } = useLocation();
  // After a new login the page waits for its data to be loaded again.
  const current = useExpiries() === loaderData.expiries && !expired;
  const [page, setPage] = useState<{ pathname: string; accountId: string | null } | null>(null);
  if (current && (page?.pathname !== pathname || page.accountId !== loaderData.accountId)) setPage({ pathname, accountId: loaderData.accountId });
  return (
    <>
      {/* Hidden, not unmounted: a page with unsaved edits keeps them while the researcher logs in again. A page opened
          after the login was gone is not mounted yet, as it would keep the empty data it got. */}
      {(current || page?.pathname === pathname) && (
        <div hidden={!current}>
          <Outlet key={page?.accountId} />
        </div>
      )}
      {expired && <SessionTimedOut accountId={page?.accountId ?? loaderData.accountId} />}
    </>
  );
}

function SessionTimedOut({ accountId }: { accountId: string | null }) {
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try {
      const account = await api.login(email, password);
      currentAccount.set(account);
      sessionExpired.set(false);
      // The page belongs to the account that timed out.
      if (accountId && account.id !== accountId) void navigate("/study/overview");
      else void revalidator.revalidate();
    } catch (err) {
      setError(errorMessage(err, "That email and password combination is incorrect."));
    }
  }

  return (
    <AuthBox title="Session timed out">
      <p>Your login session has timed out. Please log in again.</p>
      <form autoComplete="on" className="space-y-6" onSubmit={login}>
        <LargeInput label="Email address" placeholder="Your Email" autoComplete="email" value={email} onChange={setEmail} />
        <LargeInput label="Password" type="password" placeholder="Your Password" autoComplete="current-password" value={password} onChange={setPassword} />
        <Button type="submit" variant="info" className={largeButton}>
          Log in
        </Button>
      </form>
    </AuthBox>
  );
}
