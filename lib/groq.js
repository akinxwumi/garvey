import { GROQ_MODEL, GROQ_ENDPOINT, WORDS_PER_BATCH, MAX_COMPLETION_TOKENS } from "./constants.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Groq's 429 body includes a human-readable hint like "Please try again in 2.31s." — prefer that
// exact wait over a guess, since on-demand tier TPM limits reset on a rolling window.
function parseRetryDelayMs(errorText) {
  const match = errorText.match(/try again in ([\d.]+)s/i);
  if (match) return Math.ceil(parseFloat(match[1]) * 1000) + 250;
  return null;
}

const GOOD_EXAMPLES = [
  "malleable", "sagacious", "cajole", "galvanize", "reprehensible", "delectable",
  "antiquated", "prodigious", "melancholy", "ascertain", "perpetuate", "propensity", "cataclysmic",
];
const BAD_EXAMPLES = ["susurrus", "wheedle", "gossamer", "zephyr", "callipygian", "defenestration", "apothegm"];

function buildPrompt(recentWords, language) {
  const steer =
    recentWords.length > 0
      ? `Avoid these already-added words if possible (do not treat this as exhaustive, just a light steer): ${recentWords.join(", ")}.`
      : "";

  const isEnglish = language.trim().toLowerCase() === "english";
  const calibration = isEnglish
    ? `Calibration — GOOD examples (use these as your bar): ${GOOD_EXAMPLES.join(", ")}. ` +
      `BAD examples (too literary/poetic/archaic — do NOT generate words like these): ${BAD_EXAMPLES.join(", ")}.`
    : "Apply the same calibration principle in this language: common textbook/exam-level " +
      "vocabulary a well-read adult recognizes instantly, not literary or poetic words that " +
      "mostly appear in novels or poetry.";

  return [
    {
      role: "system",
      content:
        `You generate ${language} vocabulary word banks for a tool that keeps elevated words a ` +
        "fluent adult speaker already roughly knows 'warm' in active memory — like a chess player " +
        "revisiting an opening repertoire. The target word is one a well-read adult has " +
        "definitely encountered before (in books, news, essays, conversation) and would " +
        "recognize instantly, but doesn't use actively in daily speech — think SAT/GRE-level " +
        "vocabulary. Do NOT pick literary, poetic, or archaic words that mainly show up in " +
        "19th-century novels or poetry and that most adults would need a dictionary for — those " +
        "are too obscure for this tool's purpose, even though they sound 'elevated'.",
    },
    {
      role: "user",
      content:
        `Return a JSON object of the form {"words": [...]} with exactly ${WORDS_PER_BATCH} entries, ` +
        `all in ${language}. Each entry must be an object with keys: "word" (string, in ${language}), ` +
        `"pos" (a short part-of-speech abbreviation conventional for ${language}), "definition" (a ` +
        `one-line, concise definition written in ${language}), and "register" (one of "formal", ` +
        `"vivid", "persuasive" — pick whichever fits best). ${calibration} ${steer} Respond with JSON only.`,
    },
  ];
}

export async function requestWordBatch(apiKey, recentWords, language = "English", { maxRetries = 5 } = {}) {
  if (!apiKey) {
    throw new Error("Missing Groq API key");
  }

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: buildPrompt(recentWords, language),
        response_format: { type: "json_object" },
        temperature: 0.7,
        max_tokens: MAX_COMPLETION_TOKENS,
      }),
    });

    if (response.status === 429) {
      const text = await response.text().catch(() => "");
      if (attempt >= maxRetries) {
        throw new Error(`Groq rate limit exceeded after ${maxRetries} retries: ${text}`);
      }
      const waitMs = parseRetryDelayMs(text) ?? 2000 * (attempt + 1);
      console.warn(
        `Garvey: Groq rate-limited, waiting ${waitMs}ms before retry (attempt ${attempt + 1}/${maxRetries})`
      );
      await sleep(waitMs);
      continue;
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Groq request failed: ${response.status} ${text}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Groq response missing message content");
    }

    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error("Groq response was not valid JSON");
    }

    const words = Array.isArray(parsed?.words) ? parsed.words : [];
    return words.filter(
      (entry) =>
        entry &&
        typeof entry.word === "string" &&
        typeof entry.pos === "string" &&
        typeof entry.definition === "string" &&
        typeof entry.register === "string"
    );
  }
}
