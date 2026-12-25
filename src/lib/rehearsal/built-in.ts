/**
 * The change rehearsal without AI: fixed rules that check what a draft leaves
 * unsaid and which lines often lose people. The same draft always gives the
 * same answer. Pure functions.
 */
import { CONCERNS, type Concern, type ConcernGuess, type Guesses, type RiskyLine } from "./concerns";

export const MAX_LINES = 10;
const LONG_SENTENCE = 32;

type Topic = {
  /** Words that suggest the draft already speaks to this. */
  covered: RegExp;
  said: string;
  unsaid: string;
  questions: string[];
  /** Added to the rewrite for the writer to fill in when it is unsaid. */
  prompt: string;
};

const TOPICS: Record<Concern, Topic> = {
  why: {
    covered: /\b(because|so that|the reason|reasons? (?:for|why)|why we|why this)\b/i,
    said: "The draft gives a reason. People may still ask whether it is the whole reason, and what it means for their own work.",
    unsaid: "The draft doesn't clearly say why this is happening. People may fill the gap with their own reasons, and those are often worse than the real one.",
    questions: ["Why are we doing this, and why now?", "What will be different for me and my team?"],
    prompt: "Why we are doing this: [the real reason, in one or two plain sentences].",
  },
  belief: {
    covered: /\b(you (?:told|said|asked)|your feedback|we (?:heard|listened|asked)|easier for you|help you|means for you|less time (?:on|spent))\b/i,
    said: "The draft links the change to what people said or need. People may look for proof that it will turn out that way.",
    unsaid: "The draft doesn't say how this makes things better for the people reading it, or whether anyone asked them. Some may decide it is being done to them.",
    questions: ["Did anyone ask the people who do this work?", "How is this better than what we have now?"],
    prompt: "What gets better for you: [one or two real examples from people's daily work].",
  },
  support: {
    covered: /\b(training|practi[cs]e|walk-?through|guides?|drop-in|help desk|someone (?:on|in) (?:each|every)|session)\b/i,
    said: "The draft mentions help. People may want to know when it happens and who to go to when they get stuck.",
    unsaid: "The draft doesn't say how people will learn the new way. Some may worry about getting it wrong in front of others.",
    questions: ["When will I be shown how to do this?", "Who do I ask when I get stuck?"],
    prompt: "How you'll get help: [what training, when, and who to ask].",
  },
  leadership: {
    covered: /\b(I (?:will|have|decided|know|want)|I'll|we don't (?:yet )?know|still (?:working|deciding)|not (?:yet )?decided|we decided|the leadership team (?:has )?decided)\b/i,
    said: "The draft shows someone standing behind the decision. People may watch for whether leaders stay involved after the announcement.",
    unsaid: "The draft doesn't say who made the decision or what is still unknown. It may read as if nobody wants to own it.",
    questions: ["Who decided this, and can I talk to them?", "What don't you know yet?"],
    prompt: "Who decided, and what we don't know yet: [name the person, and one thing that is still open].",
  },
  capacity: {
    covered: /\b(make time|time (?:set aside|in (?:the|your) (?:rota|schedule|day))|paid time|instead of|will (?:stop|pause)|we(?:'re| are) (?:stopping|pausing)|cover for|extra (?:cover|people|hands))\b/i,
    said: "The draft says something about time or workload. People may test it against how busy they are this week.",
    unsaid: "The draft doesn't say where the time will come from. People who are already stretched may hear this as extra work.",
    questions: ["When am I meant to fit this in?", "What can we stop doing to make room?"],
    prompt: "Making time for this: [what will pause, or what cover there will be, while people learn].",
  },
};

/** `instead` replaces the whole sentence in the rewrite, when no swap of words would mend it. */
type Rule = { find: RegExp; why: string; concerns: Concern[]; suggestion: string; instead?: string };

const RULES: Rule[] = [
  {
    find: /\b(effective immediately|with immediate effect|starting (?:today|now)|as of today)\b/i,
    why: "No time to prepare. People may feel the decision was kept from them.",
    concerns: ["capacity", "leadership"],
    suggestion: "Give the date and say what happens before it. If it really is immediate, say why.",
  },
  {
    find: /\b(it has been decided|(?:a|the) decision has been (?:made|taken)|management has decided)\b/i,
    why: "Nobody owns the decision in this line.",
    concerns: ["leadership"],
    suggestion: "Say who decided, by name or role.",
  },
  {
    find: /\b(seamless(?:ly)?|minimal (?:impact|disruption)|no (?:impact|disruption)|business as usual|(?:quick|simple|easy) (?:change|switch|transition)|painless)\b/i,
    why: "This promises an easy ride. If the first week is bumpy, people may trust the next message less.",
    concerns: ["belief", "capacity"],
    suggestion: "Say what will be harder at first and for how long.",
    instead: "[What will be harder at first, and for how long.]",
  },
  {
    find: /\b(efficienc(?:y|ies)|streamlin(?:e|es|ed|ing)|right-?siz(?:e|ing)|do(?:ing)? more with less|cost savings?|headcount)\b/i,
    why: "Many people read this as a hint about job cuts.",
    concerns: ["why", "belief"],
    suggestion: "Say plainly what will get quicker or simpler. If jobs aren't affected, say so; if they might be, say when people will know.",
    instead: "[What will get quicker or simpler, and whether any jobs are affected.]",
  },
  {
    find: /\b(mandatory|(?:is|are|will be) required to|(?:is|are|will be) expected to|must (?:be )?\w+|no exceptions|non-negotiable|failure to)\b/i,
    why: "This reads as an order, with no sign of help or time to do it.",
    concerns: ["support", "capacity"],
    suggestion: "Say what you need people to do, by when, and when they'll be given the time to do it.",
  },
  {
    find: /\b(excited|thrilled|delighted|pleased) to (?:announce|share|introduce)\b/i,
    why: "The writer is excited; the reader hasn't heard the news yet. It can sound out of touch.",
    concerns: ["belief"],
    suggestion: "Start with the news and what it means for the reader.",
  },
  {
    find: /\b(in due course|(?:more|further) (?:details?|information|updates?) (?:will |to )?(?:follow|be shared|come)|will be communicated|stay tuned)\b/i,
    why: "An open-ended promise. People may guess while they wait.",
    concerns: ["support", "leadership"],
    suggestion: "Give a date for the next update, even if there may be little to add.",
  },
  {
    find: /\b(resistance|resistant|resistors?|get on board|embrace (?:the |this )?change|change is (?:hard|never easy))\b/i,
    why: "This can sound like blaming people for having doubts.",
    concerns: ["belief", "leadership"],
    suggestion: "Say you expect questions, and where to ask them.",
  },
  {
    find: /\b(leverag(?:e|es|ing)|synerg(?:y|ies)|best-in-class|world-class|paradigm|transformation(?:al)? journey|utili[sz](?:e|es|ing)|operational excellence|future-proof|key stakeholders|value-add(?:ed)?)\b/i,
    why: "Business language. People may miss the point, or think something is being hidden.",
    concerns: ["why"],
    suggestion: "Use the words you would use when talking to one person.",
  },
];

/** The draft's sentences, each exactly as written. */
export function sentences(draft: string): string[] {
  return draft
    .split(/\n+/)
    .flatMap((line) => line.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => /\p{L}/u.test(s));
}

export function riskyLines(draft: string): RiskyLine[] {
  const out: RiskyLine[] = [];
  for (const quote of new Set(sentences(draft))) {
    const hits = RULES.filter((r) => r.find.test(quote));
    if (hits.length) {
      out.push({
        quote,
        why: hits.map((h) => h.why).join(" "),
        concerns: CONCERNS.filter((c) => hits.some((h) => h.concerns.includes(c))),
        suggestion: hits.map((h) => h.suggestion).join(" "),
      });
    } else if (quote.split(/\s+/).length > LONG_SENTENCE) {
      out.push({ quote, why: "A long sentence. People skimming may miss what matters in it.", concerns: ["why"], suggestion: "Split it in two." });
    }
  }
  return out.slice(0, MAX_LINES);
}

/** Straight swaps that keep the meaning. Facts the draft doesn't give become [prompts]. */
const SWAPS: [RegExp, string][] = [
  [/\bit has been decided to\b/gi, "[name] has decided to"],
  [/\bit has been decided that\b/gi, "[name] has decided that"],
  [/\b(?:effective immediately|with immediate effect)\b/gi, "from [date]"],
  [/\b(?:more|further) (?:details|information|updates) (?:will|to) follow(?: in due course| soon| shortly)?/gi, "We will share the next update on [date]"],
  [/\bin due course\b/gi, "by [date]"],
  [/\butili[sz]e\b/gi, "use"],
  [/\bleverage\b/gi, "use"],
  [/\bgoing forward\b/gi, "from now on"],
  [/\bin order to\b/gi, "to"],
  [/\bprior to\b/gi, "before"],
  [/\bare required to\b/gi, "need to"],
  [/\bis required to\b/gi, "needs to"],
];
const EXCITED = /\bWe(?:'re| are) (?:very |really )?(?:excited|thrilled|delighted|pleased) to (?:announce|share) that (\S)/gi;

/** Whether the draft speaks to a concern. Lines with a [prompt] still to fill in don't count. */
const speaksTo = (draft: string, c: Concern) =>
  TOPICS[c].covered.test(
    draft
      .split("\n")
      .filter((line) => !/\[[^\]]+\]/.test(line) || !line.trimStart().startsWith("- "))
      .join("\n")
      .replace(/\[[^\]]+\]/g, ""),
  );

export function builtInRewrite(draft: string): string {
  let text = draft.replace(EXCITED, (_, first: string) => first.toUpperCase());
  for (const sentence of sentences(text)) {
    const instead = RULES.find((r) => r.instead && r.find.test(sentence))?.instead;
    // A sentence that also carries other news is left for the writer to mend.
    if (instead && !/\b(?:decided|mov(?:e|es|ing) to|(?:on|from|by) \w+day)\b|\d/i.test(sentence)) text = text.replace(sentence, () => instead);
  }
  for (const [find, swap] of SWAPS) {
    text = text.replace(find, (match: string, ...rest: unknown[]) => {
      // The offset is the second-last argument; there are no named groups.
      const at = rest[rest.length - 2] as number;
      const startsSentence = at === 0 || /(?:^|[.!?]\s+|\n)$/.test(text.slice(0, at));
      return startsSentence ? swap.charAt(0).toUpperCase() + swap.slice(1) : swap;
    });
  }
  // A prompt already in the draft from an earlier rewrite isn't added twice.
  const missing = CONCERNS.filter((c) => !speaksTo(draft, c) && !draft.includes(TOPICS[c].prompt)).map((c) => TOPICS[c].prompt);
  return missing.length ? `${text}\n\nBefore you send this, fill in and move into place:\n${missing.map((m) => `- ${m}`).join("\n")}` : text;
}

export function builtInGuesses(draft: string): Guesses {
  const concerns = Object.fromEntries(
    CONCERNS.map((c): [Concern, ConcernGuess] => {
      const t = TOPICS[c];
      return [c, { reaction: speaksTo(draft, c) ? t.said : t.unsaid, questions: t.questions }];
    }),
  ) as Record<Concern, ConcernGuess>;
  return { concerns, lines: riskyLines(draft), rewrite: builtInRewrite(draft) };
}
