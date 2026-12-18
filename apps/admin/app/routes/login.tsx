import { Button } from "@mtool/ui/components/button";
import { Separator } from "@mtool/ui/components/separator";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AuthBox, LargeInput, largeButton } from "../components/auth-box";
import { ApiError, afterLogin, api, errorMessage } from "../lib/api";
import { currentAccount, sessionExpired, setError, setMessage } from "../lib/store";

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notVerified, setNotVerified] = useState(false);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try {
      currentAccount.set(await api.login(email, password));
      sessionExpired.set(false);
      navigate(afterLogin(searchParams.get("redirect")));
    } catch (err) {
      setNotVerified(err instanceof ApiError && err.status === 400);
      setError(errorMessage(err, "That email and password combination is incorrect."));
    }
  }

  async function resend() {
    try {
      setMessage((await api.resendVerification(email, password)).message);
      navigate("/verification-resent-confirmed", { state: { email } });
    } catch (err) {
      setError(errorMessage(err, "Account could not be verified."));
    } finally {
      setNotVerified(false);
    }
  }

  return (
    <AuthBox title="Login">
      <form autoComplete="on" className="space-y-6" onSubmit={login}>
        <LargeInput label="Email address" placeholder="Your Email" autoComplete="email" value={email} onChange={setEmail} />
        <LargeInput label="Password" type="password" placeholder="Your Password" autoComplete="current-password" value={password} onChange={setPassword} />
        <p>
          <Link to="/reset-request">Forgot password?</Link>
        </p>
        {notVerified ? (
          <Button type="button" variant="warning" className={largeButton} onClick={() => void resend()}>
            Resent verification
          </Button>
        ) : (
          <Button type="submit" variant="info" className={largeButton}>
            Log in
          </Button>
        )}
        <Separator />
        <div className="text-center">
          Not registered yet? Sign up <Link to="/registration">here</Link>
        </div>
      </form>
    </AuthBox>
  );
}
