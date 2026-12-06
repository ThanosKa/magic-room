import {
  type NextFetchEvent,
  type NextRequest,
  NextResponse,
} from "next/server";
import { isGuestDesignEnabled } from "@/lib/guest-design-config";

export async function proxy(req: NextRequest, event: NextFetchEvent) {
  if (
    !process.env.CLERK_SECRET_KEY ||
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ) {
    return NextResponse.next();
  }

  try {
    const { clerkMiddleware, createRouteMatcher } =
      await import("@clerk/nextjs/server");
    const isProtected = createRouteMatcher(
      isGuestDesignEnabled()
        ? ["/profile(.*)"]
        : ["/generate(.*)", "/profile(.*)"],
    );

    return clerkMiddleware(async (auth, request) => {
      if (isProtected(request)) {
        await auth.protect();
      }
    })(req, event);
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
