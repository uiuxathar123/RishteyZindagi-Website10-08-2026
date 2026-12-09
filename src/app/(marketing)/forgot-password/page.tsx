import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordFlow } from "@/components/auth/ResetPasswordFlow";

export const metadata: Metadata = {
  title: "Reset Your Password",
  description: "Reset your RishteyZindagi password with a one-time code on WhatsApp or e-mail.",
  alternates: { canonical: "/forgot-password" },
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="We'll send a one-time code on WhatsApp or e-mail. Resetting signs you out of every device."
      panelTitle="Locked out? It happens."
      panelText="A one-time code is all you need to set a new password and get back to your matches."
      footer={
        <>
          Remembered it?{" "}
          <Link href="/login" className="rz-focus font-semibold text-rz-maroon hover:underline">
            Back to log in
          </Link>
        </>
      }
    >
      <ResetPasswordFlow />
    </AuthShell>
  );
}
