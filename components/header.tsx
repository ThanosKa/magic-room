"use client";

import { useRef, useState, type CSSProperties, type RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { useUserStore } from "@/stores/user-store";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand-mark";
import { useHydratedUser } from "@/hooks/use-hydrated-user";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn, formatCredits } from "@/lib/utils";

const NAV = [
  { href: "/generate", label: "Generate" },
  { href: "/design", label: "Design Ideas" },
  { href: "/blog", label: "Blog" },
  { href: "/alternatives", label: "Alternatives" },
  { href: "/pricing", label: "Pricing" },
];

const DESKTOP_QUERY = "(min-width: 1024px)";

const COMPACT_AFTER = 40;
const FULL_BEFORE = 20;
const SHRINK = 0.09;

type BarFit = {
  inset: number;
  scale: number;
  radius: number;
};

function useBarFit(bar: RefObject<HTMLDivElement | null>) {
  const [fit, setFit] = useState<BarFit | null>(null);
  const [live, setLive] = useState(false);

  useMountEffect(() => {
    const el = bar.current;
    if (!el) return;
    let frame = 0;
    const items = Array.from(el.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.hasAttribute("data-bar-item"),
    );

    const measure = () => {
      const cs = getComputedStyle(el);
      const width = el.clientWidth;
      const shown = items.filter((i) => i.offsetWidth > 0);
      const used =
        shown.reduce((sum, i) => sum + i.offsetWidth, 0) +
        parseFloat(cs.columnGap || "0") * Math.max(0, shown.length - 1) +
        parseFloat(cs.paddingLeft) +
        parseFloat(cs.paddingRight);
      const inset = Math.max(
        0,
        Math.floor(Math.min(width * SHRINK, (width - used) / 2)),
      );
      const next = {
        inset,
        scale: width ? (width - 2 * inset) / width : 1,
        radius: el.clientHeight / 2,
      };
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => setLive(true));
        });
      }
      setFit((prev) =>
        prev &&
        prev.inset === next.inset &&
        prev.radius === next.radius &&
        Math.abs(prev.scale - next.scale) < 1e-4
          ? prev
          : next,
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    items.forEach((i) => ro.observe(i));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  return { fit, live };
}

function isCurrent({ pathname, href }: { pathname: string; href: string }) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Credits({
  onClick,
  className,
}: {
  onClick?: () => void;
  className?: string;
}) {
  const { credits, isLoading, user, error } = useUserStore();
  const pending = isLoading || (!user && !error);

  return (
    <Link
      href="/pricing"
      onClick={onClick}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-accent/10 px-3.5 text-[13px] font-medium tabular-nums text-accent transition-colors duration-200 hover:bg-accent/15 motion-reduce:transition-none",
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
      {pending ? (
        <>
          <span aria-hidden="true">…</span>
          <span className="sr-only">Loading credits</span>
        </>
      ) : (
        formatCredits(credits)
      )}
    </Link>
  );
}

function MenuOpenEffects({
  burgerRef,
  onDismiss,
}: {
  burgerRef: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
}) {
  useMountEffect(() => {
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onDismiss();
      burgerRef.current?.focus();
    };
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onMq = () => mq.matches && onDismiss();

    window.addEventListener("keydown", onKey);
    mq.addEventListener("change", onMq);
    return () => {
      document.documentElement.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onMq);
    };
  });

  return null;
}

export function Header() {
  const { isSignedIn, isLoaded } = useHydratedUser();
  const pathname = usePathname();

  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn !== null && openOn === pathname;
  const close = () => setOpenOn(null);

  const [scrolled, setScrolled] = useState(false);
  const [past, setPast] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { fit, live } = useBarFit(barRef);
  const reduced = usePrefersReducedMotion();

  useMountEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      setPast((was) => (was ? y > FULL_BEFORE : y > COMPACT_AFTER));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  });

  const compact = past && !reduced && fit !== null && fit.inset > 0;
  const shift = (dir: 1 | -1): CSSProperties | undefined =>
    compact
      ? { transform: `translateX(${dir * (fit?.inset ?? 0)}px)` }
      : undefined;
  const bgStyle: CSSProperties | undefined = fit
    ? {
        transform: compact ? `scaleX(${fit.scale})` : undefined,
        borderRadius: compact
          ? `${fit.radius / fit.scale}px / ${fit.radius}px`
          : `${fit.radius}px`,
      }
    : undefined;
  const slide =
    live &&
    "transition-transform duration-400 ease-out motion-reduce:transition-none";

  return (
    <header className="sticky top-0 z-40 px-3 pb-1.5 pt-2 sm:px-6 sm:pb-2 sm:pt-3 lg:px-12">
      <div
        ref={barRef}
        data-scrolled={scrolled || open}
        data-compact={compact}
        className="group/bar relative isolate mx-auto flex h-[52px] max-w-[1344px] items-center gap-6 pl-3 pr-1.5 sm:h-14 sm:pl-4 sm:pr-2"
      >
        <span
          aria-hidden="true"
          style={bgStyle}
          className={cn(
            "pointer-events-none absolute inset-0 -z-10 rounded-full border border-transparent bg-paper/72 backdrop-blur-[16px] backdrop-saturate-[1.2] group-data-[scrolled=true]/bar:border-line group-data-[scrolled=true]/bar:bg-paper/88 group-data-[scrolled=true]/bar:shadow-[0_8px_30px_rgb(23_20_15/0.08)]",
            live &&
              "transition-[transform,border-radius,background-color,border-color,box-shadow] duration-400 ease-out motion-reduce:transition-none",
          )}
        />

        <div
          data-bar-item
          className={cn("flex shrink-0", slide)}
          style={shift(1)}
        >
          <BrandMark priority />
        </div>

        <nav
          data-bar-item
          aria-label="Main"
          className="mx-auto hidden gap-0.5 lg:flex"
        >
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={
                isCurrent({ pathname, href: n.href }) ? "page" : undefined
              }
              className="inline-flex h-10 items-center rounded-full px-3.5 text-sm font-medium text-ink-2 transition-colors duration-200 hover:bg-ink/5 hover:text-ink aria-[current=page]:text-ink motion-reduce:transition-none"
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div
          data-bar-item
          style={shift(-1)}
          className={cn(
            "hidden items-center gap-1.5 lg:flex",
            live &&
              "transition-[opacity,transform] duration-[200ms,400ms] ease-out motion-reduce:transition-none",
            !isLoaded && "opacity-0",
          )}
        >
          {isSignedIn ? (
            <>
              <Credits className="mr-1.5" />
              <span className="inline-flex size-11 items-center justify-center">
                <UserButton />
              </span>
            </>
          ) : (
            <>
              <SignInButton mode="modal">
                <Button variant="ghost" size="sm" className="h-10">
                  Sign In
                </Button>
              </SignInButton>
              <SignUpButton mode="modal">
                <Button
                  size="sm"
                  className="h-10 px-5 drop-shadow-none hover:bg-ink/90 hover:drop-shadow-none"
                >
                  Sign Up
                </Button>
              </SignUpButton>
            </>
          )}
        </div>

        <div
          data-bar-item
          style={shift(-1)}
          className={cn("ml-auto flex items-center gap-1 lg:hidden", slide)}
        >
          {isSignedIn && <Credits onClick={close} />}
          <button
            ref={burgerRef}
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpenOn(open ? null : pathname)}
            className="relative size-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 hover:bg-ink/5 motion-reduce:transition-none"
          >
            <span className="sr-only">Toggle menu</span>
            <span
              aria-hidden="true"
              className={cn(
                "absolute left-[13px] top-[21px] h-[1.5px] w-[18px] rounded-[2px] bg-ink transition-transform duration-250 ease-out motion-reduce:transition-none",
                open ? "rotate-45" : "-translate-y-[3.5px]",
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "absolute left-[13px] top-[21px] h-[1.5px] w-[18px] rounded-[2px] bg-ink transition-transform duration-250 ease-out motion-reduce:transition-none",
                open ? "-rotate-45" : "translate-y-[3.5px]",
              )}
            />
          </button>
        </div>
      </div>

      {open && <MenuOpenEffects burgerRef={burgerRef} onDismiss={close} />}
      {open && (
        <div
          id="site-menu"
          className="fixed inset-0 -z-10 flex flex-col justify-between gap-8 overflow-y-auto overscroll-contain bg-paper px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[96px] sm:px-6 lg:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col">
            {NAV.map((n, i) => (
              <Link
                key={n.href}
                href={n.href}
                onClick={close}
                aria-current={
                  isCurrent({ pathname, href: n.href }) ? "page" : undefined
                }
                style={{ animationDelay: `${60 + i * 30}ms` }}
                className="block animate-lift-in border-b border-line py-2.5 font-serif text-[40px] leading-[1.1] tracking-[-0.02em] text-ink"
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div
            className="grid animate-lift-in gap-2.5"
            style={{ animationDelay: "210ms" }}
          >
            {isSignedIn ? (
              <div className="flex items-center justify-between">
                <Credits onClick={close} />
                <span className="inline-flex size-11 items-center justify-center">
                  <UserButton />
                </span>
              </div>
            ) : (
              <>
                <SignUpButton mode="modal">
                  <Button
                    size="lg"
                    className="w-full text-base"
                    onClick={close}
                  >
                    Sign Up
                  </Button>
                </SignUpButton>
                <SignInButton mode="modal">
                  <Button
                    variant="secondary"
                    size="lg"
                    className="w-full text-base"
                    onClick={close}
                  >
                    Sign In
                  </Button>
                </SignInButton>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
