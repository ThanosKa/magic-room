"use client";

import { useSyncExternalStore } from "react";

function readInset(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  const covered = window.innerHeight - viewport.height - viewport.offsetTop;
  return covered > 1 ? Math.round(covered) : 0;
}

function subscribeToViewport(onChange: () => void) {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  viewport.addEventListener("resize", onChange);
  viewport.addEventListener("scroll", onChange);
  return () => {
    viewport.removeEventListener("resize", onChange);
    viewport.removeEventListener("scroll", onChange);
  };
}

const subscribeToNothing = () => () => {};
const noInset = () => 0;

export function useKeyboardInset(enabled: boolean): number {
  return useSyncExternalStore(
    enabled ? subscribeToViewport : subscribeToNothing,
    enabled ? readInset : noInset,
    noInset,
  );
}
