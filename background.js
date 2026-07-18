import {
  CARD_REST_MS,
  ALARM_NAME,
  MESSAGE_TYPES,
  STORAGE_KEYS,
  WORD_LANGUAGES,
  DEFAULT_LANGUAGE_CODE,
} from "./lib/constants.js";
import { getWords, setWords, getShuffle, setShuffle, getSettings } from "./lib/storage.js";
import { pickNext, loadWordsFromFile } from "./lib/wordSelect.js";

async function scheduleNextAlarm() {
  const settings = await getSettings();
  const delayInMinutes = Math.max(
    settings.minMinutes + Math.random() * (settings.maxMinutes - settings.minMinutes),
    0.1
  );
  chrome.alarms.create(ALARM_NAME, { delayInMinutes });
}

async function ensureAlarmScheduled() {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) await scheduleNextAlarm();
}

function currentLanguageFile(languageCode) {
  const match = WORD_LANGUAGES.find((l) => l.code === languageCode);
  return (match ?? WORD_LANGUAGES.find((l) => l.code === DEFAULT_LANGUAGE_CODE)).file;
}

async function loadBundledWords(file) {
  try {
    const response = await fetch(chrome.runtime.getURL(file));
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (entry) =>
        entry &&
        typeof entry.word === "string" &&
        typeof entry.pos === "string" &&
        typeof entry.definition === "string" &&
        typeof entry.register === "string"
    );
  } catch (err) {
    console.warn(`Garvey: failed to load ${file}`, err);
    return [];
  }
}

async function syncFromBundledFile() {
  const settings = await getSettings();
  const file = currentLanguageFile(settings.language);
  const fileWords = await loadBundledWords(file);
  const updated = loadWordsFromFile(fileWords);
  await setWords(updated);
  // Word identities may have shifted (edits/deletions/language switch), so any prior shuffle
  // order is stale — let the next pickNext() regenerate it from scratch.
  await setShuffle({ order: [], cursor: 0 });
  return updated;
}

async function reinjectContentScript() {
  // Manifest-declared content scripts only run in tabs as they load — a tab that was already
  // open before this reload/install has no content script and never will until it navigates
  // again. Proactively re-injecting here means "Show a word now" and the ambient alarm both work
  // immediately, without the user needing to manually refresh every open tab. content.js guards
  // itself against double-initialization (see window.__garveyInjected) so this is safe to run
  // even on tabs that already have it.
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    } catch (err) {
      // Some matching tabs still can't be scripted (e.g. the Chrome Web Store) — skip those.
    }
  }
}

function cardMessage(word) {
  return {
    type: MESSAGE_TYPES.showCard,
    word: word.word,
    pos: word.pos,
    definition: word.definition,
    register: word.register,
    restMs: CARD_REST_MS,
  };
}

async function runTick() {
  const words = await getWords();
  if (words.length === 0) return { shown: false, reason: "Word bank is empty" };

  const shuffle = await getShuffle();
  const { word, shuffle: nextShuffle } = pickNext(words, shuffle);
  await setShuffle(nextShuffle);
  if (!word) return { shown: false, reason: "Word bank is empty" };

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) return { shown: false, reason: "No active tab found" };

  try {
    await chrome.tabs.sendMessage(tab.id, cardMessage(word));
    return { shown: true };
  } catch {
    // No content script listening on this tab — e.g. chrome://, the Chrome Web Store, or a PDF
    // viewer. Not an error: those pages simply can't host the card.
    return { shown: false, reason: "Active tab can't host the card (e.g. a chrome:// page)" };
  }
}

async function showOnAnyOpenTab() {
  const words = await getWords();
  if (words.length === 0) return { shown: false, reason: "Word bank is empty" };

  const shuffle = await getShuffle();
  const { word, shuffle: nextShuffle } = pickNext(words, shuffle);
  await setShuffle(nextShuffle);
  if (!word) return { shown: false, reason: "Word bank is empty" };

  // Unlike runTick (which targets only the active tab, per the ambient one-card-at-a-time
  // design), this broadcasts to every open tab and lets each one succeed or fail on its own —
  // clicking "Show a word now" from the options page would otherwise always target the options
  // page itself (it's necessarily the active tab the instant you click something on it), so
  // there'd be no way to preview the card at all otherwise. Tabs without a content script
  // (chrome://, the Web Store, etc.) just fail silently.
  const tabs = await chrome.tabs.query({});
  const message = cardMessage(word);
  let shownCount = 0;
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      await chrome.tabs.sendMessage(tab.id, message);
      shownCount++;
    } catch {
      // no content script on this tab — skip
    }
  }

  return shownCount > 0
    ? { shown: true }
    : { shown: false, reason: "No open website tab found to show the card on — open a website tab first." };
}

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onInstalled.addListener(async (details) => {
  await syncFromBundledFile();
  await reinjectContentScript();
  if (details.reason === "install") {
    // Give a fast first card (~15s) on true first install so there's immediate proof the
    // extension is working, rather than leaving the user waiting out the full jitter window
    // (20-40 min by default) with zero feedback.
    chrome.alarms.create(ALARM_NAME, { delayInMinutes: 0.25 });
  } else {
    await ensureAlarmScheduled();
  }
});

chrome.runtime.onStartup.addListener(() => {
  reinjectContentScript();
  ensureAlarmScheduled();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const settings = await getSettings();
  if (settings.paused) return;

  await runTick();
  await scheduleNextAlarm();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[STORAGE_KEYS.settings]) return;

  const oldSettings = changes[STORAGE_KEYS.settings].oldValue ?? {};
  const newSettings = changes[STORAGE_KEYS.settings].newValue ?? {};

  const wasPaused = oldSettings.paused ?? false;
  const isPaused = newSettings.paused ?? false;

  if (isPaused && !wasPaused) {
    chrome.alarms.clear(ALARM_NAME);
  } else if (!isPaused && wasPaused) {
    scheduleNextAlarm();
  }

  if (newSettings.language !== oldSettings.language) {
    syncFromBundledFile();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === MESSAGE_TYPES.reloadLocal) {
    syncFromBundledFile()
      .then((words) => sendResponse({ ok: true, total: words.length }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) }));
    return true;
  }

  if (message?.type === MESSAGE_TYPES.showNow) {
    // Explicit manual trigger (options page "Show a word now" button) — bypasses pause since
    // the user asked for it directly, and doubles as a quick way to confirm the pipeline works.
    showOnAnyOpenTab()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) }));
    return true;
  }

  return undefined;
});
