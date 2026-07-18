import { getSettings, setSettings, getWords } from "./lib/storage.js";
import { MESSAGE_TYPES, WORD_LANGUAGES } from "./lib/constants.js";

const languageSelect = document.getElementById("language");
const pauseToggle = document.getElementById("pauseToggle");
const minMinutesInput = document.getElementById("minMinutes");
const maxMinutesInput = document.getElementById("maxMinutes");
const saveIntervalBtn = document.getElementById("saveInterval");
const reloadLocalBtn = document.getElementById("reloadLocal");
const showNowBtn = document.getElementById("showNow");
const statusEl = document.getElementById("status");

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

async function refreshWordCount() {
  const words = await getWords();
  setStatus(`${words.length} words in bank.`);
}

async function init() {
  for (const { code, label } of WORD_LANGUAGES) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = label;
    languageSelect.appendChild(option);
  }

  const settings = await getSettings();
  languageSelect.value = settings.language;
  pauseToggle.checked = Boolean(settings.paused);
  minMinutesInput.value = settings.minMinutes;
  maxMinutesInput.value = settings.maxMinutes;

  await refreshWordCount();
}

languageSelect.addEventListener("change", async () => {
  languageSelect.disabled = true;
  setStatus("Switching language…");

  try {
    await setSettings({ language: languageSelect.value });
    const response = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.reloadLocal });
    if (response?.ok) {
      setStatus(`${response.total} words in bank.`);
    } else {
      setStatus(response?.error ?? "Failed to switch language.", true);
    }
  } catch (err) {
    setStatus(String(err?.message ?? err), true);
  } finally {
    languageSelect.disabled = false;
  }
});

pauseToggle.addEventListener("change", async () => {
  await setSettings({ paused: pauseToggle.checked });
});

saveIntervalBtn.addEventListener("click", async () => {
  const min = Number(minMinutesInput.value);
  const max = Number(maxMinutesInput.value);

  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max > 180 || min >= max) {
    setStatus("Interval must satisfy 1 ≤ min < max ≤ 180.", true);
    return;
  }

  await setSettings({ minMinutes: min, maxMinutes: max });
  setStatus("Interval saved.");
});

reloadLocalBtn.addEventListener("click", async () => {
  reloadLocalBtn.disabled = true;
  setStatus("Reloading word list…");

  try {
    const response = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.reloadLocal });
    if (response?.ok) {
      setStatus(`Loaded from file — ${response.total} words in bank.`);
    } else {
      setStatus(response?.error ?? "Failed to reload word list.", true);
    }
  } catch (err) {
    setStatus(String(err?.message ?? err), true);
  } finally {
    reloadLocalBtn.disabled = false;
  }
});

showNowBtn.addEventListener("click", async () => {
  showNowBtn.disabled = true;
  setStatus("Showing a word…");

  try {
    const response = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.showNow });
    if (response?.ok && response.shown) {
      setStatus("Card sent — check your other open tabs.");
    } else if (response?.ok) {
      setStatus(response.reason ?? "Could not show the card.", true);
    } else {
      setStatus(response?.error ?? "Failed to show a word.", true);
    }
  } catch (err) {
    setStatus(String(err?.message ?? err), true);
  } finally {
    showNowBtn.disabled = false;
  }
});

init();
