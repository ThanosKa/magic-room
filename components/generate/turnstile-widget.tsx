"use client";

import { useRef } from "react";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { TURNSTILE_ACTION } from "@/lib/guest-design-config";

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export type TurnstileState =
  | { kind: "waiting" }
  | { kind: "ready"; token: string }
  | { kind: "failed" };

type TurnstileOptions = {
  sitekey: string;
  action: string;
  appearance: "interaction-only";
  theme: "light";
  size: "flexible";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileOptions) => unknown;
  remove: (widgetId: string) => void;
};

function isTurnstileApi(value: unknown): value is TurnstileApi {
  return (
    typeof value === "object" &&
    value !== null &&
    "render" in value &&
    typeof value.render === "function" &&
    "remove" in value &&
    typeof value.remove === "function"
  );
}

function turnstileApi(): TurnstileApi | undefined {
  const api: unknown = Reflect.get(window, "turnstile");
  return isTurnstileApi(api) ? api : undefined;
}

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  const ready = turnstileApi();
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      const api = turnstileApi();
      if (api) resolve(api);
      else reject(new Error("Turnstile did not start"));
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export function TurnstileWidget({
  siteKey,
  onChange,
}: {
  siteKey: string;
  onChange: (state: TurnstileState) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useMountEffect(() => {
    let active = true;
    let widgetId: string | undefined;

    loadTurnstile()
      .then((api) => {
        const container = containerRef.current;
        if (!active || !container) return;
        const id = api.render(container, {
          sitekey: siteKey,
          action: TURNSTILE_ACTION,
          appearance: "interaction-only",
          theme: "light",
          size: "flexible",
          callback: (token) => onChange({ kind: "ready", token }),
          "expired-callback": () => onChange({ kind: "waiting" }),
          "error-callback": () => onChange({ kind: "failed" }),
        });
        if (typeof id === "string") widgetId = id;
      })
      .catch(() => {
        if (active) onChange({ kind: "failed" });
      });

    return () => {
      active = false;
      if (widgetId) turnstileApi()?.remove(widgetId);
    };
  });

  return <div ref={containerRef} data-turnstile />;
}
