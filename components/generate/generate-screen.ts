import type { TurnstileState } from "@/components/generate/turnstile-widget";
import type { ToolState } from "@/components/generate/photo-panel";
import { QUALITY_NAMES } from "@/components/generate/option-pickers";
import {
  DOWNLOAD_FAILED_MESSAGE,
  GUEST_CHECK_FAILED_MESSAGE,
  guestQualityMessage,
  guestResultMessage,
  messageFor,
  notEnoughCreditsMessage,
  PHOTO_MESSAGES,
  type ToolMessage,
} from "@/components/generate/tool-messages";
import { GUEST_DESIGN_QUALITY, QUALITY_OPTIONS } from "@/lib/constants";
import type { DesignChoices } from "@/lib/design-request";
import type { DesignAnswer } from "@/lib/generate-response";
import type { RoomPhoto } from "@/lib/room-photo";
import type { Quality, RoomType, Theme } from "@/types";

export type Balance = number | null;

export type PhotoProblem = keyof typeof PHOTO_MESSAGES;

type MissedAnswer = Exclude<DesignAnswer, { kind: "design" }>;

export type Notice =
  | { kind: "photo"; problem: PhotoProblem }
  | { kind: "download-failed" }
  | { kind: "answer"; answer: MissedAnswer; cost: number; answeredAt: number };

type Run =
  | { kind: "idle" }
  | { kind: "designing"; startedAt: number; cost: number }
  | {
      kind: "reading-balance";
      startedAt: number;
      cost: number;
      answer: MissedAnswer;
      answeredAt: number;
    };

export type ScreenState = {
  viewer: "guest" | "member";
  photo: RoomPhoto | null;
  roomType: RoomType;
  theme: Theme;
  quality: Quality;
  note: string;
  run: Run;
  resultUrl: string | null;
  notice: Notice | null;
  turnstile: TurnstileState;
  turnstileRound: number;
  guestSpent: boolean;
};

export type ScreenEvent =
  | { kind: "photo-chosen"; photo: RoomPhoto }
  | { kind: "photo-rejected"; problem: PhotoProblem }
  | { kind: "room-type-chosen"; roomType: RoomType }
  | { kind: "theme-chosen"; theme: Theme }
  | { kind: "quality-chosen"; quality: Quality }
  | { kind: "note-changed"; note: string }
  | { kind: "turnstile-changed"; turnstile: TurnstileState }
  | { kind: "generate-pressed"; at: number; balance: Balance }
  | { kind: "answered"; answer: DesignAnswer; at: number }
  | { kind: "balance-read"; balance: Balance }
  | { kind: "download-failed" };

export type Effect =
  | { kind: "request-design"; choices: DesignChoices }
  | { kind: "show-photo" }
  | { kind: "read-balance" };

export type Step = { state: ScreenState; effects: Effect[] };

const GUEST_SPENT_KINDS: ReadonlySet<DesignAnswer["kind"]> = new Set([
  "design",
  "guest-used",
  "guest-closed",
]);

export function initialScreen({
  viewer,
  roomType,
  theme,
}: {
  viewer: ScreenState["viewer"];
  roomType: RoomType | undefined;
  theme: Theme | undefined;
}): ScreenState {
  return {
    viewer,
    photo: null,
    roomType: roomType ?? "living-room",
    theme: theme ?? "modern",
    quality: "standard",
    note: "",
    run: { kind: "idle" },
    resultUrl: null,
    notice: null,
    turnstile: { kind: "waiting" },
    turnstileRound: 0,
    guestSpent: false,
  };
}

export function costOf(state: ScreenState): number {
  return QUALITY_OPTIONS[state.quality].credits;
}

export function isGenerating(state: ScreenState): boolean {
  return state.run.kind !== "idle";
}

export function generationStartedAt(state: ScreenState): number | null {
  return state.run.kind === "idle" ? null : state.run.startedAt;
}

export function toolStateOf(state: ScreenState): ToolState {
  if (!state.photo) return "empty";
  if (isGenerating(state)) return "generating";
  return state.resultUrl ? "result" : "ready";
}

export function canGenerate({
  state,
  balance,
}: {
  state: ScreenState;
  balance: Balance;
}): boolean {
  if (state.photo === null || isGenerating(state)) return false;
  if (state.viewer === "member") {
    return balance !== null && balance >= costOf(state);
  }
  return (
    state.quality === GUEST_DESIGN_QUALITY &&
    state.turnstile.kind === "ready" &&
    !state.guestSpent &&
    state.resultUrl === null
  );
}

function requestChoices({
  state,
  photo,
}: {
  state: ScreenState;
  photo: RoomPhoto;
}): DesignChoices {
  return {
    photo: photo.dataUrl,
    roomType: state.roomType,
    theme: state.theme,
    quality: state.quality,
    note: state.note,
    ...(state.viewer === "guest" && state.turnstile.kind === "ready"
      ? { turnstileToken: state.turnstile.token }
      : {}),
  };
}

const still = (state: ScreenState): Step => ({ state, effects: [] });

function answered({
  state,
  answer,
  at,
}: {
  state: ScreenState;
  answer: DesignAnswer;
  at: number;
}): Step {
  if (state.run.kind !== "designing") return still(state);
  const { cost } = state.run;
  const settled: ScreenState = {
    ...state,
    run: { kind: "idle" },
    ...(answer.kind === "design"
      ? { resultUrl: answer.outputUrls[0] ?? null }
      : { notice: { kind: "answer", answer, cost, answeredAt: at } }),
  };

  if (state.viewer === "guest") {
    return still(
      GUEST_SPENT_KINDS.has(answer.kind)
        ? { ...settled, guestSpent: true }
        : {
            ...settled,
            turnstile: { kind: "waiting" },
            turnstileRound: state.turnstileRound + 1,
          },
    );
  }
  if (answer.kind === "not-enough-credits") {
    return {
      state: {
        ...state,
        run: { ...state.run, kind: "reading-balance", answer, answeredAt: at },
      },
      effects: [{ kind: "read-balance" }],
    };
  }
  return { state: settled, effects: [{ kind: "read-balance" }] };
}

function balanceRead({
  state,
  balance,
}: {
  state: ScreenState;
  balance: Balance;
}): Step {
  if (state.run.kind !== "reading-balance") return still(state);
  const { answer, cost, answeredAt } = state.run;
  const balanceCoversCost = balance !== null && balance >= cost;
  return still({
    ...state,
    run: { kind: "idle" },
    ...(balanceCoversCost
      ? { notice: { kind: "answer", answer, cost, answeredAt } }
      : {}),
  });
}

export const transition: (state: ScreenState, event: ScreenEvent) => Step = (
  state,
  event,
) => {
  switch (event.kind) {
    case "photo-chosen":
      return still({
        ...state,
        photo: event.photo,
        resultUrl: null,
        notice: null,
      });
    case "photo-rejected":
      return still({
        ...state,
        notice: { kind: "photo", problem: event.problem },
      });
    case "room-type-chosen":
      return still({ ...state, roomType: event.roomType });
    case "theme-chosen":
      return still({ ...state, theme: event.theme });
    case "quality-chosen":
      return still({ ...state, quality: event.quality });
    case "note-changed":
      return still({ ...state, note: event.note });
    case "turnstile-changed":
      return still({ ...state, turnstile: event.turnstile });
    case "generate-pressed": {
      const { photo } = state;
      if (!photo || !canGenerate({ state, balance: event.balance })) {
        return still(state);
      }
      return {
        state: {
          ...state,
          notice: null,
          run: { kind: "designing", startedAt: event.at, cost: costOf(state) },
        },
        effects: [
          { kind: "show-photo" },
          { kind: "request-design", choices: requestChoices({ state, photo }) },
        ],
      };
    }
    case "answered":
      return answered({ state, answer: event.answer, at: event.at });
    case "balance-read":
      return balanceRead({ state, balance: event.balance });
    case "download-failed":
      return still({ ...state, notice: { kind: "download-failed" } });
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
};

function noticeMessage({
  notice,
  viewer,
  signInAgain,
  signUp,
}: {
  notice: Notice;
  viewer: ScreenState["viewer"];
  signInAgain: () => void;
  signUp: () => void;
}): ToolMessage | null {
  switch (notice.kind) {
    case "photo":
      return PHOTO_MESSAGES[notice.problem];
    case "download-failed":
      return DOWNLOAD_FAILED_MESSAGE;
    case "answer":
      return messageFor({
        answer: notice.answer,
        cost: notice.cost,
        now: notice.answeredAt,
        signInAgain,
        guest: viewer === "guest" ? { signUp } : undefined,
      });
    default: {
      const _exhaustive: never = notice;
      return _exhaustive;
    }
  }
}

export function screenMessages({
  state,
  balance,
  signInAgain,
  signUp,
  useQuick,
}: {
  state: ScreenState;
  balance: Balance;
  signInAgain: () => void;
  signUp: () => void;
  useQuick: () => void;
}): ToolMessage[] {
  const guest = state.viewer === "guest";
  const generating = isGenerating(state);
  const cost = costOf(state);
  const qualityName = QUALITY_NAMES[state.quality];
  const messages: (ToolMessage | null)[] = [
    state.notice &&
      noticeMessage({
        notice: state.notice,
        viewer: state.viewer,
        signInAgain,
        signUp,
      }),
    guest && state.turnstile.kind === "failed" && !state.guestSpent
      ? GUEST_CHECK_FAILED_MESSAGE
      : null,
    guest && state.quality !== GUEST_DESIGN_QUALITY && !generating
      ? guestQualityMessage({ qualityName, useQuick })
      : null,
    guest && state.resultUrl && !generating
      ? guestResultMessage({ signUp })
      : null,
    balance !== null && balance < cost && !generating
      ? notEnoughCreditsMessage({ qualityName, cost, balance })
      : null,
  ];
  return messages.filter((message) => message !== null);
}
