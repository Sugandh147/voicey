/**
 * Client-side script style rewriter for transforming text across four delivery tones:
 * podcast, cinematic, documentary, and conversational.
 */
export type VoiceTone = "podcast" | "cinematic" | "documentary" | "conversational";

const TONE_VOCABULARY: Record<VoiceTone, Array<[RegExp, string]>> = {
  cinematic: [
    [/\bvoice\b/gi, "resonating voice"],
    [/\btext\b/gi, "chronicle"],
    [/\bgood\b/gi, "extraordinary"],
    [/\bgreat\b/gi, "monumental"],
    [/\bbad\b/gi, "catastrophic"],
    [/\bhappy\b/gi, "triumphant"],
    [/\bsad\b/gi, "heartbreaking"],
    [/\bbig\b/gi, "colossal"],
    [/\bsmall\b/gi, "fragile"],
    [/\bnew\b/gi, "unprecedented"],
    [/\bold\b/gi, "ancient"],
    [/\bfast\b/gi, "relentless"],
    [/\bchange\b/gi, "transform"],
    [/\bstart\b/gi, "awaken"],
    [/\bbegin\b/gi, "ignite"],
    [/\bend\b/gi, "final reckoning"],
    [/\bworld\b/gi, "entire world"],
    [/\bstory\b/gi, "saga"],
    [/\bproblem\b/gi, "crisis"],
    [/\bidea\b/gi, "vision"],
    [/\bfuture\b/gi, "destiny"],
    [/\bimportant\b/gi, "pivotal"],
    [/\bmake\b/gi, "forge"],
    [/\bcreate\b/gi, "forge"],
    [/\bgenerate\b/gi, "bring to life"],
    [/\bspeech\b/gi, "declaration"],
    [/\baudio\b/gi, "sonic wave"],
    [/\btesting\b/gi, "stepping into the unknown"],
    [/\bhello\b/gi, "listen closely"],
    [/\bhi\b/gi, "listen closely"],
    [/\bdon't\b/gi, "do not"],
    [/\bcan't\b/gi, "cannot"],
    [/\bwon't\b/gi, "will not"],
    [/\bit's\b/gi, "it is"],
    [/\bwe're\b/gi, "we are"],
    [/\byou're\b/gi, "you are"],
    [/\bthey're\b/gi, "they are"],
    [/\bi'm\b/gi, "I am"],
  ],
  podcast: [
    [/\bhello\b/gi, "hey everyone"],
    [/\bhi\b/gi, "hey there"],
    [/\btherefore\b/gi, "so basically"],
    [/\bhowever\b/gi, "but here is the thing"],
    [/\bfurthermore\b/gi, "plus"],
    [/\badditionally\b/gi, "and on top of that"],
    [/\bin conclusion\b/gi, "at the end of the day"],
    [/\bfor example\b/gi, "like"],
    [/\bvery\b/gi, "super"],
    [/\bgood\b/gi, "awesome"],
    [/\bbad\b/gi, "rough"],
    [/\bhappy\b/gi, "stoked"],
    [/\bsad\b/gi, "bummed out"],
    [/\bimportant\b/gi, "a game-changer"],
    [/\bgenerate\b/gi, "spin up"],
    [/\baudio\b/gi, "sound clip"],
    [/\btesting\b/gi, "checking out"],
    [/\bspeech\b/gi, "chat"],
    [/\bdo not\b/gi, "don't"],
    [/\bcannot\b/gi, "can't"],
    [/\bwill not\b/gi, "won't"],
    [/\bit is\b/gi, "it's"],
    [/\bwe are\b/gi, "we're"],
    [/\byou are\b/gi, "you're"],
    [/\bthey are\b/gi, "they're"],
    [/\bi am\b/gi, "I'm"],
  ],
  documentary: [
    [/\bhey everyone\b/gi, "across modern history"],
    [/\bhey there\b/gi, "observe closely"],
    [/\bhello\b/gi, "consider this"],
    [/\bhi\b/gi, "consider this"],
    [/\bawesome\b/gi, "remarkable"],
    [/\bsuper\b/gi, "notably"],
    [/\breally\b/gi, "significantly"],
    [/\ba lot of\b/gi, "a substantial number of"],
    [/\bgood\b/gi, "notable"],
    [/\bbad\b/gi, "adverse"],
    [/\bhappy\b/gi, "favorable"],
    [/\bsad\b/gi, "somber"],
    [/\bstuff\b/gi, "elements"],
    [/\bthings\b/gi, "factors"],
    [/\bget\b/gi, "acquire"],
    [/\bshow\b/gi, "demonstrate"],
    [/\bfind out\b/gi, "uncover"],
    [/\bgenerate\b/gi, "synthesize"],
    [/\btesting\b/gi, "evaluating"],
    [/\baudio\b/gi, "acoustic signal"],
    [/\bspeech\b/gi, "spoken narration"],
    [/\bdon't\b/gi, "do not"],
    [/\bcan't\b/gi, "cannot"],
    [/\bwon't\b/gi, "will not"],
    [/\bit's\b/gi, "it is"],
    [/\bwe're\b/gi, "we are"],
    [/\byou're\b/gi, "you are"],
    [/\bthey're\b/gi, "they are"],
    [/\bi'm\b/gi, "I am"],
  ],
  conversational: [
    [/\bfurthermore\b/gi, "also"],
    [/\bmoreover\b/gi, "plus"],
    [/\bhowever\b/gi, "though"],
    [/\btherefore\b/gi, "so"],
    [/\bconsequently\b/gi, "because of that"],
    [/\butilize\b/gi, "use"],
    [/\bcommence\b/gi, "start"],
    [/\bterminate\b/gi, "stop"],
    [/\bpurchase\b/gi, "buy"],
    [/\bassist\b/gi, "help"],
    [/\bapproximately\b/gi, "around"],
    [/\brequire\b/gi, "need"],
    [/\bobtain\b/gi, "get"],
    [/\bdemonstrate\b/gi, "show"],
    [/\bgenerate\b/gi, "make"],
    [/\bsynthesize\b/gi, "create"],
    [/\bdo not\b/gi, "don't"],
    [/\bcannot\b/gi, "can't"],
    [/\bwill not\b/gi, "won't"],
    [/\bit is\b/gi, "it's"],
    [/\bwe are\b/gi, "we're"],
    [/\byou are\b/gi, "you're"],
    [/\bthey are\b/gi, "they're"],
    [/\bi am\b/gi, "I'm"],
  ],
};

const KNOWN_PREFIXES = [
  /^Welcome back to the show!\s*/i,
  /^In a world where every moment counts\.\.\.\s*/i,
  /^Let us take a closer look\.\s*/i,
  /^Honestly,\s*/i,
];

const KNOWN_SUFFIXES = [
  /\s*Let's dive right in!$/i,
  /\s*This changes everything\.$/i,
  /\s*The evidence speaks for itself\.$/i,
  /\s*Pretty neat, right\?$/i,
];

function stripExistingFraming(text: string): string {
  let result = text.trim();
  for (const prefix of KNOWN_PREFIXES) {
    result = result.replace(prefix, "");
  }
  for (const suffix of KNOWN_SUFFIXES) {
    result = result.replace(suffix, "");
  }
  // Normalize cinematic ellipsis pauses back to clean punctuation when switching tones
  result = result.replace(/\.{3}\s*$/g, ".").replace(/\.{3}\s+/g, ", ");
  return result.trim();
}

function preserveCaseReplace(text: string, pattern: RegExp, replacement: string): string {
  return text.replace(pattern, (match) => {
    if (match === match.toUpperCase() && match.length > 1) {
      return replacement.toUpperCase();
    }
    if (match[0] === match[0].toUpperCase()) {
      return replacement[0].toUpperCase() + replacement.slice(1);
    }
    return replacement;
  });
}

function ensureSentenceCase(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned[0].toUpperCase() + cleaned.slice(1);
}

export function rewriteTextForTone(text: string, tone: string): string {
  const normalizedTone = (tone.toLowerCase() as VoiceTone) || "podcast";
  const baseText = stripExistingFraming(text);
  if (!baseText) return "";

  let rewritten = baseText;
  const rules = TONE_VOCABULARY[normalizedTone] || TONE_VOCABULARY.podcast;
  for (const [pattern, replacement] of rules) {
    rewritten = preserveCaseReplace(rewritten, pattern, replacement);
  }

  rewritten = ensureSentenceCase(rewritten);

  if (normalizedTone === "cinematic") {
    // Add dramatic pauses and epic trailer cadence
    rewritten = rewritten
      .replace(/,\s+/g, "... ")
      .replace(/\.\s+/g, "... ")
      .replace(/[.!?]+$/, "");
    return `In a world where every moment counts... ${rewritten}... This changes everything.`;
  }

  if (normalizedTone === "podcast") {
    if (!/[!?]$/.test(rewritten)) {
      rewritten = rewritten.replace(/\.$/, "") + "!";
    }
    return `Welcome back to the show! ${rewritten} Let's dive right in!`;
  }

  if (normalizedTone === "documentary") {
    rewritten = rewritten.replace(/!+/g, ".");
    if (!/[.?]$/.test(rewritten)) {
      rewritten += ".";
    }
    return `Let us take a closer look. ${rewritten} The evidence speaks for itself.`;
  }

  // conversational
  if (!/[.!?]$/.test(rewritten)) {
    rewritten += ".";
  }
  return `Honestly, ${rewritten[0].toLowerCase()}${rewritten.slice(1)} Pretty neat, right?`;
}
