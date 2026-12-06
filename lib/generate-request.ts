import { z } from "zod";
import {
  NOTE_MAX_LENGTH,
  QUALITY_IDS,
  ROOM_TYPE_IDS,
  THEME_IDS,
} from "@/lib/constants";

export const generateRequestSchema = z.object({
  base64Image: z.string().min(1, "Image is required"),
  roomType: z.enum(ROOM_TYPE_IDS),
  theme: z.enum(THEME_IDS),
  quality: z.enum(QUALITY_IDS).default("standard"),
  customPrompt: z.string().max(NOTE_MAX_LENGTH).optional(),
});

export const guestRequestSchema = generateRequestSchema.extend({
  turnstileToken: z.string().max(2048).optional(),
});
