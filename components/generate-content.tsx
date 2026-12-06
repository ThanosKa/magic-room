"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import { useUserStore } from "@/stores/user-store";
import { useGenerationStore } from "@/stores/generation-store";
import { AuthGuard, AuthLoadingFallback } from "@/components/auth-guard";
import { ControlPanel } from "@/components/generate/control-panel";
import { PhotoPanel, type ToolState } from "@/components/generate/photo-panel";
import { QUALITY_NAMES } from "@/components/generate/option-pickers";
import {
  TurnstileWidget,
  type TurnstileState,
} from "@/components/generate/turnstile-widget";
import {
  GUEST_DESIGN_QUALITY,
  QUALITY_OPTIONS,
  ROOM_TYPES,
  THEMES,
} from "@/lib/constants";
import { requestDesign } from "@/lib/design-request";
import type { DesignAnswer } from "@/lib/generate-response";
import {
  isGuestDesignOffered,
  turnstileSiteKey,
} from "@/lib/guest-design-config";
import { useHydratedUser } from "@/hooks/use-hydrated-user";
import { generateHref, readDesignSelection } from "@/lib/design-selection";
import {
  MAX_PHOTO_FILE_SIZE,
  prepareRoomPhoto,
  type RoomPhoto,
} from "@/lib/room-photo";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";
import {
  DOWNLOAD_FAILED_MESSAGE,
  GUEST_CHECK_FAILED_MESSAGE,
  guestQualityMessage,
  guestResultMessage,
  messageFor,
  NETWORK_MESSAGE,
  notEnoughCreditsMessage,
  PHOTO_MESSAGES,
  ToolMessageView,
  type ToolMessage,
} from "@/components/generate/tool-messages";
import type { IGenerationResult, Quality, RoomType, Theme } from "@/types";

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

type DesignOutcome = {
  kind: DesignAnswer["kind"];
  generation: IGenerationResult | null;
  message: ToolMessage | null;
  balanceRead: boolean;
};

const GUEST_SPENT_KINDS: ReadonlySet<DesignAnswer["kind"]> = new Set([
  "design",
  "guest-used",
  "guest-closed",
]);

async function runDesignRequest({
  choices,
  cost,
  signedIn,
  refreshUser,
  signInAgain,
  guest,
}: {
  choices: Parameters<typeof requestDesign>[0];
  cost: number;
  signedIn: boolean;
  refreshUser: () => Promise<void>;
  signInAgain: () => void;
  guest?: { signUp: () => void };
}): Promise<DesignOutcome> {
  try {
    const answer = await requestDesign(choices);

    if (answer.kind === "design") {
      return {
        kind: answer.kind,
        generation: {
          id: answer.id,
          status: "succeeded",
          outputUrls: answer.outputUrls,
        },
        message: null,
        balanceRead: false,
      };
    }
    if (answer.kind === "not-enough-credits" && signedIn) {
      await refreshUser();
      const balanceCoversCost = useUserStore.getState().credits >= cost;
      return {
        kind: answer.kind,
        generation: null,
        message: balanceCoversCost
          ? messageFor({ answer, cost, signInAgain })
          : null,
        balanceRead: true,
      };
    }
    return {
      kind: answer.kind,
      generation: null,
      message: messageFor({ answer, cost, signInAgain, guest }),
      balanceRead: false,
    };
  } catch {
    return {
      kind: "offline",
      generation: null,
      message: NETWORK_MESSAGE,
      balanceRead: false,
    };
  }
}

function GenerateTool({ guest }: { guest: boolean }) {
  const { user: clerkUser } = useUser();
  const { signOut, openSignUp } = useClerk();
  const { user, credits, refreshUser } = useUserStore();
  const { activeGeneration, setActiveGeneration } = useGenerationStore();
  const reducedMotion = usePrefersReducedMotion();

  const preselected = readDesignSelection(useSearchParams());

  const [photo, setPhoto] = useState<RoomPhoto | null>(null);
  const [roomType, setRoomType] = useState<RoomType>(
    preselected.roomType ?? "living-room",
  );
  const [theme, setTheme] = useState<Theme>(preselected.theme ?? "modern");
  const [quality, setQuality] = useState<Quality>("standard");
  const [note, setNote] = useState("");
  const [generationStartedAt, setGenerationStartedAt] = useState<number | null>(
    null,
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [message, setMessage] = useState<ToolMessage | null>(null);
  const [turnstile, setTurnstile] = useState<TurnstileState>({
    kind: "waiting",
  });
  const [turnstileRound, setTurnstileRound] = useState(0);
  const [guestSpent, setGuestSpent] = useState(false);
  const photoRef = useRef<HTMLDivElement>(null);

  const resultUrl =
    activeGeneration?.status === "succeeded"
      ? (activeGeneration.outputUrls?.[0] ?? null)
      : null;
  const isGenerating = generationStartedAt !== null;
  const state: ToolState = !photo
    ? "empty"
    : isGenerating
      ? "generating"
      : resultUrl
        ? "result"
        : "ready";

  const cost = QUALITY_OPTIONS[quality].credits;
  const shortOfCredits = user !== null && credits < cost;
  const guestQuality = quality === GUEST_DESIGN_QUALITY;
  const guestCanGenerate =
    guestQuality &&
    turnstile.kind === "ready" &&
    !guestSpent &&
    resultUrl === null;
  const canGenerate =
    photo !== null &&
    !isGenerating &&
    (guest ? guestCanGenerate : credits >= cost);

  const choicesRef = useRef({ theme, roomType });
  const chooseRoomType = (value: RoomType) => {
    choicesRef.current.roomType = value;
    setRoomType(value);
  };
  const chooseTheme = (value: Theme) => {
    choicesRef.current.theme = value;
    setTheme(value);
  };
  const signInAgain = () => {
    void signOut({ redirectUrl: generateHref(choicesRef.current) });
  };
  const signUp = () => {
    openSignUp({ fallbackRedirectUrl: generateHref({ theme, roomType }) });
  };

  const showPhoto = () => {
    const el = photoRef.current;
    if (!el || el.getBoundingClientRect().top >= 0) return;
    el.scrollIntoView({
      block: "start",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_PHOTO_FILE_SIZE) {
      setMessage(PHOTO_MESSAGES.tooLarge);
      return;
    }
    try {
      const prepared = await prepareRoomPhoto(file);
      setActiveGeneration(null);
      setPhoto(prepared);
      setMessage(null);
    } catch {
      setMessage(PHOTO_MESSAGES.unreadable);
    }
  };

  const handleGenerate = async () => {
    if (!photo || !canGenerate) return;

    setMessage(null);
    setGenerationStartedAt(Date.now());
    requestAnimationFrame(showPhoto);

    const outcome = await runDesignRequest({
      choices: {
        photo: photo.dataUrl,
        roomType,
        theme,
        quality,
        note,
        ...(guest && turnstile.kind === "ready"
          ? { turnstileToken: turnstile.token }
          : {}),
      },
      cost,
      signedIn: !guest && Boolean(clerkUser?.id),
      refreshUser,
      signInAgain,
      guest: guest ? { signUp } : undefined,
    });
    if (outcome.generation) setActiveGeneration(outcome.generation);
    if (outcome.message) setMessage(outcome.message);
    setGenerationStartedAt(null);
    if (guest) {
      if (GUEST_SPENT_KINDS.has(outcome.kind)) {
        setGuestSpent(true);
      } else {
        setTurnstile({ kind: "waiting" });
        setTurnstileRound((round) => round + 1);
      }
      return;
    }
    if (!outcome.balanceRead && clerkUser?.id) void refreshUser();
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
      setMessage(DOWNLOAD_FAILED_MESSAGE);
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
          generationStartedAt={generationStartedAt}
          fullscreen={fullscreen}
          onFullscreenChange={setFullscreen}
          onFile={(file) => void handleFile(file)}
          onReject={(reason) =>
            setMessage(
              reason === "too-many"
                ? PHOTO_MESSAGES.tooMany
                : PHOTO_MESSAGES.wrongType,
            )
          }
          onDownload={() => void handleDownload()}
          className="flex-1"
        />
      </div>

      <ControlPanel
        roomType={roomType}
        onRoomTypeChange={chooseRoomType}
        theme={theme}
        onThemeChange={chooseTheme}
        quality={quality}
        onQualityChange={setQuality}
        note={note}
        onNoteChange={setNote}
        summary={`${ROOM_TYPES[roomType]} · ${THEMES[theme]} · ${QUALITY_NAMES[quality]}`}
        generating={isGenerating}
        hasResult={resultUrl !== null}
        canGenerate={canGenerate}
        onGenerate={() => void handleGenerate()}
        className="lg:col-start-2 lg:row-start-2"
        priceLabel={guest && guestQuality ? "Free" : undefined}
        verification={
          guest && !guestSpent ? (
            <TurnstileWidget
              key={turnstileRound}
              siteKey={turnstileSiteKey()}
              onChange={setTurnstile}
            />
          ) : undefined
        }
        messages={
          <>
            {message && <ToolMessageView message={message} />}
            {guest && turnstile.kind === "failed" && !guestSpent && (
              <ToolMessageView message={GUEST_CHECK_FAILED_MESSAGE} />
            )}
            {guest && !guestQuality && !isGenerating && (
              <ToolMessageView
                message={guestQualityMessage({
                  qualityName: QUALITY_NAMES[quality],
                  useQuick: () => setQuality(GUEST_DESIGN_QUALITY),
                })}
              />
            )}
            {guest && resultUrl && !isGenerating && (
              <ToolMessageView message={guestResultMessage({ signUp })} />
            )}
            {shortOfCredits && !isGenerating && (
              <ToolMessageView
                message={notEnoughCreditsMessage({
                  qualityName: QUALITY_NAMES[quality],
                  cost,
                  balance: credits,
                })}
              />
            )}
          </>
        }
      />
    </div>
  );
}
