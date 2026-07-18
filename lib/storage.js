import { STORAGE_KEYS, DEFAULT_SETTINGS } from "./constants.js";

export async function getWords() {
  const { [STORAGE_KEYS.words]: words } = await chrome.storage.local.get(STORAGE_KEYS.words);
  return words ?? [];
}

export async function setWords(words) {
  await chrome.storage.local.set({ [STORAGE_KEYS.words]: words });
}

export async function getShuffle() {
  const { [STORAGE_KEYS.shuffle]: shuffle } = await chrome.storage.local.get(STORAGE_KEYS.shuffle);
  return shuffle ?? { order: [], cursor: 0 };
}

export async function setShuffle(shuffle) {
  await chrome.storage.local.set({ [STORAGE_KEYS.shuffle]: shuffle });
}

export async function getSettings() {
  const { [STORAGE_KEYS.settings]: settings } = await chrome.storage.local.get(
    STORAGE_KEYS.settings
  );
  return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
}

export async function setSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial };
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: next });
  return next;
}
