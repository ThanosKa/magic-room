"use client";

import { useUser } from "@clerk/nextjs";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { useUserStore } from "@/stores/user-store";

function RefreshUserOnce() {
  const refreshUser = useUserStore((s) => s.refreshUser);
  useMountEffect(() => {
    void refreshUser();
  });
  return null;
}

export function UserDataProvider({ children }: { children: React.ReactNode }) {
  const { user: clerkUser, isLoaded } = useUser();
  const clerkUserId = clerkUser?.id;

  return (
    <>
      {isLoaded && clerkUserId && <RefreshUserOnce key={clerkUserId} />}
      {children}
    </>
  );
}
