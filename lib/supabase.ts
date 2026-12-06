import { createClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import type { IUser } from "@/types";
import type { Database } from "@/types/database";
import type { NewUser } from "@/lib/user-account";
import type {
  Charge,
  PurchaseGrant,
  PurchaseGrantOutcome,
} from "@/lib/credit-ledger";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error("Missing Supabase environment variables");
}

export const supabase = createClient<Database>(
  supabaseUrl,
  supabaseServiceKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

export async function getUserByClerkId(
  clerkUserId: string,
): Promise<IUser | null> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("clerk_user_id", clerkUserId)
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      return null;
    }
    logger.error({ err: error, clerkUserId }, "Error fetching user");
    throw error;
  }

  return data;
}

export async function getUserById(userId: string): Promise<IUser | null> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      return null;
    }
    logger.error({ err: error, userId }, "Error fetching user by id");
    throw error;
  }

  return data;
}

export async function createUserIfAbsent(user: NewUser): Promise<IUser | null> {
  const { data, error } = await supabase.rpc("create_user_if_absent", {
    p_clerk_user_id: user.clerkUserId,
    p_email: user.email,
    p_name: user.name,
    p_profile_image_url: user.profileImageUrl,
    p_credits: user.credits,
  });

  if (error) {
    logger.error(
      { err: error, clerkUserId: user.clerkUserId },
      "Error creating user",
    );
    throw error;
  }

  return data[0] ?? null;
}

export async function claimWelcomeEmail(userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_welcome_email", {
    p_user_id: userId,
  });

  if (error) {
    logger.error({ err: error, userId }, "Error claiming the welcome email");
    return false;
  }

  return data === true;
}

export async function updateUser({
  clerkUserId,
  updates,
}: {
  clerkUserId: string;
  updates: {
    email?: string;
    name?: string;
    profileImageUrl?: string;
  };
}): Promise<IUser | null> {
  const updateData: Database["public"]["Tables"]["users"]["Update"] = {};

  if (updates.email !== undefined) {
    updateData.email = updates.email;
  }
  if (updates.name !== undefined) {
    updateData.name = updates.name;
  }
  if (updates.profileImageUrl !== undefined) {
    updateData.profile_image_url = updates.profileImageUrl;
  }

  const { data, error } = await supabase
    .from("users")
    .update(updateData)
    .eq("clerk_user_id", clerkUserId)
    .select()
    .single();

  if (error) {
    logger.error(
      {
        err: error,
        errorCode: error.code,
        errorMessage: error.message,
        clerkUserId,
        updates,
      },
      "Error updating user",
    );
    return null;
  }

  return data;
}

export async function deleteUser(clerkUserId: string) {
  const { error } = await supabase
    .from("users")
    .delete()
    .eq("clerk_user_id", clerkUserId);

  if (error) {
    logger.error({ err: error, clerkUserId }, "Error deleting user");
    return false;
  }

  logger.info({ clerkUserId }, "User deleted successfully");
  return true;
}

export async function deductCreditsWithUsage({
  userId,
  amount,
  designId,
}: Charge): Promise<boolean> {
  const { data, error } = await supabase.rpc("charge_design", {
    p_user_id: userId,
    p_amount: amount,
    p_design_id: designId,
  });

  if (error) {
    logger.error(
      { err: error, userId, amount, generationId: designId },
      "Error deducting credits with usage row",
    );
    return false;
  }

  return data === true;
}

export async function refundDesign({
  userId,
  amount,
  designId,
}: Charge): Promise<boolean> {
  const { data, error } = await supabase.rpc("refund_design", {
    p_user_id: userId,
    p_amount: amount,
    p_design_id: designId,
  });

  if (error) {
    logger.error(
      { err: error, userId, amount, generationId: designId },
      "Error refunding credits",
    );
    return false;
  }

  if (data !== true) {
    logger.error(
      { userId, amount, generationId: designId },
      "Refund refused: no matching Charge, or already refunded",
    );
    return false;
  }

  return true;
}

export async function grantPurchaseCredits({
  userId,
  paymentId,
  credits,
  metadata,
}: PurchaseGrant): Promise<PurchaseGrantOutcome> {
  const { data, error } = await supabase.rpc("grant_purchase_credits", {
    p_user_id: userId,
    p_stripe_payment_id: paymentId,
    p_credits: credits,
    p_metadata: metadata,
  });

  if (error) {
    logger.error(
      { err: error, userId, stripePaymentId: paymentId, credits },
      "Error granting purchased credits",
    );
    return "failed";
  }

  return data === true ? "granted" : "already-granted";
}
