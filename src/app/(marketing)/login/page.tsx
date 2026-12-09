import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { Skeleton } from "@/components/ui/States";

export const metadata: Metadata = {
  title: "Log In",
  description: "Log in to your RishteyZindagi account with your password, a WhatsApp code or an e-mail code.",
  alternates: { canonical: "/login" },
};

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in with your password, or get a one-time code on WhatsApp or e-mail."
      panelTitle="Pick up where your search left off"
      panelText="Your matches, interests and messages are waiting for you."
      footer={
        <>
          Asked to delete your account?{" "}
          <Link href="/recover-account" className="rz-focus font-semibold text-rz-maroon hover:underline">
            Recover it
          </Link>
        </>
      }
    >
      {/* LoginForm reads ?next= / ?expired= on the client so this page stays static. */}
      <Suspense fallback={<Skeleton className="h-80 w-full rounded-xl" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
