import { FREE_SIGNUP_CREDITS, QUALITY_OPTIONS } from "@/lib/constants";
import { isGuestDesignOffered } from "@/lib/guest-design-config";

const FREE_ANSWER = isGuestDesignOffered()
  ? `Yes. You can try one ${QUALITY_OPTIONS.standard.name} design on your own room photo without an account (the number of free guest designs is limited each day). Sign up free to download it, and a new account gets ${FREE_SIGNUP_CREDITS} credit for another ${QUALITY_OPTIONS.standard.name} design.`
  : `Yes. Every new account receives ${FREE_SIGNUP_CREDITS} free credit on signup so you can try the AI before purchasing.`;

export type HomeFaqItem = {
  question: string;
  answer: string;
};

export const HOME_FAQ: HomeFaqItem[] = [
  {
    question: "What is Magic Room?",
    answer:
      "Magic Room is an AI interior design tool that transforms any room from a single photo. Upload a picture of your room, pick a design style, and the AI generates a redesigned version of that room in 30–60 seconds (about 2 minutes on Ultra quality). Magic Room uses Google Gemini and OpenAI image models and does not save your photo: it is processed in memory and sent through OpenRouter to the image model. Pricing starts at €9.99 for 20 credits, with no subscription and commercial rights included.",
  },
  {
    question: "How does Magic Room work?",
    answer:
      "Magic Room uses Google Gemini and OpenAI image models via OpenRouter to analyze your uploaded room photo and generate professional interior design variations. The photo goes to the model with your room type and style, so the design starts from your own room, though exact layout is not guaranteed. Each generation takes 30-60 seconds (about 2 minutes on Ultra) and produces a redesigned image you can compare with your original photo.",
  },
  {
    question: "Is it free to use?",
    answer: `${FREE_ANSWER} Additional credits start at €9.99 for 20 credits (roughly €0.50 per Quick design). Credits never expire, so you can use them at your own pace with no subscription required.`,
  },
  {
    question: "What happens to my photos?",
    answer:
      "Magic Room does not save your photo: there is no storage bucket and no image column in our database. The photo is sent as base64 data through OpenRouter to a Google or OpenAI image model, which makes the design under that provider's terms, and it is held only in memory while the design is made.",
  },
  {
    question: "Can I use the designs for commercial projects?",
    answer:
      "Yes, you own full commercial rights to every design you generate, including the one from your free credit. Common commercial uses include real estate listing photos, interior design client presentations, Airbnb listing imagery, and renovation planning decks.",
  },
  {
    question: "How long does it take?",
    answer:
      "Most generations complete in 30-60 seconds (about 2 minutes on Ultra quality). Each run produces one redesign powered by Google Gemini or OpenAI image models, and you can run it again with another style or a note to explore other interpretations — no waiting, no polling, results appear as soon as processing finishes.",
  },
  {
    question: "What AI model does Magic Room use?",
    answer:
      "Magic Room uses Google Gemini multimodal AI for Quick and Pro designs and OpenAI's GPT image model for Ultra, accessed via the OpenRouter API. The model processes both your room image and your text prompt simultaneously, allowing it to understand spatial context, maintain the room's structure, and apply design styles accurately without distorting walls, windows, or furniture placement.",
  },
  {
    question: "How is Magic Room different from RoomGPT?",
    answer:
      "Both sell one-time credits that never expire (roomgpt.io/fulfillment, checked December 2026). Magic Room lists its prices up front, from €9.99 for 20 credits, and names the Google Gemini and OpenAI models behind its three quality tiers. Magic Room does not save your photo, while roomgpt.io has no privacy policy page (checked December 2026). All 14 design themes are available on every plan with no upsells.",
  },
  {
    question: "Can I use Magic Room for real estate virtual staging?",
    answer:
      "Yes. Real estate agents and property managers use Magic Room to virtually stage empty or outdated rooms for listing photos. At under €1 per room, it costs a fraction of traditional virtual staging services that charge €75-150 per room. Results are ready in under a minute and you retain full commercial rights to use them in listings.",
  },
  {
    question: "How many design styles does Magic Room offer?",
    answer:
      "Magic Room offers 14 design styles: Modern, Minimalist, Scandinavian, Industrial, Tropical, Bohemian, Vintage, Luxury, Japandi, Art Deco, Coastal, Farmhouse, Mediterranean, and Transitional. Each style can be applied across 14 room types — living room, bedroom, kitchen, bathroom, dining room, home office, and more — for 196 possible combinations.",
  },
];
