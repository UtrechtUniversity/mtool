import { Button } from "@mtool/ui/components/button";
import { Link, useNavigate } from "react-router";
import { AuthBox } from "../components/auth-box";
import { api } from "../lib/api";
import { currentAccount, setError } from "../lib/store";

export default function Cancellation() {
  const navigate = useNavigate();

  async function cancel() {
    try {
      await api.cancelAccount();
      currentAccount.set(null);
      navigate("/");
    } catch {
      setError("Error: Account cancellation failed.");
    }
  }

  return (
    <AuthBox title="Account cancellation">
      <p>Your account will be cancelled.</p>
      <p className="text-xl font-semibold text-destructive">All your data will be deleted and can not be restored!</p>
      <div className="flex justify-between">
        <Button variant="info" asChild>
          <Link to="/">Abort</Link>
        </Button>
        <Button type="button" variant="destructive" onClick={() => void cancel()}>
          Cancel account
        </Button>
      </div>
    </AuthBox>
  );
}
