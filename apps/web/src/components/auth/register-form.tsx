"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ApiClientError } from "@/lib/api/client";
import { registerSchema, type RegisterFormValues } from "@/lib/auth/schemas";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/dashboard";
  }
  return value;
}

export function RegisterForm(): React.JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { register: registerAccount } = useAuth();
  const [rootError, setRootError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: "CUSTOMER",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      await registerAccount({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
        role: values.role,
      });
      router.push(safeNextPath(searchParams.get("next")));
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setRootError(error.message);
        return;
      }
      setRootError("We couldn't create your account right now. Please try again.");
    }
  });

  return (
    <form className="space-y-5" onSubmit={(e) => void onSubmit(e)} noValidate>
      <div className="space-y-2">
        <h2 className="text-navy text-2xl font-semibold tracking-tight">Create your account</h2>
        <p className="text-muted-foreground text-sm">Start with the role that fits how you want to use SkillBridge.</p>
      </div>

      {rootError ? <Alert variant="destructive">{rootError}</Alert> : null}

      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" autoComplete="name" autoFocus placeholder="Your name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "name-error" : undefined} {...register("name")} />
        {errors.name ? <p id="name-error" className="text-sm font-medium text-red-700">{errors.name.message}</p> : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} {...register("email")} />
        {errors.email ? <p id="email-error" className="text-sm font-medium text-red-700">{errors.email.message}</p> : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="role">I am joining as</Label>
        <Select
          id="role"
          aria-invalid={!!errors.role}
          aria-describedby={errors.role ? "role-error" : "role-hint"}
          {...register("role")}
        >
          <option value="CUSTOMER">Customer</option>
          <option value="FREELANCER">Freelancer</option>
        </Select>
        {errors.role ? <p id="role-error" className="text-sm font-medium text-red-700">{errors.role.message}</p> : <p id="role-hint" className="text-xs leading-5 text-muted-foreground">You can use marketplace features based on your account role and permissions.</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Input id="password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" className="pr-11" aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-error" : "password-hint"} {...register("password")} />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="text-muted-foreground hover:text-foreground absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icon name={showPassword ? "eyeOff" : "eye"} className="h-[18px] w-[18px]" />
          </button>
        </div>
        {errors.password ? <p id="password-error" className="text-sm font-medium text-red-700">{errors.password.message}</p> : <p id="password-hint" className="text-xs leading-5 text-muted-foreground">At least 8 characters.</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <div className="relative">
          <Input id="confirmPassword" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="Re-enter your password" className="pr-11" aria-invalid={!!errors.confirmPassword} aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined} {...register("confirmPassword")} />
          <button
            type="button"
            onClick={() => setShowConfirmPassword((v) => !v)}
            aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
            aria-pressed={showConfirmPassword}
            className="text-muted-foreground hover:text-foreground absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icon name={showConfirmPassword ? "eyeOff" : "eye"} className="h-[18px] w-[18px]" />
          </button>
        </div>
        {errors.confirmPassword ? <p id="confirmPassword-error" className="text-sm font-medium text-red-700">{errors.confirmPassword.message}</p> : null}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
        {isSubmitting ? "Creating account..." : "Create account"}
      </Button>

      <p className="text-muted-foreground text-sm">
        Already have an account?{" "}
        <Link href="/login" className="text-primary font-medium hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
