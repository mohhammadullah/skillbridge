import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your SkillBridge account as a customer or freelancer.",
};

export default function RegisterPage(): React.JSX.Element {
  return (
    <AuthShell
      eyebrow="Join SkillBridge"
      title="A better way to work together."
      description="Create an account to connect with trusted professionals and clients through a platform designed for clarity, security, and quality."
      footer={<span>By creating an account, you agree to use SkillBridge responsibly and acknowledge our <Link href="/terms" className="text-electric-blue font-medium hover:underline">Terms</Link> and <Link href="/privacy" className="text-electric-blue font-medium hover:underline">Privacy Policy</Link>.</span>}
    >
      <Suspense fallback={<div className="text-muted-foreground text-sm">Loading form...</div>}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
