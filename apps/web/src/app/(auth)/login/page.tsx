import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { Skeleton } from "@/components/ui/skeleton";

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
      footer={<span>Protected by secure, HttpOnly session cookies. <Link href="/privacy" className="text-primary font-medium hover:underline">Privacy Policy</Link></span>}
    >
      <Suspense fallback={<div aria-hidden="true" className="space-y-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
