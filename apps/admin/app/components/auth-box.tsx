import { Card, CardContent } from "@mtool/ui/components/card";
import { Input } from "@mtool/ui/components/input";
import { cn } from "@mtool/ui/lib/utils";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { Section } from "./layout";

/** The centred box of the account pages of the reference version (lf.auth.*): column is-5 (is-6 when wide), offset 3. */
export function AuthBox({ title, children, wide }: { title?: string; children: ReactNode; wide?: boolean }) {
  return (
    <Section>
      <div className="mx-auto flex min-h-[50vh] max-w-6xl items-center px-6 py-12 md:grid md:grid-cols-12">
        <Card className={cn("w-full gap-0 py-5 md:col-start-4 md:mx-3", wide ? "md:col-span-6" : "md:col-span-5")}>
          <CardContent className="space-y-6 px-5">
            {title && <h3 className="text-2xl leading-tight font-semibold text-black">{title}</h3>}
            {children}
          </CardContent>
        </Card>
      </div>
    </Section>
  );
}

/** The email is sent at once, but the receiving mail server can hold it back or mark it as spam (#348). */
export function MailNotice() {
  const [sender, setSender] = useState<string>();
  useEffect(() => {
    // Without the address the rest of the notice still helps.
    api.mailSender().then(setSender, () => {});
  }, []);
  return (
    <p>
      It can take a few minutes before the email arrives. If you don't see it, check your spam folder.
      {sender && (
        <>
          {" "}
          The email comes from <span className="font-semibold text-heading">{sender}</span>.
        </>
      )}
    </p>
  );
}

export function LargeInput(props: { label: string; type?: string; placeholder: string; value: string; onChange: (v: string) => void; autoComplete?: string }) {
  return (
    <label className="block space-y-1">
      {props.label}
      <Input
        className="h-15 px-4 text-2xl md:text-2xl"
        type={props.type ?? "text"}
        placeholder={props.placeholder}
        autoComplete={props.autoComplete}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

export const largeButton = "h-15 w-full text-2xl font-normal";
