"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignUpButton } from "@clerk/nextjs";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CheckoutReturnNotice } from "@/components/checkout-return-notice";
import { LINK_CLASS } from "@/components/seo/comparison-layout";
import { useHydratedUser } from "@/hooks/use-hydrated-user";
import { CREDIT_PACKAGES as PACKS, QUALITY_OPTIONS } from "@/lib/constants";
import { cn, formatCredits } from "@/lib/utils";
import { isGuestDesignOffered } from "@/lib/guest-design-config";
import type { IPricingComparisonRow } from "@/lib/seo/competitor-data";

type Pack = (typeof PACKS)[number];
type PackOf<Id extends Pack["id"]> = Extract<Pack, { id: Id }>;

function summary(pkg: Pack) {
  return {
    credits: pkg.credits,
    perCredit: euros(pkg.priceCents / pkg.credits),
  };
}

function euros(cents: number): string {
  return `€${(Math.round(cents) / 100).toFixed(2)}`;
}

const [starterPack, growthPack, premiumPack] = PACKS satisfies readonly [
  PackOf<"starter">,
  PackOf<"growth">,
  PackOf<"premium">,
];
const STARTER = summary(starterPack);
const GROWTH = summary(growthPack);
const PREMIUM = summary(premiumPack);
const TIERS = Object.values(QUALITY_OPTIONS);
const QUICK = QUALITY_OPTIONS.standard;
const PRO = QUALITY_OPTIONS.premium;
const ULTRA = QUALITY_OPTIONS.ultra;

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const CREDIT_PACKAGES = [
  {
    id: "free",
    name: "Free",
    credits: 1,
    price: 0,
    priceDisplay: "€0",
    priceId: null,
    description: "Perfect for trying out",
    features: [
      "1 free Quick design included",
      "All design themes",
      "No credit card required",
    ],
    popular: false,
    free: true,
  },
  {
    id: "starter",
    name: "Starter",
    credits: STARTER.credits,
    price: 9.99,
    priceDisplay: "€9.99",
    description: "Best for occasional use",
    features: [
      `${STARTER.credits} credits`,
      `Up to ${STARTER.credits} designs`,
      "Credits never expire",
      "All design themes",
    ],
    popular: false,
  },
  {
    id: "growth",
    name: "Growth",
    credits: GROWTH.credits,
    price: 19.99,
    priceDisplay: "€19.99",
    description: "Best for regular users",
    features: [
      `${GROWTH.credits} credits`,
      `Up to ${GROWTH.credits} designs`,
      "Credits never expire",
      "Priority support",
    ],
    popular: true,
  },
  {
    id: "premium",
    name: "Premium",
    credits: PREMIUM.credits,
    price: 29.99,
    priceDisplay: "€29.99",
    description: "Best for professionals",
    features: [
      `${PREMIUM.credits} credits`,
      `Up to ${PREMIUM.credits} designs`,
      "Credits never expire",
      "24/7 priority support",
    ],
    popular: false,
  },
];

const COST_ROWS = [
  { pack: "Free", price: "€0", credits: "1", perCredit: "€0" },
  {
    pack: "Starter",
    price: "€9.99 one-time",
    credits: String(STARTER.credits),
    perCredit: STARTER.perCredit,
  },
  {
    pack: "Growth",
    price: "€19.99 one-time",
    credits: String(GROWTH.credits),
    perCredit: GROWTH.perCredit,
  },
  {
    pack: "Premium",
    price: "€29.99 one-time",
    credits: String(PREMIUM.credits),
    perCredit: PREMIUM.perCredit,
  },
];

const FAQS = [
  {
    q: "Do Magic Room credits expire?",
    a: "No. Credits are stored as a balance on your account and only decrease when you run a generation. There is no monthly reset and no expiry date, so a pack bought today is still usable a year from now.",
  },
  {
    q: "Is there a free version of Magic Room?",
    a: isGuestDesignOffered()
      ? "Yes. You can try one Quick design on your own room photo without an account (the number of free guest designs is limited each day); sign up free to download it. Every new account also gets 1 free credit with no payment card required, for one more Quick design."
      : "Yes. Every new account gets 1 free credit on signup with no payment card required. That credit produces one full Quick design: a redesigned version of your room.",
  },
  {
    q: "Is there a subscription?",
    a: "No. Magic Room has no subscription of any kind — checkout creates a one-time payment, so there is no recurring charge and nothing to cancel. You buy credits when you need them and they stay on your account.",
  },
  {
    q: "How much does AI interior design cost?",
    a: `On Magic Room, one design costs ${PREMIUM.perCredit} to ${STARTER.perCredit} for ${QUICK.name} (${formatCredits(QUICK.credits)}), twice that for ${PRO.name} and three times for ${ULTRA.name}, depending on the pack you buy. Subscription tools charge a fee every month or year instead, whether you design or not: Reimagine Home costs $14 to $99 a month and DecorAI $24 a month (their pricing pages, as of December 2026). The table above shows how each tool bills.`,
  },
  {
    q: "Can you use the designs commercially?",
    a: "Yes. Every design carries full commercial rights, including the one from your free credit — real estate listing photos, client presentations, Airbnb listing imagery, and renovation decks are all permitted.",
  },
  {
    q: "What happens to your photo when you generate a design?",
    a: "Magic Room does not save your photo. It is processed in memory for the length of the request; to make the design it goes through OpenRouter to Google or OpenAI, under their terms. No copy is written to a storage bucket or a database.",
  },
  {
    q: "What if a generation fails?",
    a: "The credit is refunded automatically. If the AI call errors or times out, the credit goes straight back onto your balance rather than being consumed.",
  },
];

const H2 =
  "font-serif text-[clamp(34px,4.4vw,56px)] font-normal leading-[1.02] tracking-[-0.022em] text-balance";

const checkoutResponseSchema = z.object({ url: z.string().optional() });

async function startCheckout(packageId: string) {
  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packageId }),
    });

    const data: unknown = await response.json();
    const parsed = checkoutResponseSchema.safeParse(data);

    if (parsed.success && parsed.data.url) {
      window.location.href = parsed.data.url;
    } else {
      toast.error("Failed to create checkout session");
    }
  } catch {
    toast.error("Failed to initiate purchase. Please try again.");
  }
}

export function PricingContent({
  comparison,
}: {
  comparison: IPricingComparisonRow[];
}) {
  const { user: clerkUser, isLoaded } = useHydratedUser();
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);

  const handlePurchase = async (packageId: string) => {
    if (!clerkUser) return;

    setLoading(packageId);
    await startCheckout(packageId);
    setLoading(null);
  };

  return (
    <div className="pb-24 md:pb-32">
      <section className="container-page pt-10 sm:pt-14 md:pt-20">
        <Suspense fallback={null}>
          <CheckoutReturnNotice />
        </Suspense>

        <div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-12">
          <h1 className="font-serif text-[clamp(52px,8vw,112px)] font-normal leading-[0.92] tracking-[-0.03em] lg:col-span-6">
            Magic Room Pricing
          </h1>
          <p className="max-w-[38rem] text-[16px] leading-[1.6] text-ink-2 sm:text-[17px] lg:col-span-6 lg:pb-2">
            Magic Room costs €9.99 for {STARTER.credits} credits, €19.99 for{" "}
            {GROWTH.credits} credits, or €29.99 for {PREMIUM.credits} credits —
            all one-time payments, never a subscription. That works out to{" "}
            {STARTER.perCredit}, {GROWTH.perCredit}, and {PREMIUM.perCredit} per
            credit. A Quick design uses 1 credit, Pro 2 and Ultra 3. Credits
            never expire, and every new account gets 1 free design with no card
            required.
            {isGuestDesignOffered() &&
              " You can also try one Quick design before signing up."}
          </p>
        </div>

        <div className="mt-12 grid gap-3 sm:grid-cols-2 md:mt-16 lg:grid-cols-4">
          {CREDIT_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={cn(
                "relative flex flex-col rounded-xl border p-6 sm:p-7",
                pkg.popular
                  ? "border-transparent bg-night text-cream"
                  : "border-line bg-paper-2 text-ink",
              )}
            >
              <div className="flex min-h-7 items-center justify-between gap-3">
                {pkg.popular && (
                  <span className="order-last inline-flex items-center gap-1.5 rounded-full bg-cream/10 px-2.5 py-1 text-xs font-medium text-cream">
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-accent"
                    />
                    Most popular
                  </span>
                )}
                <h3 className="text-[15px] font-medium tracking-[-0.005em]">
                  {pkg.name}
                </h3>
              </div>

              <div className="mt-8 flex items-baseline gap-2">
                <span className="font-serif text-[64px] leading-[0.9] tracking-[-0.03em] tabular-nums">
                  {pkg.priceDisplay}
                </span>
                {!pkg.free && (
                  <span className={pkg.popular ? "text-cream-2" : "text-ink-3"}>
                    {" "}
                    one-time
                  </span>
                )}
                {pkg.free && (
                  <span className={pkg.popular ? "text-cream-2" : "text-ink-3"}>
                    {" "}
                    forever
                  </span>
                )}
              </div>
              <p
                className={cn(
                  "mt-3 text-sm",
                  pkg.popular ? "text-cream-2" : "text-ink-2",
                )}
              >
                {pkg.description}
              </p>

              <ul
                className={cn(
                  "mt-6 space-y-3 border-t pt-6",
                  pkg.popular ? "border-cream/15" : "border-line",
                )}
              >
                {pkg.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2.5 text-[14.5px] leading-snug"
                  >
                    <Check
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        pkg.popular ? "text-cream-2" : "text-ink-3",
                      )}
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-8">
                {pkg.free ? (
                  clerkUser ? (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => router.push("/generate")}
                    >
                      Go to generate
                    </Button>
                  ) : (
                    <SignUpButton mode="modal">
                      <Button variant="outline" className="w-full">
                        Get started free
                      </Button>
                    </SignUpButton>
                  )
                ) : clerkUser ? (
                  <Button
                    variant={pkg.popular ? "cream" : "default"}
                    className="w-full"
                    onClick={() => void handlePurchase(pkg.id)}
                    disabled={loading === pkg.id}
                  >
                    {loading === pkg.id ? "Loading..." : `Purchase ${pkg.name}`}
                  </Button>
                ) : (
                  <SignUpButton mode="modal">
                    <Button
                      variant={pkg.popular ? "cream" : "default"}
                      className="w-full"
                    >
                      {isLoaded ? "Sign up to purchase" : "Loading..."}
                    </Button>
                  </SignUpButton>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="container-page mt-24 md:mt-36">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <h2 className={H2}>What does one credit get you?</h2>
            <p className="mt-5 max-w-[34rem] text-[16px] leading-[1.6] text-ink-2">
              Each design returns one redesign of your room you can compare with
              your original photo. What it costs depends on the quality you
              pick:
            </p>
            <ul className="mt-5 max-w-[34rem] divide-y divide-line border-y border-line">
              {TIERS.map((tier) => (
                <li
                  key={tier.id}
                  className="flex items-baseline justify-between gap-4 py-3.5"
                >
                  <span className="shrink-0 whitespace-nowrap">
                    <span className="font-medium text-ink">{tier.name}</span>{" "}
                    <span className="text-ink-2">
                      {formatCredits(tier.credits)}
                    </span>
                  </span>
                  <span className="text-right text-[14px] text-ink-3">
                    {tier.description}, {tier.waitText}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="overflow-x-auto rounded-xl border border-line lg:col-span-7 lg:self-end">
            <table className="w-full text-left text-[14px] sm:text-[14.5px]">
              <thead>
                <tr className="border-b border-line bg-paper-2 text-[11px] uppercase tracking-[0.14em] text-ink-3">
                  <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                    Pack
                  </th>
                  <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                    Price
                  </th>
                  <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                    Credits
                  </th>
                  <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                    Cost per credit
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {COST_ROWS.map((row) => (
                  <tr
                    key={row.pack}
                    className="border-b border-line last:border-b-0"
                  >
                    <td className="px-3 py-4 font-medium sm:px-5">
                      {row.pack}
                    </td>
                    <td className="px-3 py-4 text-ink-2 sm:px-5">
                      {row.price}
                    </td>
                    <td className="px-3 py-4 text-ink-2 sm:px-5">
                      {row.credits}
                    </td>
                    <td className="px-3 py-4 font-serif text-[22px] leading-none sm:px-5">
                      {row.perCredit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="container-page mt-24 md:mt-36">
        <h2 className={cn(H2, "max-w-[22ch]")}>
          AI interior design without a subscription
        </h2>
        <p className="mt-6 max-w-[44rem] text-[16px] leading-[1.6] text-ink-2 sm:text-[17px]">
          Magic Room sells one-time credit packs with no subscription, and so do{" "}
          {listNames(
            comparison.filter((c) => c.kind === "one-time").map((c) => c.name),
          )}
          .{" "}
          {listNames(
            comparison
              .filter((c) => c.kind === "subscription")
              .map((c) => c.name),
          )}{" "}
          are subscriptions: you pay every month or year whether you design or
          not. Here is how each tool bills and whether its credits expire, taken
          from its own pricing page; each row says when we read it.
        </p>
        <div className="mt-10 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[40rem] text-left text-[14px] leading-relaxed sm:text-[14.5px]">
            <thead>
              <tr className="border-b border-line bg-paper-2 text-[11px] uppercase tracking-[0.14em] text-ink-3">
                <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                  Tool
                </th>
                <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                  How you pay
                </th>
                <th className="px-3 py-3.5 align-bottom font-medium sm:px-5">
                  Do credits expire?
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="px-3 py-4 align-top font-medium sm:px-5">
                  Magic Room
                </td>
                <td className="px-3 py-4 align-top text-ink-2 sm:px-5">
                  One-time packs, no subscription: €9.99 for {STARTER.credits},
                  €19.99 for {GROWTH.credits} or €29.99 for {PREMIUM.credits}{" "}
                  credits. A {QUICK.name} design uses{" "}
                  {formatCredits(QUICK.credits)}.
                </td>
                <td className="px-3 py-4 align-top text-ink-2 sm:px-5">
                  No. Credits stay on your balance until you use them.
                </td>
              </tr>
              {comparison.map((row) => (
                <tr
                  key={row.slug}
                  className="border-b border-line last:border-b-0"
                >
                  <td className="px-3 py-4 align-top font-medium sm:px-5">
                    <Link
                      href={`/alternatives/${row.slug}`}
                      className={LINK_CLASS}
                    >
                      {row.name}
                    </Link>
                  </td>
                  <td className="px-3 py-4 align-top text-ink-2 sm:px-5">
                    {row.billing}
                  </td>
                  <td className="px-3 py-4 align-top text-ink-2 sm:px-5">
                    {row.creditsExpire}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="container-page mt-24 md:mt-36">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <h2
            className={cn(
              H2,
              "lg:sticky lg:top-28 lg:col-span-4 lg:self-start",
            )}
          >
            Pricing questions
          </h2>
          <div className="border-t border-line lg:col-span-8">
            {FAQS.map((item) => (
              <div key={item.q} className="border-b border-line py-7 md:py-8">
                <h3 className="font-serif text-[24px] font-normal leading-[1.15] tracking-[-0.015em] md:text-[28px]">
                  {item.q}
                </h3>
                <p className="mt-3 max-w-[40rem] text-[15.5px] leading-[1.65] text-ink-2">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
