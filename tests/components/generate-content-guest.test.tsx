import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GenerateContent } from "@/components/generate-content";
import { useUserStore } from "@/stores/user-store";
import { responseFor, type GenerateOutcome } from "@/lib/generate-response";

const openSignUp = vi.fn();
const clerk = vi.hoisted(() => ({
  isLoaded: true,
  isSignedIn: false,
  user: null as { id: string } | null,
}));

vi.mock("@clerk/nextjs", () => ({
  useUser: () => clerk,
  useClerk: () => ({ signOut: vi.fn(), openSignUp }),
  RedirectToSignIn: () => <p data-redirect-to-sign-in />,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

const RESULT = "data:image/png;base64,UkVTVUxU";

let container: HTMLDivElement;
let root: Root;

class LoadedImage {
  width = 1200;
  height = 900;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private _src = "";
  get src() {
    return this._src;
  }
  set src(value: string) {
    this._src = value;
    setTimeout(() => this.onload?.(), 0);
  }
}

async function waitFor(check: () => void, timeout = 1000) {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - start > timeout) throw error;
      await act(() => new Promise((r) => setTimeout(r, 10)));
    }
  }
}

function render() {
  act(() => {
    root.render(<GenerateContent />);
  });
}

async function uploadPhoto() {
  const input = container.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  const file = new File([new Uint8Array([137, 80, 78, 71])], "room.png", {
    type: "image/png",
  });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await waitFor(() =>
    expect(container.querySelector('img[alt="Your room"]')).not.toBeNull(),
  );
}

function generateButton(): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(
    'button[aria-describedby="generate-message"]',
  );
  if (!found) throw new Error("No Generate button");
  return found;
}

function button(name: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

function chooseQuality(text: string) {
  const label = Array.from(container.querySelectorAll("label")).find((l) =>
    l.textContent?.trim().startsWith(text),
  );
  const input = label?.querySelector("input");
  if (!input) throw new Error(`No quality "${text}"`);
  click(input);
}

function click(el: Element) {
  act(() => {
    (el as HTMLElement).click();
  });
}

function message(): string {
  return container.querySelector("#generate-message")?.textContent ?? "";
}

function stubGenerate(outcome: GenerateOutcome) {
  const bodies: unknown[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (url !== "/api/generate") {
      return Promise.reject(new Error(`Unexpected request ${url}`));
    }
    bodies.push(
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    );
    return Promise.resolve(responseFor(outcome));
  });
  return bodies;
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("Image", LoadedImage);
  vi.stubGlobal("turnstile", {
    render: (
      _container: HTMLElement,
      options: { callback: (token: string) => void },
    ) => {
      options.callback("token-1");
      return "widget-1";
    },
    remove: vi.fn(),
  });
  URL.createObjectURL = () => "blob:room";
  URL.revokeObjectURL = () => {};
  openSignUp.mockReset();
  clerk.isSignedIn = false;
  clerk.user = null;
  useUserStore.setState({ user: null, credits: 0 });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Generate tool for a signed-out visitor", () => {
  it("sends the sign-in page when guest design is off", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    render();

    expect(container.querySelector("[data-redirect-to-sign-in]")).not.toBe(
      null,
    );
    expect(container.querySelector("[data-control-panel]")).toBeNull();
  });

  it("makes one free Quick design with the Turnstile token, then asks to sign up to keep it", async () => {
    const bodies = stubGenerate({
      kind: "design",
      designId: "guest_1",
      images: [RESULT],
    });
    render();

    expect(container.querySelector("[data-redirect-to-sign-in]")).toBeNull();
    expect(generateButton().textContent).toContain("Free");
    await uploadPhoto();
    await waitFor(() => expect(generateButton().disabled).toBe(false));

    click(generateButton());
    await waitFor(() =>
      expect(container.querySelector('input[type="range"]')).not.toBeNull(),
    );

    expect(bodies[0]).toMatchObject({
      quality: "standard",
      turnstileToken: "token-1",
    });
    expect(message()).toContain("Keep this design");
    expect(generateButton().disabled).toBe(true);

    click(button("Sign up"));
    expect(openSignUp).toHaveBeenCalledWith({
      fallbackRedirectUrl: "/generate?style=modern&room=living-room",
    });
    click(button("Download"));
    expect(openSignUp).toHaveBeenCalledTimes(2);
  });

  it("keeps Pro and Ultra for accounts, with a way back to Quick", async () => {
    stubGenerate({ kind: "failed" });
    render();
    await uploadPhoto();

    chooseQuality("Pro");
    expect(message()).toContain("Pro needs an account");
    expect(generateButton().disabled).toBe(true);

    click(button("Use Quick"));
    await waitFor(() => expect(generateButton().disabled).toBe(false));
  });

  it("asks to sign up when today's free design is already used", async () => {
    stubGenerate({ kind: "guest-used" });
    render();
    await uploadPhoto();
    await waitFor(() => expect(generateButton().disabled).toBe(false));

    click(generateButton());
    await waitFor(() => expect(message()).toContain("Free design used"));

    expect(generateButton().disabled).toBe(true);
    click(button("Sign up"));
    expect(openSignUp).toHaveBeenCalled();
  });

  it("follows the member's rules after signing in on the same screen, keeping the design", async () => {
    stubGenerate({ kind: "design", designId: "guest_1", images: [RESULT] });
    render();
    await uploadPhoto();
    await waitFor(() => expect(generateButton().disabled).toBe(false));
    click(generateButton());
    await waitFor(() => expect(message()).toContain("Keep this design"));

    clerk.isSignedIn = true;
    clerk.user = { id: "clerk_user_123" };
    act(() => {
      useUserStore.setState({
        user: {
          id: "u1",
          clerk_user_id: "clerk_user_123",
          email: "test@example.com",
          credits: 3,
          name: null,
          profile_image_url: null,
          welcome_email_sent_at: null,
          created_at: null,
          updated_at: null,
        },
        credits: 3,
      });
    });
    render();

    expect(container.querySelector('input[type="range"]')).not.toBeNull();
    expect(message()).not.toContain("Keep this design");
    expect(generateButton().textContent).not.toContain("Free");
    expect(generateButton().disabled).toBe(false);
  });
});
