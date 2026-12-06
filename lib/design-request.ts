import { readDesignAnswer, type DesignAnswer } from "@/lib/generate-response";
import type { Quality, RoomType, Theme } from "@/types";

export type DesignChoices = {
  photo: string;
  roomType: RoomType;
  theme: Theme;
  quality: Quality;
  note?: string;
  turnstileToken?: string;
};

export async function requestDesign({
  photo,
  roomType,
  theme,
  quality,
  note,
  turnstileToken,
}: DesignChoices): Promise<DesignAnswer> {
  const customPrompt = note?.trim();
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        base64Image: photo,
        roomType,
        theme,
        quality,
        ...(customPrompt ? { customPrompt } : {}),
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    });
    return await readDesignAnswer(response);
  } catch {
    return { kind: "offline" };
  }
}
