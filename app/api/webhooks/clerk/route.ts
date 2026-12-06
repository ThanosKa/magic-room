import { getUserByClerkId, updateUser, deleteUser } from "@/lib/supabase";
import {
  ensureUser,
  fullName,
  personFromWebhook,
  webhookPrimaryEmail,
} from "@/lib/user-account";
import { markWebhookProcessed } from "@/lib/redis";
import { logger } from "@/lib/logger";
import { receiveClerkEvent } from "@/lib/webhook-intake";

export async function POST(request: Request) {
  const intake = await receiveClerkEvent(request);
  if (!intake.ok) return intake.response;
  const { event: evt, deliveryId: svixId } = intake;

  if (evt.type === "user.created") {
    const person = personFromWebhook(evt.data);

    if (!person) {
      logger.warn(
        { clerkUserId: evt.data.id },
        "No email found in Clerk webhook",
      );
      return new Response("No email found", { status: 400 });
    }

    try {
      const ensured = await ensureUser({ person });
      await markWebhookProcessed({ webhookType: "clerk", eventId: svixId });

      if (ensured.kind === "existing") {
        logger.info(
          { clerkUserId: person.clerkUserId },
          "User already exists, skipping creation",
        );
        return new Response("User already exists", { status: 200 });
      }
      return new Response("User created successfully", { status: 200 });
    } catch (error) {
      logger.error(
        { err: error, clerkUserId: person.clerkUserId },
        "Error creating user in Supabase",
      );
      return new Response("Error creating user", { status: 500 });
    }
  }

  if (evt.type === "user.updated") {
    const { id, first_name, last_name, image_url } = evt.data;

    try {
      const existingUser = await getUserByClerkId(id);

      if (!existingUser) {
        logger.warn(
          { clerkUserId: id },
          "User not found for update in Supabase",
        );
        return new Response("User not found", { status: 404 });
      }

      const primaryEmail = webhookPrimaryEmail(evt.data);
      const name = fullName({ firstName: first_name, lastName: last_name });

      const updates = {
        ...(primaryEmail && { email: primaryEmail }),
        ...(name && { name }),
        ...(image_url && { profileImageUrl: image_url }),
      };

      if (Object.keys(updates).length > 0) {
        const updatedUser = await updateUser({ clerkUserId: id, updates });

        if (!updatedUser) {
          logger.error(
            {
              clerkUserId: id,
              fields: Object.keys(updates),
              err: "updateUser returned null",
            },
            "Failed to update user in Supabase",
          );
          return new Response("Error updating user", { status: 500 });
        }

        logger.info(
          { clerkUserId: id, updates },
          "User updated successfully via webhook",
        );
      } else {
        logger.info(
          { clerkUserId: id },
          "User update event with no changes to sync",
        );
      }

      await markWebhookProcessed({ webhookType: "clerk", eventId: svixId });

      return new Response("User updated successfully", { status: 200 });
    } catch (error) {
      logger.error(
        { err: error, clerkUserId: id },
        "Error updating user in Supabase",
      );
      return new Response("Error updating user", { status: 500 });
    }
  }

  if (evt.type === "user.deleted") {
    const { id } = evt.data;

    try {
      const existingUser = await getUserByClerkId(id);

      if (!existingUser) {
        logger.info(
          { clerkUserId: id },
          "User already deleted or never created in Supabase",
        );
        await markWebhookProcessed({ webhookType: "clerk", eventId: svixId });
        return new Response("User already deleted", { status: 200 });
      }

      const deleted = await deleteUser(id);

      if (!deleted) {
        logger.error({ clerkUserId: id }, "Failed to delete user in Supabase");
        return new Response("Error deleting user", { status: 500 });
      }

      await markWebhookProcessed({ webhookType: "clerk", eventId: svixId });

      logger.info({ clerkUserId: id }, "User deleted successfully via webhook");
      return new Response("User deleted successfully", { status: 200 });
    } catch (error) {
      logger.error(
        { err: error, clerkUserId: id },
        "Error deleting user in Supabase",
      );
      return new Response("Error deleting user", { status: 500 });
    }
  }

  logger.info(
    { eventType: evt.rawType },
    "Unknown Clerk webhook event type, ignoring",
  );
  return new Response("Event processed", { status: 200 });
}
