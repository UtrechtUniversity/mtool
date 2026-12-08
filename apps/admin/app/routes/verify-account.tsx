import { redirect } from "react-router";
import { Section } from "../components/layout";
import { api } from "../lib/api";
import { setError } from "../lib/store";
import type { Route } from "./+types/verify-account";

// A deliberately empty screen in the reference version: it verifies and moves on.
export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  try {
    await api.verify(params.id, params.token);
    return redirect("/account-confirmed");
  } catch {
    setError("Error: Account verification failed.");
    return null;
  }
}

export default function VerifyAccount() {
  return <Section />;
}
