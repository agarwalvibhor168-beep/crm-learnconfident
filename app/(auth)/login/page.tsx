"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { login, type LoginState } from "./actions";

function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const inactive = useSearchParams().get("error") === "inactive";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form action={action} className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">LearnConfident CRM</h1>
          <p className="text-sm text-slate-500">Sign in with your work email</p>
        </div>
        {(state.error || inactive) && (
          <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">
            {state.error ?? "Your account is not active. Ask an admin to activate it."}
          </p>
        )}
        <label className="block text-sm font-medium text-slate-700">Email
          <input name="email" type="email" required autoComplete="email"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none" />
        </label>
        <label className="block text-sm font-medium text-slate-700">Password
          <input name="password" type="password" required autoComplete="current-password"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none" />
        </label>
        <button disabled={pending}
          className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
