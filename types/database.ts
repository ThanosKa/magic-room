import type { IUser } from "@/types";

type TransactionRow = {
  id: string;
  user_id: string;
  type: "purchase" | "usage" | "bonus" | "refund";
  amount: number;
  stripe_payment_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
};

/**
 * The tables and SQL functions the app reads and writes, as
 * `supabase/migrations/` defines them. Passed to `createClient` so every
 * query result is typed instead of `any`. Keep it in step with the migrations.
 */
export type Database = {
  public: {
    Tables: {
      users: {
        Row: IUser;
        Insert: {
          clerk_user_id: string;
          email: string;
          credits?: number;
        };
        Update: {
          email?: string;
          name?: string;
          profile_image_url?: string;
        };
        Relationships: [];
      };
      transactions: {
        Row: TransactionRow;
        Insert: {
          user_id: string;
          type: TransactionRow["type"];
          amount: number;
          stripe_payment_id?: string;
          metadata?: Record<string, unknown>;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      deduct_credits_with_usage: {
        Args: { p_user_id: string; p_amount: number };
        Returns: boolean;
      };
      add_credits: {
        Args: { p_user_id: string; p_amount: number };
        Returns: boolean;
      };
      grant_purchase_credits: {
        Args: {
          p_user_id: string;
          p_stripe_payment_id: string;
          p_credits: number;
          p_metadata: Record<string, unknown>;
        };
        Returns: boolean;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
