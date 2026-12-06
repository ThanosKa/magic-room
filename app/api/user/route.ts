import { signedInUser } from "@/lib/user-account";
import { logger } from "@/lib/logger";

export async function GET() {
  try {
    const account = await signedInUser();
    if (!account.ok) return account.response;

    return new Response(JSON.stringify({ user: account.user }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error({ err: error }, "Error fetching user");
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
