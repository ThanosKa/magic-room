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

  const isGeneratePage = req.nextUrl.pathname.startsWith("/generate");
  if (isGeneratePage && isGuestDesignEnabled()) {
    return NextResponse.next();
  }

  try {
    const { clerkMiddleware, createRouteMatcher } =
      await import("@clerk/nextjs/server");
    const isProtected = createRouteMatcher(["/generate(.*)", "/profile(.*)"]);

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
  matcher: ["/generate(.*)", "/profile(.*)", "/(api|trpc)(.*)"],
};
