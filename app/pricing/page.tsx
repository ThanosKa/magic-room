import { Metadata } from "next";
import { pricingMetadata } from "@/lib/seo/metadata";
import { aggregateOfferSchema } from "@/lib/seo/schema";
import { PricingContent } from "@/components/pricing-content";
import { PRICING_COMPARISON } from "@/lib/seo/competitor-data";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = pricingMetadata();

const PRICING_SCHEMA = aggregateOfferSchema({
  name: "Magic Room AI Interior Design Credits",
  description:
    "Credit packages for AI-powered interior design generation. Upload a photo of a room and get one redesign per run.",
  lowPrice: 9.99,
  highPrice: 29.99,
  offerCount: 3,
});

export default function PricingPage() {
  return (
    <>
      <JsonLd schemas={[PRICING_SCHEMA]} />
      <PricingContent comparison={PRICING_COMPARISON} />
    </>
  );
}
