import { create } from "zustand";
import { z } from "zod";
import { IUser } from "@/types";

const userResponseSchema = z.object({
  user: z.looseObject({
    id: z.string(),
    clerk_user_id: z.string(),
    email: z.string(),
    credits: z.number(),
    name: z.string().nullable(),
    profile_image_url: z.string().nullable(),
    welcome_email_sent_at: z.string().nullable(),
    created_at: z.string().nullable(),
    updated_at: z.string().nullable(),
  }),
});

type UserStore = {
  user: IUser | null;
  credits: number;
  isLoading: boolean;
  error: string | null;

  refreshUser: () => Promise<void>;
};

export const useUserStore = create<UserStore>((set) => ({
  user: null,
  credits: 0,
  isLoading: false,
  error: null,

  refreshUser: async () => {
    set({ isLoading: true, error: null });
    try {
      const response = await fetch("/api/user");
      if (!response.ok) {
        throw new Error("Failed to refresh user");
      }
      const data: unknown = await response.json();
      const parsed = userResponseSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error("Failed to refresh user");
      }
      set({ user: parsed.data.user, credits: parsed.data.user.credits });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      set({ error: errorMessage });
    } finally {
      set({ isLoading: false });
    }
  },
}));
