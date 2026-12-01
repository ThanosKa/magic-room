"use client";

import { useSyncExternalStore } from "react";
import { useUser } from "@clerk/nextjs";

const subscribe = () => () => {};

export function useHydratedUser() {
  const { isLoaded, isSignedIn, user } = useUser();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  if (!hydrated || !isLoaded) {
    return { isLoaded: false, isSignedIn: undefined, user: undefined } as const;
  }
  return {
    isLoaded: true,
    isSignedIn: Boolean(isSignedIn),
    user: user ?? null,
  } as const;
}
