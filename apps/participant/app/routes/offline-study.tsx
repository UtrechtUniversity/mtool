import { Link, type ShouldRevalidateFunctionArgs } from "react-router";
import { getStudy, touchStudy } from "../offline/db";
import type { Route } from "./+types/offline-study";
import { Message, StudyRunner } from "./study";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const stored = await getStudy(params.id).catch(() => null);
  if (stored) await touchStudy(params.id).catch(() => undefined);
  return { study: stored?.study ?? null };
}

// As in routes/study.tsx: moving between the screens only changes the URL hash.
export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.study?.title ?? "M-Tool" }];
}

export default function OfflineStudy({ loaderData }: Route.ComponentProps) {
  const { study } = loaderData;
  if (!study) {
    return (
      <Message text="This study is not on this device. Download it in the studies overview first.">
        <Link to="/offline" className="underline">
          Studies on this device
        </Link>
      </Message>
    );
  }
  return <StudyRunner key={study.id} study={study} offline />;
}
