import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupFlow } from "@/components/auth/SignupFlow";
import { Skeleton } from "@/components/ui/States";

export const metadata: Metadata = {
  title: "Create Your Free Profile",
  description: "Create your free RishteyZindagi profile in a few minutes — verify with WhatsApp or e-mail.",
  alternates: { canonical: "/signup" },
};

export default function SignupPage() {
  return (
    <AuthShell
      wide
      title="Create your free profile"
      subtitle="Four short steps. Verify with a code on WhatsApp or e-mail, choose a password, and you're in."
      panelTitle="A good rishta starts with a true profile"
      panelText="Tell us a little about yourself. Families across India and the Gulf use RishteyZindagi to find the right match."
    >
      {/* SignupFlow reads ?next= on the client so this page stays static. */}
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <SignupFlow />
      </Suspense>
    </AuthShell>
  );
}
