import Link from "next/link";
import { AlertCircle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DesignAnswer } from "@/lib/generate-response";
import { FREE_SIGNUP_CREDITS } from "@/lib/constants";
import { cn, formatCredits } from "@/lib/utils";

export type ToolMessage = {
  tone: "error" | "info";
  title: string;
  text: string;
  action?:
    | { label: string; href: string }
    | { label: string; onClick: () => void };
};

export const PHOTO_MESSAGES = {
  tooLarge: {
    tone: "error",
    title: "Photo too large",
    text: "That photo is over 20 MB, so we kept your current one. Choose a smaller photo.",
  },
  wrongType: {
    tone: "error",
    title: "File not supported",
    text: "We can only use JPG, PNG or WebP photos. Choose one of those.",
  },
  tooMany: {
    tone: "error",
    title: "One photo at a time",
    text: "Drop a single photo of the room you want to redesign.",
  },
  unreadable: {
    tone: "error",
    title: "Photo couldn't be read",
    text: "We couldn't open or resize that photo. Try another photo.",
  },
} satisfies Record<string, ToolMessage>;

export function notEnoughCreditsMessage({
  qualityName,
  cost,
  balance,
}: {
  qualityName: string;
  cost: number;
  balance: number;
}): ToolMessage {
  return {
    tone: "info",
    title: "Not enough credits",
    text: `${qualityName} uses ${formatCredits(cost)} and you have ${formatCredits(balance)}.`,
    action: { label: "Buy credits", href: "/pricing" },
  };
}

export const DOWNLOAD_FAILED_MESSAGE: ToolMessage = {
  tone: "error",
  title: "Download failed",
  text: "The download didn't work. Try again, or open Full screen and save the image from there.",
};

export const NETWORK_MESSAGE: ToolMessage = {
  tone: "error",
  title: "No connection",
  text: "We couldn't reach Magic Room. Check your connection and try again.",
};

const SIGN_UP_OFFER = `Sign up free and get ${formatCredits(FREE_SIGNUP_CREDITS)} to keep designing.`;

export function guestResultMessage({
  signUp,
}: {
  signUp: () => void;
}): ToolMessage {
  return {
    tone: "info",
    title: "Keep this design",
    text: `Sign up free to download it and make more designs. New accounts get ${formatCredits(FREE_SIGNUP_CREDITS)}.`,
    action: { label: "Sign up", onClick: signUp },
  };
}

export function guestQualityMessage({
  qualityName,
  useQuick,
}: {
  qualityName: string;
  useQuick: () => void;
}): ToolMessage {
  return {
    tone: "info",
    title: `${qualityName} needs an account`,
    text: "Your free design without an account is a Quick one.",
    action: { label: "Use Quick", onClick: useQuick },
  };
}

export const GUEST_CHECK_FAILED_MESSAGE: ToolMessage = {
  tone: "error",
  title: "Check didn't load",
  text: "We couldn't load the check that keeps free designs fair. Reload the page, or sign up to design with your free credit.",
};

export function messageFor({
  answer,
  cost,
  now,
  signInAgain,
  guest,
}: {
  answer: DesignAnswer;
  cost: number;
  now: number;
  signInAgain: () => void;
  guest?: { signUp: () => void };
}): ToolMessage | null {
  const signUpAction = guest
    ? { label: "Sign up", onClick: guest.signUp }
    : undefined;

  switch (answer.kind) {
    case "design":
      return null;

    case "signed-out":
      return {
        tone: "error",
        title: "Signed out",
        text: "Your session has ended, so no design was made. Sign in again and you'll come back here.",
        action: { label: "Sign in again", onClick: signInAgain },
      };

    case "account-missing":
      return {
        tone: "error",
        title: "Account not found",
        text: "We couldn't find your account, so no design was made. Sign in again to reload it.",
        action: { label: "Sign in again", onClick: signInAgain },
      };

    case "invalid-input":
      return {
        tone: "error",
        title: "Choices not accepted",
        text: guest
          ? "We couldn't use these choices, so no design was made and your free design was not used. Reload the page and try again."
          : "We couldn't use these choices, so no design was made and you were not charged. Reload the page and try again.",
      };

    case "timed-out":
      return {
        tone: "error",
        title: "Timed out",
        text: "The design took too long to come back. Check your connection and try again; your balance below is up to date.",
      };

    case "not-enough-credits":
      return {
        tone: "info",
        title: "Not enough credits",
        text: `This design uses ${formatCredits(cost)}, more than your balance.`,
        action: { label: "Buy credits", href: "/pricing" },
      };

    case "too-many": {
      const minutes =
        answer.resetAt !== undefined
          ? Math.ceil((answer.resetAt - now) / 60_000)
          : 0;
      return {
        tone: "error",
        title: "Too many designs",
        text:
          minutes > 1
            ? `You've made a lot of designs in a short time. Try again in about ${minutes} minutes.`
            : "You've made a lot of designs in a short time. Wait a minute and try again.",
      };
    }

    case "not-verified":
      return {
        tone: "error",
        title: "Check didn't pass",
        text: "We couldn't confirm this browser, so no design was made. Try again.",
      };

    case "guest-used":
      return {
        tone: "info",
        title: "Free design used",
        text: `You've had today's free design without an account. ${SIGN_UP_OFFER}`,
        action: signUpAction,
      };

    case "guest-closed":
      return {
        tone: "info",
        title: "Free designs paused",
        text: `We've reached today's limit for designs without an account. ${SIGN_UP_OFFER}`,
        action: signUpAction,
      };

    case "failed-refunded":
      if (guest) {
        return {
          tone: "error",
          title: "Generation failed",
          text: "The design could not be made, and your free design was not used. Try again.",
        };
      }
      return {
        tone: "error",
        title: "Generation failed",
        text: `The design could not be made. Your ${formatCredits(cost)} were refunded, so you can try again.`,
      };

    case "failed":
      return {
        tone: "error",
        title: "Generation failed",
        text: "Something went wrong on our side and no design was made. Please try again in a moment.",
      };

    case "offline":
      return NETWORK_MESSAGE;
  }
}

export function ToolMessageView({ message }: { message: ToolMessage }) {
  const { action } = message;
  const Icon = message.tone === "error" ? AlertCircle : Info;
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border px-4 py-3 text-[14px] leading-snug text-ink",
        message.tone === "error"
          ? "border-destructive/30 bg-destructive/5"
          : "border-line bg-paper-2",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-px size-[18px] shrink-0",
          message.tone === "error" ? "text-destructive" : "text-ink-2",
        )}
        strokeWidth={2}
      />
      <div className="min-w-0 flex-1">
        <p>
          <strong className="font-medium">{message.title}.</strong>{" "}
          {message.text}
        </p>
        {action && (
          <div className="mt-2.5">
            {"href" in action ? (
              <Button asChild size="sm">
                <Link href={action.href}>{action.label}</Link>
              </Button>
            ) : (
              <Button size="sm" onClick={action.onClick}>
                {action.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
