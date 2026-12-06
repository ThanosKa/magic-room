import type { IUser } from "@/types";

type TransactionRow = {
  id: string;
  user_id: string;
  type: "purchase" | "usage" | "bonus" | "refund";
  amount: number;
  stripe_payment_id: string | null;
  metadata: Record<string, unknown> | null;
  design_id: string | null;
  created_at: string | null;
};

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
          design_id?: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_user_if_absent: {
        Args: {
          p_clerk_user_id: string;
          p_email: string;
          p_name: string | null;
          p_profile_image_url: string | null;
          p_credits: number;
        };
        Returns: IUser[];
      };
      claim_welcome_email: {
        Args: { p_user_id: string };
        Returns: boolean;
      };
      charge_design: {
        Args: { p_user_id: string; p_amount: number; p_design_id: string };
        Returns: boolean;
      };
      refund_design: {
        Args: { p_user_id: string; p_amount: number; p_design_id: string };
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
