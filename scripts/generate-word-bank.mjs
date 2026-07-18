// One-time, offline batch generator for the bundled words.<lang>.json files — NOT part of the
// shipped extension.
//
// Usage:
//   GROQ_API_KEY=gsk_... node scripts/generate-word-bank.mjs
//   GROQ_API_KEY=gsk_... node scripts/generate-word-bank.mjs --language=fr --count=200 --delay=30
//
// `--language` is a code from lib/constants.js's WORD_LANGUAGES (currently "en" or "fr") — add an
// entry there for another language. `--delay` (seconds, default 20) is a pause between batches —
// on top of lib/groq.js's reactive retry-on-429, this proactively avoids tripping Groq's
// tokens-per-minute limit in the first place by giving the rolling window time to reset between
// calls, rather than repeatedly hitting it and backing off. Calls Groq repeatedly (batches of
// WORDS_PER_BATCH words each), deduping client-side, until the target word count is reached,
// writing progress to that language's words.<code>.json after every batch (safe to Ctrl+C and
// resume later). The running extension never calls Groq — it only ever reads whichever
// words.<code>.json file is currently selected (or one you hand-edit yourself).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requestWordBatch } from "../lib/groq.js";
import { dedupeAndAppend } from "../lib/wordSelect.js";
import { TARGET_WORD_COUNT, RECENT_STEER_COUNT, WORD_LANGUAGES, DEFAULT_LANGUAGE_CODE } from "../lib/constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DELAY_SECONDS = 20;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const args = { languageCode: DEFAULT_LANGUAGE_CODE, count: TARGET_WORD_COUNT, delaySeconds: DEFAULT_DELAY_SECONDS };
  for (const arg of argv) {
    const [key, value] = arg.replace(/^--/, "").split("=");
    if (key === "language" && value) args.languageCode = value;
    if (key === "count" && value) args.count = Number(value);
    if (key === "delay" && value) args.delaySeconds = Number(value);
  }
  return args;
}

async function loadExisting(outputPath) {
  try {
    const raw = await readFile(outputPath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function main() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error("Set GROQ_API_KEY in your environment before running this script.");
    process.exit(1);
  }

  const { languageCode, count, delaySeconds } = parseArgs(process.argv.slice(2));
  const language = WORD_LANGUAGES.find((l) => l.code === languageCode);
  if (!language) {
    const known = WORD_LANGUAGES.map((l) => l.code).join(", ");
    console.error(`Unknown --language "${languageCode}". Known codes: ${known}`);
    process.exit(1);
  }

  const outputPath = path.join(__dirname, "..", language.file);
  let words = await loadExisting(outputPath);
  console.log(
    `Starting from ${words.length} existing word(s) in ${language.file}. Target: ${count} (${language.label}). ` +
      `Pacing ${delaySeconds}s between batches.`
  );

  while (words.length < count) {
    const recent = words.slice(-RECENT_STEER_COUNT).map((w) => w.word);

    let batch;
    try {
      batch = await requestWordBatch(apiKey, recent, language.label);
    } catch (err) {
      console.error("Groq request failed, stopping:", err.message);
      break;
    }

    const result = dedupeAndAppend(words, batch);
    words = result.words;
    console.log(`+${result.addedCount} new word(s) (${words.length} / ${count})`);

    // Write after every batch, not just at the end, so a rate-limit abort, crash, or Ctrl+C never
    // loses progress — just rerun the same command and it picks up where it left off.
    await writeFile(outputPath, JSON.stringify(words, null, 2) + "\n");

    if (result.addedCount === 0) {
      console.warn("Batch produced no new words — stopping to avoid looping forever.");
      break;
    }

    if (words.length < count) {
      await sleep(delaySeconds * 1000);
    }
  }

  console.log(`Done. ${words.length} words in ${outputPath}`);
}

main();
