import { Button } from "@mtool/ui/components/button";
import { useState } from "react";
import { AuthBox, LargeInput, MailNotice, largeButton } from "../components/auth-box";
import { api } from "../lib/api";
import { setError, setMessage } from "../lib/store";

export default function ResetRequest() {
  const [email, setEmail] = useState("");

  async function request(e: React.FormEvent) {
    e.preventDefault();
    if (!/.+@.+\..+/.test(email)) return setError("Error: Email format is wrong.");
    try {
      await api.resetRequest(email);
      setMessage("A mail has been sent to reset your password.");
    } catch {
      setError("Error: Cannot reset password");
    }
  }

  return (
    <AuthBox title="Password reset" wide>
      <form onSubmit={request}>
        <LargeInput label="Email address" placeholder="Your Email" autoComplete="email" value={email} onChange={setEmail} />
        <p>Reset instructions will be sent to your email address.</p>
        <MailNotice />
        <Button type="submit" variant="info" className={largeButton}>
          Request password reset
        </Button>
      </form>
    </AuthBox>
  );
}
