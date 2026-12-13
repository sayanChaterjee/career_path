"use client";

import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Me } from "@careerpath/contracts";
import { buttonStyles } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Turnstile } from "./turnstile";

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  expired: "That sign-in link expired or was already used. Please try again.",
  failed: "Google sign-in did not complete. Please try again.",
  unverified: "Your Google account's email is not verified.",
  not_allowed: "This Google account does not have access to CareerPath.",
  signups_paused:
    "CareerPath has reached its limit of new accounts for today. Please try again tomorrow; existing accounts can still sign in.",
  unavailable: "Sign-in is not configured on this server yet.",
  challenge: "The quick check that you are not a bot did not pass. Please try again.",
  blocked: "This account has been suspended for misuse.",
};

function safeNext(raw: string | null): string {
  if (!raw || raw === "/" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\"))
    return "/dashboard";
  return raw;
}

export function SignIn({ siteKey }: { siteKey: string | null }) {
  const [token, setToken] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [waking, setWaking] = useState(false);
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const error = params.get("error");

  useEffect(() => {
    if (error) return;
    const controller = new AbortController();
    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (res.ok && Me.safeParse(await res.json()).success) window.location.replace(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [error, next]);

  return (
    <div className="space-y-5">
      {error && <Notice tone="bad">{ERRORS[error] ?? ERRORS.failed}</Notice>}
      {siteKey && (
        <Turnstile
          siteKey={siteKey}
          onToken={(t) => {
            setToken(t);
            if (t) setCheckFailed(false);
          }}
          onError={() => setCheckFailed(true)}
        />
      )}
      {checkFailed && (
        <Notice tone="warn">
          The bot check could not load. Check your connection or turn off content blockers, then
          reload the page.
        </Notice>
      )}
      {siteKey && !token ? (
        <span
          aria-disabled
          className={buttonStyles({
            variant: "primary",
            size: "lg",
            className: "w-full cursor-not-allowed opacity-50",
          })}
        >
          <GoogleIcon />
          Continue with Google
        </span>
      ) : (
        <a
          href={`/api/auth/google?next=${encodeURIComponent(next)}${token ? `&cf=${encodeURIComponent(token)}` : ""}`}
          onClick={() => setTimeout(() => setWaking(true), 4_000)}
          className={buttonStyles({ variant: "primary", size: "lg", className: "w-full" })}
        >
          <GoogleIcon />
          Continue with Google
        </a>
      )}
      {waking && (
        <Notice>
          Waking the server up. After a quiet spell the first sign-in can take up to a minute.
        </Notice>
      )}
      <div className="flex gap-3 rounded-xl border border-line bg-wash p-3.5 text-xs leading-relaxed text-subtle">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" />
        <p>
          We use your Google account only to know who you are: your email and name. Your resumes and
          plans are visible to you alone, and you can delete your account and everything in it at
          any time.
        </p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
