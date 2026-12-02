import { Metadata } from "next";
import { createMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema, itemListSchema } from "@/lib/seo/schema";
import { SITE_URL } from "@/lib/seo/config";
import { GalleryContent } from "@/components/seo/gallery-content";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createMetadata({
  title: "AI Interior Design Gallery: Before and After Rooms",
  description:
    "Browse real AI room redesigns: before and after photos in modern, Scandinavian, minimalist, bohemian, farmhouse and more interior design styles.",
  path: "/gallery",
  keywords: [
    "ai room design gallery",
    "ai interior design examples",
    "before and after room design",
    "AI room transformation",
    "interior design inspiration",
    "room makeover ideas",
    "AI interior design photos",
  ],
});

const breadcrumb = breadcrumbSchema([
  { name: "Home", url: SITE_URL },
  { name: "Gallery", url: `${SITE_URL}/gallery` },
]);

const itemList = itemListSchema({
  name: "AI Interior Design Gallery",
  description:
    "Before and after AI-generated room transformations across popular interior design styles.",
  items: [
    {
      position: 1,
      name: "Modern Living Room Design",
      url: `${SITE_URL}/design/modern-living-room`,
    },
    {
      position: 2,
      name: "Scandinavian Bedroom Design",
      url: `${SITE_URL}/design/scandinavian-bedroom`,
    },
    {
      position: 3,
      name: "Scandinavian Living Room Design",
      url: `${SITE_URL}/design/scandinavian-living-room`,
    },
    {
      position: 4,
      name: "Art Deco Bedroom Design",
      url: `${SITE_URL}/design/art-deco-bedroom`,
    },
    {
      position: 5,
      name: "Modern Bathroom Design",
      url: `${SITE_URL}/design/modern-bathroom`,
    },
    {
      position: 6,
      name: "Modern Sunroom Design",
      url: `${SITE_URL}/design/modern-sunroom`,
    },
    {
      position: 7,
      name: "Coastal Living Room Design",
      url: `${SITE_URL}/design/coastal-living-room`,
    },
    {
      position: 8,
      name: "Farmhouse Kitchen Design",
      url: `${SITE_URL}/design/farmhouse-kitchen`,
    },
  ],
});

export default function GalleryPage() {
  return (
    <>
      <JsonLd schemas={[breadcrumb, itemList]} />
      <GalleryContent />
    </>
  );
}
