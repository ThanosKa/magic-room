export type RoomType =
  | "living-room"
  | "bedroom"
  | "kitchen"
  | "bathroom"
  | "dining-room"
  | "office"
  | "gaming-room"
  | "nursery"
  | "laundry-room"
  | "basement"
  | "sunroom"
  | "home-theater"
  | "mudroom"
  | "walk-in-closet";

export type Theme =
  | "modern"
  | "minimalist"
  | "scandinavian"
  | "industrial"
  | "tropical"
  | "bohemian"
  | "vintage"
  | "luxury"
  | "japandi"
  | "art-deco"
  | "coastal"
  | "farmhouse"
  | "mediterranean"
  | "transitional";

export type Quality = "standard" | "premium" | "ultra";

export type IDesignOptions = {
  roomType: RoomType;
  theme: Theme;
  quality: Quality;
  customPrompt?: string;
  imageUrl: string;
};

export type IGenerationResult = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  outputUrls?: string[];
  error?: string;
  createdAt?: string;
  completedAt?: string;
};

export type IUser = {
  id: string;
  clerk_user_id: string;
  email: string;
  credits: number;
  name: string | null;
  profile_image_url: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ITransaction = {
  id: string;
  userId: string;
  type: "purchase" | "usage" | "bonus" | "refund";
  amount: number;
  stripePaymentId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
};

export type ICreditPackage = {
  id: string;
  name: string;
  credits: number;
  priceCents: number;
  stripePriceId: string;
  active: boolean;
};

export type IGenerateRequest = {
  imageUrl: string;
  roomType: RoomType;
  theme: Theme;
  quality?: Quality;
  customPrompt?: string;
};

export type IGenerateResponse = {
  success: boolean;
  predictionId?: string;
  outputUrls?: string[];
  error?: string;
};

export type ICheckoutResponse = {
  url?: string;
  sessionId?: string;
  error?: string;
};

export type IStripeWebhookEvent = {
  type: string;
  data: {
    object: {
      id: string;
      customer: string;
      payment_intent: string;
      metadata?: Record<string, string>;
    };
  };
};
