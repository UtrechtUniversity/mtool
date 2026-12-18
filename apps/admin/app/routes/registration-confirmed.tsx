import { useLocation } from "react-router";
import { AuthBox, MailNotice } from "../components/auth-box";

export default function RegistrationConfirmed() {
  const email = (useLocation().state as { email?: string } | null)?.email ?? "";
  return (
    <AuthBox title="Thank you for your registration!">
      <p>
        You will receive an activation email at <span className="font-semibold text-heading">{email}</span>
      </p>
      <MailNotice />
    </AuthBox>
  );
}
