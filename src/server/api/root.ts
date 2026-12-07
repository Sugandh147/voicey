import { router } from "../trpc";
import { ttsRouter } from "./routers/tts";
import { voicesRouter } from "./routers/voices";
import { billingRouter } from "./routers/billing";
import { translationRouter } from "./routers/translation";

// Root tRPC router combining all backend API modules
export const appRouter = router({
  tts: ttsRouter,                 // Speech synthesis & generation history
  voices: voicesRouter,           // System voices & custom voice cloning
  billing: billingRouter,         // Plan limits & Pro upgrade checkout
  translation: translationRouter, // Multilingual text translation & speech playback
});

export type AppRouter = typeof appRouter;
