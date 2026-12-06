"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { useUserStore } from "@/stores/user-store";
import { AuthGuard, AuthLoadingFallback } from "@/components/auth-guard";
import { ControlPanel } from "@/components/generate/control-panel";
import { PhotoPanel } from "@/components/generate/photo-panel";
import { QUALITY_NAMES } from "@/components/generate/option-pickers";
import { TurnstileWidget } from "@/components/generate/turnstile-widget";
import { ToolMessageView } from "@/components/generate/tool-messages";
import {
  canGenerate,
  generationStartedAt,
  initialScreen,
  isGenerating,
  screenMessages,
  toolStateOf,
  transition,
  type Effect,
  type ScreenEvent,
  type ScreenState,
} from "@/components/generate/generate-screen";
import {
  GUEST_DESIGN_QUALITY,
  QUALITY_OPTIONS,
  ROOM_TYPES,
  THEMES,
} from "@/lib/constants";
import { requestDesign } from "@/lib/design-request";
import {
  isGuestDesignOffered,
  turnstileSiteKey,
} from "@/lib/guest-design-config";
import { useHydratedUser } from "@/hooks/use-hydrated-user";
import { generateHref, readDesignSelection } from "@/lib/design-selection";
import { MAX_PHOTO_FILE_SIZE, prepareRoomPhoto } from "@/lib/room-photo";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";

export function GenerateContent() {
  if (!isGuestDesignOffered()) {
    return (
      <AuthGuard>
        <GenerateTool guest={false} />
      </AuthGuard>
    );
  }
  return <GuestOrSignedInTool />;
}

function GuestOrSignedInTool() {
  const { isLoaded, isSignedIn } = useHydratedUser();
  if (!isLoaded) return <AuthLoadingFallback />;
  return <GenerateTool guest={!isSignedIn} />;
}

function useGenerateScreen({
  initial,
  run,
}: {
  initial: () => ScreenState;
  run: (effect: Effect, send: (event: ScreenEvent) => void) => void;
}) {
  const [state, setState] = useState(initial);
  const latest = useRef(state);
  const send = (event: ScreenEvent) => {
    const step = transition(latest.current, event);
    latest.current = step.state;
    setState(step.state);
    for (const effect of step.effects) run(effect, send);
  };
  return [state, send] as const;
}

type UserBalance = Pick<
  ReturnType<typeof useUserStore.getState>,
  "user" | "credits"
>;

function balanceOf({ user, credits }: UserBalance) {
  return user === null ? null : credits;
}

function GenerateTool({ guest }: { guest: boolean }) {
  const { signOut, openSignUp } = useClerk();
  const { user, credits, refreshUser } = useUserStore();
  const reducedMotion = usePrefersReducedMotion();
  const preselected = readDesignSelection(useSearchParams());
  const [fullscreen, setFullscreen] = useState(false);
  const photoRef = useRef<HTMLDivElement>(null);

  const showPhoto = () => {
    const el = photoRef.current;
    if (!el || el.getBoundingClientRect().top >= 0) return;
    el.scrollIntoView({
      block: "start",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  const [screen, send] = useGenerateScreen({
    initial: () =>
      initialScreen({
        roomType: preselected.roomType,
        theme: preselected.theme,
      }),
    run: (effect, send) => {
      switch (effect.kind) {
        case "show-photo":
          requestAnimationFrame(showPhoto);
          return;
        case "request-design":
          void requestDesign(effect.choices).then((answer) =>
            send({ kind: "answered", answer, at: Date.now() }),
          );
          return;
        case "read-balance":
          void refreshUser().then(() =>
            send({
              kind: "balance-read",
              balance: balanceOf(useUserStore.getState()),
            }),
          );
          return;
        default: {
          const _exhaustive: never = effect;
          return _exhaustive;
        }
      }
    },
  });

  const { photo, roomType, theme, quality, resultUrl } = screen;
  const balance = balanceOf({ user, credits });
  const state = toolStateOf(screen);
  const generating = isGenerating(screen);
  const viewer = guest ? "guest" : "member";
  const choices = { theme, roomType };

  const signInAgain = () => {
    void signOut({ redirectUrl: generateHref(choices) });
  };
  const signUp = () => {
    openSignUp({ fallbackRedirectUrl: generateHref(choices) });
  };

  const handleGenerate = () => {
    send({
      kind: "generate-pressed",
      at: Date.now(),
      viewer,
      balance: balanceOf(useUserStore.getState()),
    });
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_PHOTO_FILE_SIZE) {
      send({ kind: "photo-rejected", problem: "tooLarge" });
      return;
    }
    try {
      send({ kind: "photo-chosen", photo: await prepareRoomPhoto(file) });
    } catch {
      send({ kind: "photo-rejected", problem: "unreadable" });
    }
  };

  const handleDownload = async () => {
    if (!resultUrl) return;
    if (guest) {
      signUp();
      return;
    }
    try {
      const blob = await (await fetch(resultUrl)).blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `magic-room-${theme}-${roomType}-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      send({ kind: "download-failed" });
    }
  };

  return (
    <div
      data-tool-state={state}
      className={cn(
        "mx-auto flex min-h-[calc(100svh-66px)] w-full max-w-[1440px] flex-col gap-4 px-5 pt-3 sm:min-h-[calc(100svh-76px)] sm:px-6 sm:pt-4",
        "lg:grid lg:h-[calc(100svh-76px)] lg:min-h-[600px] lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-5 lg:gap-y-5 lg:px-12 lg:pb-6 xl:grid-cols-[minmax(0,1fr)_392px]",
      )}
    >
      <div className="lg:col-start-2 lg:row-start-1 lg:pt-2">
        <h1 className="font-serif text-[clamp(30px,4vw,40px)] font-normal leading-[1] tracking-[-0.025em] text-ink text-balance">
          Redesign your <em className="italic">room</em> in seconds
        </h1>
        <p className="mt-2 hidden text-[15px] leading-snug tracking-[-0.01em] text-ink-2 sm:block">
          Upload a photo, pick a room type and a style, and get a new design in
          about a minute.{guest && " Try one free, no account needed."}
        </p>
      </div>

      <div
        ref={photoRef}
        className="flex flex-1 scroll-mt-24 flex-col lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0"
      >
        <PhotoPanel
          state={state}
          photo={photo}
          resultUrl={resultUrl}
          styleName={THEMES[theme]}
          wait={{
            seconds: QUALITY_OPTIONS[quality].waitSeconds,
            text: QUALITY_OPTIONS[quality].waitText,
          }}
          generationStartedAt={generationStartedAt(screen)}
          fullscreen={fullscreen}
          onFullscreenChange={setFullscreen}
          onFile={(file) => void handleFile(file)}
          onReject={(reason) =>
            send({
              kind: "photo-rejected",
              problem: reason === "too-many" ? "tooMany" : "wrongType",
            })
          }
          onDownload={() => void handleDownload()}
          className="flex-1"
        />
      </div>

      <ControlPanel
        roomType={roomType}
        onRoomTypeChange={(value) =>
          send({ kind: "room-type-chosen", roomType: value })
        }
        theme={theme}
        onThemeChange={(value) => send({ kind: "theme-chosen", theme: value })}
        quality={quality}
        onQualityChange={(value) =>
          send({ kind: "quality-chosen", quality: value })
        }
        note={screen.note}
        onNoteChange={(value) => send({ kind: "note-changed", note: value })}
        summary={`${ROOM_TYPES[roomType]} · ${THEMES[theme]} · ${QUALITY_NAMES[quality]}`}
        generating={generating}
        hasResult={resultUrl !== null}
        canGenerate={canGenerate({ state: screen, viewer, balance })}
        onGenerate={handleGenerate}
        className="lg:col-start-2 lg:row-start-2"
        priceLabel={
          guest && quality === GUEST_DESIGN_QUALITY ? "Free" : undefined
        }
        verification={
          guest && !screen.guestSpent ? (
            <TurnstileWidget
              key={screen.turnstileRound}
              siteKey={turnstileSiteKey()}
              onChange={(turnstile) =>
                send({ kind: "turnstile-changed", turnstile })
              }
            />
          ) : undefined
        }
        messages={screenMessages({
          state: screen,
          viewer,
          balance,
          signInAgain,
          signUp,
          useQuick: () =>
            send({ kind: "quality-chosen", quality: GUEST_DESIGN_QUALITY }),
        }).map(({ slot, message }) => (
          <ToolMessageView key={slot} message={message} />
        ))}
      />
    </div>
  );
}
