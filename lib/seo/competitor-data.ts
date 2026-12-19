import { isPrunedPath } from "@/lib/seo/pruned";
import { CREDIT_PACKAGES, QUALITY_OPTIONS } from "@/lib/constants";

export type IPricingModel = {
  kind: "one-time" | "subscription";
  billing: string;
  freeTier: string;
  creditsExpire: string;
  commercialRights: string;
  ifYouStopPaying: string;
  officialPricingUrl: string;
};

export type ICompetitorData = {
  slug: string;
  name: string;
  searchName?: string;
  metaTitle?: string;
  metaDescription?: string;
  website: string;
  description: string;
  pros: string[];
  cons: string[];
  pricing: string;
  pricingModel: IPricingModel;
  imageStorage: string;
  aiModel: string;
  whySwitch: string[];
  migration: string;
  magicRoomAdvantages: string[];
  faqs: { question: string; answer: string }[];
  keywords: string[];
  alternativesRow: { order: number; model: string; bestFor: string };
  updatedDate?: string;
};

function euros(cents: number): string {
  return `€${(Math.round(cents) / 100).toFixed(2)}`;
}

const PACK_PRICES = CREDIT_PACKAGES.map(
  (pack) => `${euros(pack.priceCents)} for ${pack.credits}`,
).join(", ");
const PER_CREDIT_CENTS = CREDIT_PACKAGES.map(
  (pack) => pack.priceCents / pack.credits,
);
const QUICK_COST_RANGE = `${euros(Math.min(...PER_CREDIT_CENTS))} to ${euros(Math.max(...PER_CREDIT_CENTS))}`;
const QUICK = QUALITY_OPTIONS.standard.name;

export const COMPETITORS: ICompetitorData[] = [
  {
    slug: "roomgpt",
    name: "RoomGPT",
    metaTitle: "RoomGPT Alternative and Pricing: Credits, Expiry, Refunds",
    metaDescription:
      "RoomGPT sells one-time credits that never expire (roomgpt.io, Dec 2026). So does Magic Room, with prices listed: €9.99 for 20 credits, 3 named models.",
    website: "roomgpt.io",
    description:
      "RoomGPT is an AI room redesign tool that became popular for its simple drag-and-drop interface and fast generation. It started as an open-source project that ran ControlNet, a diffusion model, on Replicate (github.com/Nutlope/roomGPT); the paid version at roomgpt.io does not say which model it uses today (as of November 2026).",
    pros: [
      "One-step flow: upload a photo, pick a style",
      "Widely known and has an established user base",
      "One-time credits that never expire, with no subscription (roomgpt.io/fulfillment, as of December 2026)",
    ],
    cons: [
      "roomgpt.io has no privacy policy page saying how long uploaded room photos are kept (checked December 2026)",
      "Refunds are decided case by case by email, at RoomGPT's discretion (roomgpt.io/fulfillment, as of December 2026)",
    ],
    pricing:
      "RoomGPT sells one-time credits, not a subscription, and unused credits stay valid indefinitely (roomgpt.io/fulfillment, as of December 2026). Its prices are on roomgpt.io/buy-credits.",
    pricingModel: {
      kind: "one-time",
      billing:
        "One-time credits, no subscription: all purchases are per credit (roomgpt.io/fulfillment, as of December 2026). Prices are on roomgpt.io/buy-credits.",
      freeTier:
        "No free offer is stated on roomgpt.io's home or buy-credits page (as of December 2026).",
      creditsExpire:
        "No. Unused credits remain valid indefinitely (roomgpt.io/fulfillment, as of December 2026).",
      commercialRights:
        "Not stated: roomgpt.io/terms returned a 404 (checked December 2026). If you are staging a listing or producing client work, confirm this before you rely on an output.",
      ifYouStopPaying:
        "Nothing recurs and unused credits stay on your account (roomgpt.io/fulfillment, as of December 2026). roomgpt.io does not say whether past uploads and outputs are kept or deleted.",
      officialPricingUrl: "https://www.roomgpt.io/buy-credits",
    },
    imageStorage:
      "Not stated: roomgpt.io has no privacy policy page (checked December 2026)",
    aiModel:
      "Not stated for the paid version; the open-source original ran ControlNet, a diffusion model (github.com/Nutlope/roomGPT)",
    whySwitch: [
      "roomgpt.io publishes no policy on what happens to uploaded room photos, which matters if the photo shows your home or a client's listing (checked December 2026)",
      "roomgpt.io has no terms page that says who may use the outputs commercially (checked December 2026); every Magic Room design, the free one included, carries commercial rights",
      "RoomGPT does not say which model its paid version runs; Magic Room names the model behind each of its three quality tiers",
      "Refunds at RoomGPT are case by case; on Magic Room a failed or timed-out run returns its credits automatically",
    ],
    migration:
      "There is nothing to export. Both tools take the same input — a photo of your room — so switching means uploading the same photo somewhere else. Magic Room gives every new account 1 free credit with no card required, so you can run the identical photo through both and compare outputs side by side before spending anything. RoomGPT credits do not expire, so there is no rush to use them up; nothing carries over between the two tools.",
    magicRoomAdvantages: [
      "Magic Room does not save your photo: it is processed in memory for the request; roomgpt.io publishes no privacy policy (checked December 2026)",
      "Magic Room uses Google Gemini and OpenAI multimodal models, which read your photo and your instruction together, so each design starts from your photo",
      "Magic Room publishes its prices and names the model behind each of its three quality tiers (magic-room.dev/pricing.md)",
      "Magic Room provides 14 distinct design themes with AI that understands each style's specific design principles",
    ],
    faqs: [
      {
        question: "Is Magic Room better than RoomGPT?",
        answer:
          "It depends on what you need. Both sell one-time credits that never expire. RoomGPT does not say which model its paid version uses (its open-source predecessor ran ControlNet, a diffusion model), and roomgpt.io has no privacy policy or terms page (checked December 2026). Magic Room names its Google Gemini and OpenAI models, does not save your photo, and gives every design commercial rights. Run the same photo through both and compare.",
      },
      {
        question: "Does RoomGPT store your photos?",
        answer:
          "roomgpt.io does not publish a privacy policy that answers this (checked December 2026), so we cannot say either way. Magic Room does not save your photo: it is processed in memory for the request, and no copy is kept after the design is made.",
      },
      {
        question: "How much does RoomGPT cost?",
        answer: `RoomGPT sells credits as one-time purchases: there is no subscription, unused credits stay valid indefinitely, and refunds are decided case by case by email (roomgpt.io/fulfillment, as of December 2026). Its current prices are on roomgpt.io/buy-credits. Magic Room also sells one-time credits that never expire (${PACK_PRICES}), and a ${QUICK} design uses 1 credit.`,
      },
      {
        question: "Which tool is cheaper: Magic Room or RoomGPT?",
        answer: `Neither charges monthly, so compare the cost per design. On Magic Room a ${QUICK} design costs ${QUICK_COST_RANGE} depending on the pack, ${QUALITY_OPTIONS.premium.name} twice that and ${QUALITY_OPTIONS.ultra.name} three times. RoomGPT's prices are on roomgpt.io/buy-credits; divide a pack's price by the designs it buys.`,
      },
      {
        question: "How do I switch from RoomGPT to Magic Room?",
        answer:
          "There is nothing to migrate — Magic Room works directly from your room photos. Create an account to claim 1 free credit, upload the same photo you would use in RoomGPT, pick one of the 14 design themes, and generate. Your RoomGPT credits do not expire, so you can keep both and compare.",
      },
      {
        question: "Is there a free RoomGPT alternative?",
        answer:
          "Magic Room gives every new account 1 free credit with no card required, so you can generate a full redesign before paying anything. After that, credits start at €9.99 for 20 credits (about €0.50 per Quick design) with no monthly commitment.",
      },
    ],
    keywords: [
      "roomgpt alternative",
      "roomgpt pricing",
      "better than roomgpt",
      "roomgpt vs magic room",
      "roomgpt competitor",
    ],
    alternativesRow: {
      order: 1,
      model:
        "Not stated; the open-source original ran ControlNet, a diffusion model",
      bestFor:
        "A quick free look at what a style could do, with no account setup",
    },
  },
  {
    slug: "decorai",
    name: "DecorAI",
    website: "decorai.io",
    description:
      "DecorAI is an AI interior design platform that offers multiple design modes including room redesign, virtual staging, and interior concept generation. It targets both homeowners and property professionals.",
    pros: [
      "Multiple design modes including virtual staging for real estate",
      "Professional-oriented features for agents and property developers",
      "Wider range of output types beyond simple room redesign",
    ],
    cons: [
      "More complex interface aimed at professional users rather than homeowners",
      "Subscription required after a short trial, and the trial asks for a payment card",
      "Paying monthly is poor value if you only redesign a room or two",
    ],
    pricing:
      "DecorAI is a subscription billed monthly, half-yearly or yearly. Paid plans include unlimited images; AI videos are capped per plan. New users get a short trial with 3 designs, and the trial asks for a card (decorai.io/pricing, as of November 2026).",
    pricingModel: {
      kind: "subscription",
      billing:
        "Subscription: $24 a month, $120 every six months or $240 a year. Every paid plan includes unlimited AI images; the plans differ in how many AI videos you get (decorai.io/pricing, as of December 2026).",
      freeTier:
        "A 1-day trial with 3 full-quality designs. The trial asks for a payment card, and the subscription starts when it ends unless you cancel.",
      creditsExpire:
        "Images do not use credits on a paid plan, so there is nothing to expire. What you lose is the subscription itself: a month you do not use is still paid for. AI videos come from a per-plan allowance.",
      commercialRights:
        "Every plan, the trial included, carries commercial usage rights (decorai.io/pricing, as of November 2026).",
      ifYouStopPaying:
        "Access to the professional output types ends with the subscription.",
      officialPricingUrl: "https://decorai.io/pricing/",
    },
    imageStorage:
      "Uploads and outputs kept while your account is active, deleted on request; not used for training (decorai.io/privacy, as of November 2026)",
    aiModel: "Not named on decorai.io (as of November 2026)",
    whySwitch: [
      "The interface is built for professional staging workflows, which is significant overhead if all you want is to see your living room in a different style",
      "The subscription is priced for continuous professional use and is poor value for two or three redesigns",
      "The free trial asks for a payment card and turns into a subscription unless you cancel in time",
    ],
    migration:
      "No data to move — Magic Room works from the same room photo. The practical difference is workflow: DecorAI expects you to configure a staging job, Magic Room expects you to pick a room type and a style. If you use DecorAI specifically for real-estate staging output formats, run one listing photo through both before cancelling, since that is the use case where DecorAI's extra configuration earns its keep.",
    magicRoomAdvantages: [
      "Magic Room is designed for straightforward room redesign without the complexity of a professional platform",
      "Magic Room's credit model is pay-as-you-go with no ongoing subscription commitment",
      "Magic Room provides a faster path from photo to redesigned room for homeowners who do not need professional staging features",
      "Magic Room does not save uploaded photos; DecorAI keeps uploads and outputs while your account is active unless you ask for deletion (decorai.io/privacy, as of November 2026)",
    ],
    faqs: [
      {
        question:
          "Is Magic Room a suitable DecorAI alternative for homeowners?",
        answer:
          "Yes. DecorAI targets both professional and consumer users, which makes its interface more complex than many homeowners need. Magic Room is designed specifically for the straightforward use case of reimagining a room in a different style, with a simpler workflow and pay-as-you-go pricing that suits occasional use.",
      },
      {
        question: "Does Magic Room offer virtual staging like DecorAI?",
        answer:
          "Magic Room's AI can transform furnished and unfurnished rooms into styled design variations, which covers the core use case of virtual staging for visualisation purposes. Purpose-built virtual staging tools for real estate listings, with specific output formats required by platforms, are a separate category that Magic Room does not specifically target.",
      },
      {
        question: "How does Magic Room's pricing compare to DecorAI?",
        answer:
          "DecorAI is a subscription with unlimited images on every paid plan (decorai.io/pricing, as of November 2026). Magic Room sells one-time credit packs from €9.99 for 20 credits that never expire. If you redesign rooms every week, DecorAI's unlimited plan can work out cheaper. If you redesign a few rooms a year, paying once is cheaper, and there is no trial to remember to cancel.",
      },
    ],
    keywords: [
      "decorai alternative",
      "ai interior design tool",
      "decorai vs magic room",
      "room redesign tool",
    ],
    alternativesRow: {
      order: 3,
      model: "Multiple modes including virtual staging output types",
      bestFor:
        "Property professionals who need staging-specific output formats",
    },
  },
  {
    slug: "reimaginehome",
    name: "Reimagine Home",
    searchName: "REimagineHome",
    metaTitle: "REimagineHome Alternatives — €9.99 Once, No Subscription",
    updatedDate: "2026-12-09",
    metaDescription:
      "Reimagine Home costs $14 to $99 a month; Magic Room is €9.99 once for 20 credits that never expire. Side by side on price, photo storage and free trial.",
    website: "reimaginehome.ai",
    description:
      "Reimagine Home is an AI interior design tool that offers room redesign, virtual renovation, and landscape design features. It focuses on providing a range of AI-powered home transformation tools in a single platform.",
    pros: [
      "Covers multiple areas including interior and exterior spaces",
      "Landscape and garden design alongside room redesign",
      "Multiple AI rendering modes for different types of output",
    ],
    cons: [
      "Subscription required for meaningful generation volume",
      "Limited control over the direction of specific design choices",
    ],
    pricing:
      "Reimagine Home is a monthly subscription from $14 to $99 a month with 30, 200, 400 or 900 credits a month; one generation is one credit. New users get 5 free designs with no card (reimaginehome.ai/pricing, as of November 2026).",
    pricingModel: {
      kind: "subscription",
      billing:
        "Monthly subscription with a credit allowance per month: Essential 30, Pro 200, Advanced 400, Agency 900 credits, $14 to $99 a month. One generation is one credit (reimaginehome.ai/pricing, as of November 2026).",
      freeTier:
        "5 free designs for new users, same model as paid plans, no card required (reimaginehome.ai/pricing, as of November 2026).",
      creditsExpire:
        "The pricing page does not say whether unused credits roll over (as of November 2026), so check before you subscribe. Either way the fee is monthly: if your redesigns come in bursts, you pay for months you do not use.",
      commercialRights:
        "Not addressed on the pricing page; the Essential plan lists watermark-free, shareable images. Confirm before publishing an output on a listing.",
      ifYouStopPaying:
        "New credits stop with the subscription. Uploads and projects stay stored while the account is active, until you delete them (reimaginehome.ai/privacy-policy, as of November 2026).",
      officialPricingUrl: "https://www.reimaginehome.ai/pricing",
    },
    imageStorage:
      "Uploads kept while your account is active or until you delete them; may train its own models unless you opt out (reimaginehome.ai/privacy-policy, as of November 2026)",
    aiModel: "Not named on reimaginehome.ai (as of November 2026)",
    whySwitch: [
      "It is a monthly fee whether or not you redesign anything that month, which suits agencies and penalises homeowners",
      "Limited control over specific design direction within a chosen style",
    ],
    migration:
      "Nothing to export or import — both tools start from a room photo. The one thing worth timing: use whatever credits you have left before you cancel the subscription. Magic Room's 1 free credit lets you run the same photo through both in parallel first, and Magic Room credits are bought once and never expire, so there is no equivalent deadline afterwards.",
    magicRoomAdvantages: [
      "Magic Room does one job, interior room redesign, with 14 room types and 14 styles to pick from",
      "Magic Room credits never expire and there is no monthly fee",
      "Magic Room uses Google Gemini and OpenAI multimodal models, which read your photo and your instruction together so the room's structure stays in place",
      "Magic Room does not save your room photos; Reimagine Home keeps uploads while your account is active and may use them to train its own models unless you opt out (reimaginehome.ai/privacy-policy, as of November 2026)",
    ],
    faqs: [
      {
        question: "Is Magic Room a good Reimagine Home alternative?",
        answer:
          "For users who specifically want to redesign interior rooms rather than landscapes or exteriors, Magic Room is the more focused tool: it only redesigns interior rooms, from one photo, with 14 room types and 14 styles. If you need landscape or exterior design, Reimagine Home covers those use cases where Magic Room does not.",
      },
      {
        question: "What happens to Reimagine Home credits that are unused?",
        answer:
          "Reimagine Home's pricing page does not say whether unused monthly credits roll over (as of November 2026); ask them before you rely on it. Magic Room credits are purchased as packages and never expire, allowing you to use them at your own pace.",
      },
      {
        question: "Which AI model does Magic Room use versus Reimagine Home?",
        answer:
          "Magic Room uses Google Gemini and OpenAI multimodal AI via OpenRouter, which handles image understanding and generation as a unified process. This produces outputs that better preserve the physical structure of your room while applying the selected design style.",
      },
      {
        question: "How does Magic Room pricing compare to Reimagine Home?",
        answer:
          "Reimagine Home is a monthly subscription from $14 to $99 a month for 30 to 900 credits (reimaginehome.ai/pricing, as of November 2026). Magic Room sells one-time credit packages from €9.99 for 20 credits (about €0.50 per Quick design) that never expire, so occasional users do not pay for months they do not use. Both include a free way to try the tool before paying.",
      },
      {
        question: "Is Magic Room a free Reimagine Home alternative?",
        answer:
          "Magic Room includes 1 free credit on signup with no card required, letting you generate a redesign before committing. Unlike Reimagine Home's recurring plans, Magic Room never charges a subscription — you buy credits only when you need them, and they never expire.",
      },
    ],
    keywords: [
      "reimagine home alternative",
      "reimaginehome ai alternative",
      "ai home design tool",
      "room redesign ai",
    ],
    alternativesRow: {
      order: 4,
      model: "Multiple rendering modes across interior, exterior and landscape",
      bestFor:
        "Anyone who needs gardens, facades or exteriors as well as rooms",
    },
  },
  {
    slug: "interior-ai",
    name: "Interior AI",
    website: "interiorai.com",
    description:
      "Interior AI is one of the earlier AI room redesign tools, offering virtual staging and style transformation. Its Pro plan renders with the Flux model (interiorai.com/pricing, as of November 2026). It was one of the first tools to demonstrate AI-powered interior design generation at scale.",
    pros: [
      "Established tool with a large base of generated examples for reference",
      "Simple interface focused on the core redesign use case",
      "Wide variety of style presets",
    ],
    cons: [
      "No free tier is listed on the pricing page, so you pay before you see a result on your own room (interiorai.com/pricing, as of November 2026)",
      "Uploads and renders are stored on the service; it says only you can access them (interiorai.com/pricing, as of November 2026)",
    ],
    pricing:
      "Interior AI is a subscription: Pro $49, Premium $99, Ultra $199 a month, or $29, $49, $99 a month billed yearly, for 1,000 to 25,000 designs a month (interiorai.com/pricing, as of November 2026).",
    pricingModel: {
      kind: "subscription",
      billing:
        "Monthly or yearly subscription: $49, $99 or $199 a month, or $29, $49 or $99 a month billed yearly. Plans differ by designs per month (1,000, 5,000, 25,000), render quality and features such as virtual staging, which starts on Premium (interiorai.com/pricing, as of December 2026).",
      freeTier:
        "No free tier is listed on the pricing page (as of November 2026).",
      creditsExpire:
        "Allowances are per month; the pricing page does not say whether unused designs carry over.",
      commercialRights:
        "Every paid plan includes a commercial use license (interiorai.com/pricing, as of November 2026).",
      ifYouStopPaying: "Generation stops with the subscription.",
      officialPricingUrl: "https://interiorai.com/pricing",
    },
    imageStorage:
      "Photos and renders stored, accessible only by you, not used for training (interiorai.com/pricing, as of November 2026)",
    aiModel:
      'Flux on the Pro plan; "Hyper Realism" on Premium and Ultra (interiorai.com/pricing, as of November 2026)',
    whySwitch: [
      "The cheapest plan is $29 a month billed yearly, a lot for someone redesigning two or three rooms",
      "There is no free tier on the pricing page, while Magic Room gives every new account 1 free credit with no card",
      "Uploads and renders are kept on the service, where Magic Room keeps nothing",
    ],
    migration:
      "Switching is immediate — there is no library to migrate, since both tools generate from a photo you already have. If you use Interior AI's example catalogue for inspiration, that remains freely browsable after you stop paying. Run the same source photo through Magic Room's free credit and compare how closely each output preserves your room's actual walls, windows and proportions; that is the dimension where the two approaches diverge most.",
    magicRoomAdvantages: [
      "Magic Room uses Google Gemini and OpenAI multimodal models, which read your photo and your instruction together so walls, windows and layout stay in place",
      "Magic Room does not save uploaded room photos; Interior AI stores them and says only you can access them",
      'Each Magic Room style sends a short written brief to the model with your photo, for example "Scandinavian design, light wood, cozy, warm"',
    ],
    faqs: [
      {
        question: "Is Magic Room better than Interior AI?",
        answer:
          "They suit different users. Interior AI is a subscription from $29 a month (billed yearly) with high monthly volumes and extras like walkthrough videos, which fits professionals. Magic Room is pay-once credits from €9.99 that never expire, uses Google Gemini and OpenAI multimodal models that keep your room's layout, and never stores your photos, which fits homeowners redesigning a few rooms.",
      },
      {
        question: "Does Interior AI keep your uploaded photos?",
        answer:
          "Yes, it stores them: its pricing page says it does not train on your photos and that your photos and renders are only accessible by you (interiorai.com/pricing, as of November 2026). Magic Room keeps no copy at all: photos are processed in memory and discarded after the design is generated.",
      },
      {
        question:
          "How does Magic Room handle image quality compared to Interior AI?",
        answer:
          "Both tools accept standard room photographs. Magic Room uses multimodal Google Gemini and OpenAI image models, which read your photo and your instruction together. The practical difference is most visible in how well room features — flooring, walls, windows — are preserved in the redesigned output.",
      },
    ],
    keywords: [
      "interior ai alternative",
      "interiorai alternative",
      "ai room redesign tool",
      "better interior ai",
    ],
    alternativesRow: {
      order: 2,
      model: 'Flux on the Pro plan, "Hyper Realism" on higher plans',
      bestFor:
        "Browsing an established catalogue of generated examples for inspiration",
    },
  },
  {
    slug: "genroom",
    name: "GenRoom",
    metaDescription:
      "GenRoom and Magic Room both sell one-time credit packs. GenRoom credits expire after 180 days and its images are kept; Magic Room credits never expire and no photo is stored.",
    website: "genroom.io",
    description:
      "GenRoom is an AI design tool for interiors, facades and yards. Beyond redesigning a room photo it edits results with words and a brush, builds rooms from a floor plan and makes 3D walkthroughs (genroom.io/pricing, as of December 2026). Like Magic Room it sells one-time credit packs instead of a subscription.",
    pros: [
      "Wider toolset: facade and yard design, rooms from a floor plan, edits with a brush and a 3D walkthrough",
      "Failed generations return their credits, and a pack with no credits used is refunded within 14 days",
      "Lower price per design on the largest pack ($0.27 on Pro, genroom.io/pricing, as of December 2026)",
    ],
    cons: [
      "Purchased credits expire 180 days after purchase (genroom.io/pricing, as of December 2026)",
      "Uploaded and generated images are kept on its servers; on accounts that bought credits they stay for as long as the account exists (genroom.io/privacy, as of December 2026)",
      "Private designs are included only on the Pro pack; the cheaper packs do not list them (genroom.io/pricing, as of December 2026)",
    ],
    pricing:
      "GenRoom sells three one-time packs: Start $9.99 for 36 credits, Basic $19.99 for 100 and Pro $39.99 for 300. A design or an edit costs 2 credits, so $0.56, $0.40 and $0.27 per design. Credits last 180 days. New accounts get 6 credits (genroom.io/pricing, as of December 2026).",
    pricingModel: {
      kind: "one-time",
      billing:
        "One-time credit packs, not a subscription: $9.99 for 36 credits, $19.99 for 100, $39.99 for 300. A design, an edit or a top view costs 2 credits; a 3D walkthrough costs 36 (genroom.io/pricing, as of December 2026).",
      freeTier:
        "6 credits at sign-up, enough for 3 designs (genroom.io/pricing, as of December 2026).",
      creditsExpire:
        "Yes. Purchased credits stay on the balance for 180 days (genroom.io/pricing, as of December 2026).",
      commercialRights:
        "Generated images belong to the user and may be used for any purpose, including commercial (genroom.io/terms, as of December 2026).",
      ifYouStopPaying:
        "Nothing recurs. Credits left after 180 days expire, and expired credits are not refunded (genroom.io/refund, as of December 2026).",
      officialPricingUrl: "https://genroom.io/pricing",
    },
    imageStorage:
      "Uploaded and generated images are kept; on accounts with at least one purchase for as long as the account exists, on accounts without a purchase they may be deleted after 30 days (genroom.io/privacy, as of December 2026)",
    aiModel: "Not named on genroom.io (as of December 2026)",
    whySwitch: [
      "GenRoom credits expire after 180 days, while Magic Room credits never expire, so a pack bought for one project is still there for the next",
      "GenRoom keeps uploaded and generated images on its servers; Magic Room keeps nothing, so a photo of your home or of a client's listing is not stored anywhere",
      "You only want to see one room in a new style, and do not need floor plans, facades, yards or 3D walkthroughs",
    ],
    migration:
      "There is nothing to export: both tools start from a photo you already have. Your GenRoom designs stay in your GenRoom account while it exists. Magic Room's free credit lets you run one of the same photos through before you spend anything, then compare the two results side by side. If you rely on GenRoom's brush edits, floor-plan rooms or 3D walkthroughs, keep it for those, because Magic Room makes one redesign per run and has no editing studio.",
    magicRoomAdvantages: [
      "Magic Room credits never expire; GenRoom's expire 180 days after purchase",
      "Magic Room does not save uploaded room photos or generated images; GenRoom keeps them in your account",
      "Magic Room shows what each run costs before you start: Quick is 1 credit, Pro 2 and Ultra 3, from €0.25 to €0.50 per Quick design depending on the pack",
      "Every design carries full commercial rights, the free credit included",
    ],
    faqs: [
      {
        question: "Is Magic Room a good GenRoom alternative?",
        answer:
          "It is if you want one redesign of one room photo, with credits that never expire and no stored photos. GenRoom does more: it edits results with a brush, builds rooms from a floor plan, designs facades and yards and makes 3D walkthroughs (genroom.io/pricing, as of December 2026). Magic Room does none of that, so keep GenRoom if you need those tools.",
      },
      {
        question: "Which is cheaper, GenRoom or Magic Room?",
        answer:
          "They are close. GenRoom's packs work out to $0.56, $0.40 and $0.27 per design (genroom.io/pricing, as of December 2026). Magic Room's Quick quality costs 1 credit: about €0.50, €0.33 and €0.25 across its three packs, and Pro and Ultra cost 2 and 3 credits. GenRoom charges 2 credits for every design, so its price does not change with quality. Magic Room's credits never expire; GenRoom's last 180 days.",
      },
      {
        question: "Does GenRoom keep your photos?",
        answer:
          "Yes. Its privacy policy says uploaded and generated images are stored: for as long as the account exists once you have bought credits, and possibly deleted after 30 days on accounts that never bought any (genroom.io/privacy, as of December 2026). Magic Room keeps no copy: photos are processed in memory and discarded once the design is generated.",
      },
      {
        question: "Do GenRoom credits expire?",
        answer:
          "Yes, 180 days after purchase, and expired credits are not refunded (genroom.io/pricing and genroom.io/refund, as of December 2026). Magic Room credits never expire.",
      },
    ],
    keywords: [
      "genroom alternative",
      "genroom alternatives",
      "genroom vs magic room",
      "one-time credit ai interior design",
    ],
    alternativesRow: {
      order: 5,
      model:
        "Not named on genroom.io; brush edits, floor-plan rooms and 3D walkthroughs",
      bestFor:
        "Projects that need facade, yard or floor-plan design and edits on top of the redesign",
    },
  },
];

export type IPricingComparisonRow = Pick<ICompetitorData, "slug" | "name"> &
  Pick<IPricingModel, "kind" | "billing" | "creditsExpire">;

export const PRICING_COMPARISON: IPricingComparisonRow[] = COMPETITORS.map(
  ({ slug, name, pricingModel: { kind, billing, creditsExpire } }) => ({
    slug,
    name,
    kind,
    billing,
    creditsExpire,
  }),
);

export function getCompetitorBySlug(slug: string): ICompetitorData | undefined {
  return COMPETITORS.find((c) => c.slug === slug);
}

export function getAllCompetitorSlugs(): string[] {
  return COMPETITORS.map((c) => c.slug);
}

export const VS_SLUGS: string[] = getAllCompetitorSlugs().filter(
  (slug) => !isPrunedPath(`/vs/${slug}`),
);

export function hasVsPage(slug: string): boolean {
  return VS_SLUGS.includes(slug);
}
