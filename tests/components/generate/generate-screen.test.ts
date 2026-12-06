import { describe, expect, it, vi } from "vitest";
import {
  canGenerate,
  generationStartedAt,
  initialScreen,
  screenMessages,
  toolStateOf,
  transition,
  type Balance,
  type Effect,
  type ScreenEvent,
  type ScreenState,
  type Viewer,
} from "@/components/generate/generate-screen";
import type { DesignAnswer } from "@/lib/generate-response";
import type { Quality } from "@/types";

const PHOTO = {
  dataUrl: "data:image/jpeg;base64,UEhPVE8=",
  width: 1200,
  height: 900,
};
const RESULT = "data:image/png;base64,UkVTVUxU";
const AT = Date.UTC(2026, 11, 6, 12);

function play(state: ScreenState, ...events: ScreenEvent[]) {
  const effects: Effect[] = [];
  for (const event of events) {
    const step = transition(state, event);
    state = step.state;
    effects.push(...step.effects);
  }
  return { state, effects };
}

function member(balance: Balance = 5) {
  const start = initialScreen({
    roomType: undefined,
    theme: undefined,
  });
  return {
    balance,
    state: play(start, { kind: "photo-chosen", photo: PHOTO }).state,
  };
}

function guestReady() {
  const start = initialScreen({
    roomType: undefined,
    theme: undefined,
  });
  return play(
    start,
    { kind: "photo-chosen", photo: PHOTO },
    {
      kind: "turnstile-changed",
      turnstile: { kind: "ready", token: "token-1" },
    },
  ).state;
}

const press = (balance: Balance, viewer: Viewer = "member"): ScreenEvent => ({
  kind: "generate-pressed",
  at: AT,
  viewer,
  balance,
});
const answer = (a: DesignAnswer, at = AT + 30_000): ScreenEvent => ({
  kind: "answered",
  answer: a,
  at,
});

function shown({
  state,
  viewer = "member",
  balance = null,
  signInAgain = vi.fn(),
  signUp = vi.fn(),
  useQuick = vi.fn(),
}: {
  state: ScreenState;
  viewer?: Viewer;
  balance?: Balance;
  signInAgain?: () => void;
  signUp?: () => void;
  useQuick?: () => void;
}) {
  return screenMessages({
    state,
    viewer,
    balance,
    signInAgain,
    signUp,
    useQuick,
  }).map(({ message }) => message);
}

const texts = (messages: { title: string; text: string }[]) =>
  messages.map((m) => `${m.title}. ${m.text}`).join("\n");

describe("starting the generate screen", () => {
  it("starts empty on a living room in the modern style, at Quick", () => {
    const state = initialScreen({
      roomType: undefined,
      theme: undefined,
    });
    expect(toolStateOf(state)).toBe("empty");
    expect(state).toMatchObject({
      roomType: "living-room",
      theme: "modern",
      quality: "standard",
    });
  });

  it("opens with the style and room type from a design page link", () => {
    const state = initialScreen({
      roomType: "bedroom",
      theme: "japandi",
    });
    expect(state).toMatchObject({ roomType: "bedroom", theme: "japandi" });
  });
});

describe("generating as a member", () => {
  it("sends the photo with the chosen room, style, quality and note, and shows the photo", () => {
    const { state, balance } = member();
    const { state: next, effects } = play(
      state,
      { kind: "room-type-chosen", roomType: "bedroom" },
      { kind: "theme-chosen", theme: "japandi" },
      { kind: "quality-chosen", quality: "premium" },
      { kind: "note-changed", note: "  green sofa  " },
      press(balance),
    );
    expect(effects).toEqual([
      { kind: "show-photo" },
      {
        kind: "request-design",
        choices: {
          photo: PHOTO.dataUrl,
          roomType: "bedroom",
          theme: "japandi",
          quality: "premium",
          note: "  green sofa  ",
        },
      },
    ]);
    expect(toolStateOf(next)).toBe("generating");
    expect(generationStartedAt(next)).toBe(AT);
  });

  it("does nothing on Generate with no photo, while generating, or when the Balance is short or unknown", () => {
    const empty = initialScreen({
      roomType: undefined,
      theme: undefined,
    });
    expect(transition(empty, press(5))).toEqual({ state: empty, effects: [] });

    const { state } = member();
    const pro = play(state, {
      kind: "quality-chosen",
      quality: "premium",
    }).state;
    expect(transition(pro, press(1))).toEqual({ state: pro, effects: [] });
    expect(transition(state, press(null))).toEqual({ state, effects: [] });

    const generating = play(state, press(5)).state;
    expect(transition(generating, press(5))).toEqual({
      state: generating,
      effects: [],
    });
  });

  it("shows the result, re-reads the Balance and lets the member regenerate", () => {
    const { state, balance } = member();
    const { state: next, effects } = play(
      state,
      press(balance),
      answer({ kind: "design", id: "d1", outputUrls: [RESULT] }),
    );
    expect(toolStateOf(next)).toBe("result");
    expect(next.resultUrl).toBe(RESULT);
    expect(effects.at(-1)).toEqual({ kind: "read-balance" });
    expect(shown({ state: next, balance: 4 })).toEqual([]);

    const restyled = play(next, {
      kind: "theme-chosen",
      theme: "coastal",
    }).state;
    expect(canGenerate({ state: restyled, viewer: "member", balance: 4 })).toBe(
      true,
    );
    const again = play(restyled, press(4));
    expect(again.effects[1]).toMatchObject({
      kind: "request-design",
      choices: { theme: "coastal" },
    });
    expect(toolStateOf(again.state)).toBe("generating");
  });

  it("keeps the last result when a regenerate fails", () => {
    const { state, balance } = member();
    const { state: next } = play(
      state,
      press(balance),
      answer({ kind: "design", id: "d1", outputUrls: [RESULT] }),
      press(4),
      answer({ kind: "failed" }),
    );
    expect(toolStateOf(next)).toBe("result");
    expect(texts(shown({ state: next, balance: 4 }))).toMatch(
      /something went wrong on our side/i,
    );
  });

  it("re-reads the Balance after every answer", () => {
    for (const a of [
      { kind: "failed" },
      { kind: "offline" },
      { kind: "signed-out" },
    ] as const) {
      const { state, balance } = member();
      expect(play(state, press(balance), answer(a)).effects.at(-1)).toEqual({
        kind: "read-balance",
      });
    }
  });

  it("ignores a Balance read that arrives when no 402 waits for it", () => {
    const { state, balance } = member();
    const settled = play(
      state,
      press(balance),
      answer({ kind: "failed" }),
    ).state;
    expect(transition(settled, { kind: "balance-read", balance: 0 })).toEqual({
      state: settled,
      effects: [],
    });
  });

  it("starts the wait on a new photo and clears the old result and message", () => {
    const { state, balance } = member();
    const withResult = play(
      state,
      press(balance),
      answer({ kind: "design", id: "d1", outputUrls: [RESULT] }),
      {
        kind: "download-failed",
      },
    ).state;
    const next = play(withResult, {
      kind: "photo-chosen",
      photo: { ...PHOTO, dataUrl: "data:,new" },
    }).state;
    expect(toolStateOf(next)).toBe("ready");
    expect(shown({ state: next, balance: 5 })).toEqual([]);
  });
});

describe("what the member is told after an answer", () => {
  function after(
    a: DesignAnswer,
    {
      quality = "standard",
      balance = 5,
    }: { quality?: Quality; balance?: number } = {},
  ) {
    const { state } = member(balance);
    const chosen = play(state, { kind: "quality-chosen", quality }).state;
    return play(chosen, press(balance), answer(a)).state;
  }

  it("says the design failed and the credits were refunded", () => {
    const text = texts(
      shown({
        state: after({ kind: "failed-refunded" }, { quality: "premium" }),
        balance: 5,
      }),
    );
    expect(text).toMatch(/could not be made/i);
    expect(text).toMatch(/2 credits were refunded/i);
  });

  it("asks to check the connection when the request never arrives, and keeps the photo", () => {
    const state = after({ kind: "offline" });
    expect(texts(shown({ state, balance: 5 }))).toMatch(
      /check your connection and try again/i,
    );
    expect(toolStateOf(state)).toBe("ready");
    expect(canGenerate({ state, viewer: "member", balance: 5 })).toBe(true);
  });

  it("tells the minutes until the limit resets, counted from the answer", () => {
    const state = after({
      kind: "too-many",
      resetAt: AT + 30_000 + 20 * 60_000,
    });
    expect(texts(shown({ state, balance: 5 }))).toMatch(
      /try again in about 20 minutes/i,
    );
  });

  it("says the request timed out", () => {
    expect(
      texts(shown({ state: after({ kind: "timed-out" }), balance: 5 })),
    ).toMatch(/took too long/i);
  });

  it("asks to reload the page when the choices are not accepted, and says nothing was charged", () => {
    const text = texts(
      shown({ state: after({ kind: "invalid-input" }), balance: 5 }),
    );
    expect(text).toMatch(/reload the page/i);
    expect(text).toMatch(/not charged/i);
  });

  it("offers Sign in again with the choices on screen when signed out or the account is missing", () => {
    for (const kind of ["signed-out", "account-missing"] as const) {
      const signInAgain = vi.fn();
      const [message] = shown({
        state: after({ kind }),
        balance: 5,
        signInAgain,
      });
      expect(message?.action).toEqual({
        label: "Sign in again",
        onClick: signInAgain,
      });
    }
  });
});

describe("a 402 from the generate route", () => {
  function after402(balanceRead: Balance) {
    const { state, balance } = member();
    const waiting = play(
      state,
      press(balance),
      answer({ kind: "not-enough-credits" }),
    );
    return {
      waiting,
      read: play(waiting.state, { kind: "balance-read", balance: balanceRead })
        .state,
    };
  }

  it("keeps the screen waiting while the Balance is re-read", () => {
    const { waiting } = after402(0);
    expect(waiting.effects.at(-1)).toEqual({ kind: "read-balance" });
    expect(toolStateOf(waiting.state)).toBe("generating");
    expect(shown({ state: waiting.state, balance: 5 })).toEqual([]);
  });

  it("shows only the real Balance with a way to buy credits when it is too low", () => {
    const { read } = after402(0);
    const messages = shown({ state: read, balance: 0 });
    expect(texts(messages)).toBe(
      "Not enough credits. Quick uses 1 credit and you have 0 credits.",
    );
    expect(messages[0]?.action).toEqual({
      label: "Buy credits",
      href: "/pricing",
    });
    expect(toolStateOf(read)).toBe("ready");
  });

  it("still offers to buy credits when the re-read Balance covers the cost", () => {
    const { read } = after402(3);
    const messages = shown({ state: read, balance: 3 });
    expect(texts(messages)).toBe(
      "Not enough credits. This design uses 1 credit, more than your balance.",
    );
    expect(messages[0]?.action).toEqual({
      label: "Buy credits",
      href: "/pricing",
    });
  });
});

describe("the Balance on screen", () => {
  it("says up front when the Balance is too low for the chosen quality, and stops saying it on Quick", () => {
    const { state } = member(1);
    const pro = play(state, {
      kind: "quality-chosen",
      quality: "premium",
    }).state;
    expect(texts(shown({ state: pro, balance: 1 }))).toBe(
      "Not enough credits. Pro uses 2 credits and you have 1 credit.",
    );
    expect(canGenerate({ state: pro, viewer: "member", balance: 1 })).toBe(
      false,
    );
    expect(shown({ state, balance: 1 })).toEqual([]);
  });

  it("says nothing about the Balance before it is known or while generating", () => {
    const { state } = member();
    expect(shown({ state, balance: null })).toEqual([]);
    const generating = play(state, press(5)).state;
    expect(shown({ state: generating, balance: 0 })).toEqual([]);
  });
});

describe("photo and download problems", () => {
  it("says why a photo was not used and keeps the current one", () => {
    const { state } = member();
    for (const [problem, pattern] of [
      ["tooLarge", /over 20 MB/],
      ["wrongType", /JPG, PNG or WebP/],
      ["tooMany", /single photo/],
      ["unreadable", /try another photo/i],
    ] as const) {
      const next = play(state, { kind: "photo-rejected", problem }).state;
      expect(next.photo).toBe(PHOTO);
      expect(texts(shown({ state: next, balance: 5 }))).toMatch(pattern);
    }
  });

  it("says when the download did not work", () => {
    const { state } = member();
    const next = play(state, { kind: "download-failed" }).state;
    expect(texts(shown({ state: next, balance: 5 }))).toMatch(
      /download didn't work/i,
    );
  });

  it("clears an old message when Generate is pressed", () => {
    const { state } = member();
    const next = play(state, { kind: "download-failed" }, press(5)).state;
    expect(shown({ state: next, balance: 5 })).toEqual([]);
  });
});

describe("a Guest design", () => {
  it("waits for the Turnstile check, then sends its token", () => {
    const start = initialScreen({
      roomType: undefined,
      theme: undefined,
    });
    const waiting = play(start, { kind: "photo-chosen", photo: PHOTO }).state;
    expect(
      canGenerate({ state: waiting, viewer: "guest", balance: null }),
    ).toBe(false);

    const { effects } = play(guestReady(), press(null, "guest"));
    expect(effects[1]).toMatchObject({
      kind: "request-design",
      choices: { turnstileToken: "token-1", quality: "standard" },
    });
  });

  it("offers only Quick, with a way back to it", () => {
    const pro = play(guestReady(), {
      kind: "quality-chosen",
      quality: "premium",
    }).state;
    expect(canGenerate({ state: pro, viewer: "guest", balance: null })).toBe(
      false,
    );
    const useQuick = vi.fn();
    const [message] = shown({ state: pro, viewer: "guest", useQuick });
    expect(message?.title).toBe("Pro needs an account");
    expect(message?.action).toEqual({ label: "Use Quick", onClick: useQuick });
  });

  it("spends the Guest design on a design, then asks to sign up to keep it", () => {
    const signUp = vi.fn();
    const { state, effects } = play(
      guestReady(),
      press(null, "guest"),
      answer({ kind: "design", id: "d1", outputUrls: [RESULT] }),
    );
    expect(effects).not.toContainEqual({ kind: "read-balance" });
    expect(canGenerate({ state, viewer: "guest", balance: null })).toBe(false);
    const [message] = shown({ state, viewer: "guest", signUp });
    expect(message?.title).toBe("Keep this design");
    expect(message?.action).toEqual({ label: "Sign up", onClick: signUp });
  });

  it("spends it when today's Guest design is used or paused, offering to sign up", () => {
    for (const kind of ["guest-used", "guest-closed"] as const) {
      const signUp = vi.fn();
      const { state } = play(
        guestReady(),
        press(null, "guest"),
        answer({ kind }),
      );
      expect(canGenerate({ state, viewer: "guest", balance: null })).toBe(
        false,
      );
      expect(shown({ state, viewer: "guest", signUp })[0]?.action).toEqual({
        label: "Sign up",
        onClick: signUp,
      });
    }
  });

  it("gets a fresh Turnstile check after any other answer, and says the free design was not used", () => {
    const ready = guestReady();
    const { state } = play(
      ready,
      press(null, "guest"),
      answer({ kind: "failed-refunded" }),
    );
    expect(state.turnstileRound).toBe(ready.turnstileRound + 1);
    expect(texts(shown({ state, viewer: "guest" }))).toMatch(
      /free design was not used/i,
    );
    expect(canGenerate({ state, viewer: "guest", balance: null })).toBe(false);

    const checked = play(state, {
      kind: "turnstile-changed",
      turnstile: { kind: "ready", token: "token-2" },
    }).state;
    expect(
      canGenerate({ state: checked, viewer: "guest", balance: null }),
    ).toBe(true);
    expect(play(checked, press(null, "guest")).effects[1]).toMatchObject({
      choices: { turnstileToken: "token-2" },
    });
  });

  it("says when the Turnstile check did not load", () => {
    const failed = play(guestReady(), {
      kind: "turnstile-changed",
      turnstile: { kind: "failed" },
    }).state;
    expect(shown({ state: failed, viewer: "guest" })[0]?.title).toBe(
      "Check didn't load",
    );
  });
});

describe("signing in or out on the same screen", () => {
  it("follows the member's rules once a Guest signs up after the free design", () => {
    const { state } = play(
      guestReady(),
      press(null, "guest"),
      answer({ kind: "design", id: "d1", outputUrls: [RESULT] }),
    );
    expect(canGenerate({ state, viewer: "member", balance: 3 })).toBe(true);
    expect(shown({ state, viewer: "member", balance: 3 })).toEqual([]);

    const again = play(state, press(3), answer({ kind: "failed" }));
    expect(again.effects[1]).toEqual({
      kind: "request-design",
      choices: {
        photo: PHOTO.dataUrl,
        roomType: "living-room",
        theme: "modern",
        quality: "standard",
        note: "",
      },
    });
    expect(again.effects.at(-1)).toEqual({ kind: "read-balance" });
  });

  it("follows the Guest's rules once a member signs out", () => {
    const { state } = member();
    expect(canGenerate({ state, viewer: "guest", balance: 5 })).toBe(false);
    const checked = play(state, {
      kind: "turnstile-changed",
      turnstile: { kind: "ready", token: "token-1" },
    }).state;
    expect(play(checked, press(null, "guest")).effects[1]).toMatchObject({
      choices: { turnstileToken: "token-1" },
    });
  });
});

describe("messages shown together", () => {
  it("gives each message its own slot when two say Not enough credits", () => {
    const { state } = member();
    const read = play(
      state,
      press(5),
      answer({ kind: "not-enough-credits" }),
      { kind: "balance-read", balance: 2 },
      { kind: "quality-chosen", quality: "ultra" },
    ).state;
    const messages = screenMessages({
      state: read,
      viewer: "member",
      balance: 2,
      signInAgain: vi.fn(),
      signUp: vi.fn(),
      useQuick: vi.fn(),
    });
    expect(messages.map(({ slot, message }) => [slot, message.title])).toEqual([
      ["notice", "Not enough credits"],
      ["balance", "Not enough credits"],
    ]);
  });
});
