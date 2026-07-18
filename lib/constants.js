export const TARGET_WORD_COUNT = 1000;
export const WORDS_PER_BATCH = 50;
export const RECENT_STEER_COUNT = 100;
export const MAX_COMPLETION_TOKENS = 8192;
export const CARD_REST_MS = 30000;

// The set of bundled word-list files a user can switch between in the options page. Add an
// entry here (plus a matching words.<code>.json file) to support another language.
export const WORD_LANGUAGES = [
  { code: "en", label: "English", file: "words.en.json" },
  { code: "fr", label: "French", file: "words.fr.json" },
];
export const DEFAULT_LANGUAGE_CODE = "en";

export const DEFAULT_SETTINGS = {
  paused: false,
  minMinutes: 20,
  maxMinutes: 40,
  language: DEFAULT_LANGUAGE_CODE,
};

export const STORAGE_KEYS = {
  words: "garvey_words",
  shuffle: "garvey_shuffle",
  settings: "garvey_settings",
};

export const ALARM_NAME = "garvey-tick";

// Groq is only ever called by scripts/generate-word-bank.mjs (a one-time, offline batch job) —
// the shipped extension never talks to Groq at runtime.
export const GROQ_MODEL = "llama-3.3-70b-versatile";
export const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

export const MESSAGE_TYPES = {
  showCard: "GARVEY_SHOW_CARD",
  reloadLocal: "GARVEY_RELOAD_LOCAL",
  showNow: "GARVEY_SHOW_NOW",
};
