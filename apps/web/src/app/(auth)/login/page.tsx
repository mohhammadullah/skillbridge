import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your SkillBridge account.",
};

export default function LoginPage(): React.JSX.Element {
  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Pick up where you left off."
      description="Sign in to manage your work, conversations, and opportunities with the same secure SkillBridge account."
      footer={<span>Protected by secure, HttpOnly session cookies.</span>}
    >
      <Suspense fallback={<div className="text-muted-foreground text-sm">Loading form...</div>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
