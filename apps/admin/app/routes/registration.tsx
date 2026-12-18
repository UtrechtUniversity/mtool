import { Button } from "@mtool/ui/components/button";
import { Checkbox } from "@mtool/ui/components/checkbox";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { AuthBox, LargeInput, largeButton } from "../components/auth-box";
import { api, errorMessage } from "../lib/api";
import { setError } from "../lib/store";

// Messages and checks of the reference version (lf.auth.registration-events).
export default function Registration() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [terms, setTerms] = useState(false);
  // While the server sends the confirmation mail, a second submit would report the new account as already existing (#427).
  const [busy, setBusy] = useState(false);
  const termsId = useId();

  async function signup(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password !== confirmation) return setError("Error: Passwords do not match.");
    if (password.length < 8) return setError("Error: Password is too short. Minimum 8 characters.");
    if (!terms) return setError("Error: Please accept the terms and conditions.");
    if (!/.+@.+\..+/.test(email)) return setError("Error: Email format is wrong.");
    setBusy(true);
    try {
      await api.register(email, password);
      navigate("/registration-confirmed", { state: { email } });
    } catch (err) {
      setError(errorMessage(err, "Signup Error"));
      setBusy(false);
    }
  }

  return (
    <AuthBox title="Registration">
      <form onSubmit={signup}>
        <LargeInput label="Email address" placeholder="Your Email" autoComplete="email" value={email} onChange={setEmail} />
        <LargeInput label="Password" type="password" placeholder="Password" autoComplete="new-password" value={password} onChange={setPassword} />
        <LargeInput
          label="Please re-type password"
          type="password"
          placeholder="Please re-type password"
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
        />
        <div className="flex items-center gap-2">
          <Checkbox id={termsId} checked={terms} onCheckedChange={(c) => setTerms(c === true)} />
          <label htmlFor={termsId}>Accept</label>
          <a href="https://app.termly.io/document/privacy-policy/408e5840-9de5-48cb-b09c-38cbb4507d57" target="_blank" rel="noopener noreferrer">
            terms and conditions
          </a>
        </div>
        <Button type="submit" variant="info" className={largeButton} disabled={busy}>
          Sign up
        </Button>
      </form>
    </AuthBox>
  );
}
