"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { useUserStore } from "@/stores/user-store";
import {
  readCheckoutReturn,
  waitForPurchasedCredits,
} from "@/lib/checkout-return";

function WaitForPurchasedCredits() {
  const refreshUser = useUserStore((s) => s.refreshUser);

  useMountEffect(() => {
    const leave = new AbortController();
    void waitForPurchasedCredits({
      readCredits: async () => {
        await refreshUser();
        return useUserStore.getState().credits;
      },
      signal: leave.signal,
    });
    return () => leave.abort();
  });

  return null;
}

/** Must sit inside <Suspense>: it reads the query string. */
export function CheckoutReturnNotice() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState(() => readCheckoutReturn(searchParams));
  const { user: clerkUser } = useUser();

  useMountEffect(() => {
    if (status && window.location.search) {
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
    }
  });

  const clerkUserId = clerkUser?.id;

  if (!status) return null;

  const paid = status === "success";

  return (
    <>
      {paid && clerkUserId && <WaitForPurchasedCredits key={clerkUserId} />}
      <output className="mb-10 flex animate-rise items-start gap-4 rounded-xl border border-line bg-paper-2 p-5 sm:p-6 md:mb-14">
        <span
          aria-hidden
          className={`mt-2 size-2 shrink-0 rounded-full ${paid ? "bg-accent" : "bg-ink-3"}`}
        />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[26px] leading-[1.1] tracking-[-0.015em] sm:text-[30px]">
            {paid ? "Payment complete. Thank you." : "Payment cancelled."}
          </p>
          <p className="mt-2 max-w-[38rem] text-[15px] leading-[1.6] text-ink-2">
            {paid
              ? "Your credits are being added to your account and the balance in the header updates in a moment. Credits never expire."
              : "You have not been charged and nothing changed on your account. Pick a pack below whenever you are ready."}
          </p>
          {paid && (
            <Button asChild size="sm" className="mt-4">
              <Link href="/generate">Start designing</Link>
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 -mt-2 shrink-0 text-ink-2"
          aria-label="Dismiss message"
          onClick={() => setStatus(null)}
        >
          <X className="size-4" />
        </Button>
      </output>
    </>
  );
}
