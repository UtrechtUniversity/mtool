import { Link } from "react-router";
import { AuthBox } from "../components/auth-box";

export default function AccountConfirmed() {
  return (
    <AuthBox wide>
      <p className="text-xl font-semibold text-heading">Your account is now verified.</p>
      <p className="text-xl font-semibold text-heading">
        You can login <Link to="/login">here.</Link>
      </p>
    </AuthBox>
  );
}
