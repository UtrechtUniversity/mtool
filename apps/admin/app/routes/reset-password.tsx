import { Button } from "@mtool/ui/components/button";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { AuthBox, LargeInput, largeButton } from "../components/auth-box";
import { api } from "../lib/api";
import { setError, setMessage } from "../lib/store";

export default function ResetPassword() {
  const { id = "", token = "" } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirmation) return setError("Error: Passwords do not match");
    if (password.length < 8) return setError("Error: Password is too short. Minimum 8 characters.");
    try {
      await api.resetPassword(id, token, password);
      setMessage("Successful password reset!");
      navigate("/login");
    } catch {
      setError("Password reset Error");
    }
  }

  return (
    <AuthBox title="Password reset">
      <form onSubmit={reset}>
        <LargeInput label="New password" type="password" placeholder="Password" autoComplete="new-password" value={password} onChange={setPassword} />
        <LargeInput
          label="Please re-type new password"
          type="password"
          placeholder="Please re-type password"
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
        />
        <Button type="submit" variant="info" className={largeButton}>
          Set new password
        </Button>
      </form>
    </AuthBox>
  );
}
