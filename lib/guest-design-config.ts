export const TURNSTILE_ACTION = "guest-design";

export function turnstileSiteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
}

export function isGuestDesignOffered(): boolean {
  return turnstileSiteKey() !== "";
}

export function isGuestDesignEnabled(): boolean {
  return isGuestDesignOffered() && Boolean(process.env.TURNSTILE_SECRET_KEY);
}
