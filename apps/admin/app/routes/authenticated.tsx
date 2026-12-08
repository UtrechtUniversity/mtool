import { Outlet, redirect } from "react-router";
import { api } from "../lib/api";
import { currentAccount, setError } from "../lib/store";

export async function clientLoader() {
  const account = currentAccount.get() ?? (await api.me());
  if (!account) {
    setError("Sorry, you're not authorized! Please log in!");
    throw redirect("/login");
  }
  currentAccount.set(account);
  return null;
}

export default function Authenticated() {
  return <Outlet />;
}
