(() => {
  // Guards against double-initialization: background.js proactively re-injects this script into
  // already-open tabs (via chrome.scripting.executeScript) whenever the extension reloads, since
  // Chrome doesn't retroactively run manifest-declared content scripts in tabs that were already
  // open. Without this guard, a tab that already has the "real" (navigation-triggered) copy
  // running would end up with two independent instances, each with its own message listener and
  // shadow host.
  if (window.__garveyInjected) return;
  window.__garveyInjected = true;

  const FADE_IN_MS = 400;
  const FADE_OUT_MS = 500;

  const STYLE = `
    :host {
      all: initial;
      --g-bg: #eae9e9;
      --g-border: color-mix(in srgb, #201f1d 16%, transparent);
      --g-shadow: 0 12px 32px color-mix(in srgb, #2d2b2b 22%, transparent);
      --g-radius: 7px;
      --g-radius-sm: 2px;
      --g-radius-pill: 3px;
      --g-text: #201f1d;
      --g-dismiss: color-mix(in srgb, #201f1d 32%, transparent);
      --g-pos: color-mix(in srgb, #201f1d 55%, transparent);
      --g-def: color-mix(in srgb, #201f1d 78%, transparent);
      --g-mono: color-mix(in srgb, #201f1d 32%, transparent);
      --g-track-bg: color-mix(in srgb, #201f1d 16%, transparent);
      --g-track-fill: #b68235;
      --g-pill-border: #b68235;
      --g-pill-color: #b68235;
      --g-font-heading: "Cormorant Garamond", Georgia, serif;
      --g-font-heading-weight: 600;
      --g-font-body: "Lora", Georgia, serif;
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --g-bg: #2d2b2b;
        --g-border: color-mix(in srgb, #f8f4f4 14%, transparent);
        --g-text: #f8f4f4;
        --g-dismiss: color-mix(in srgb, #f8f4f4 38%, transparent);
        --g-pos: color-mix(in srgb, #f8f4f4 60%, transparent);
        --g-def: color-mix(in srgb, #f8f4f4 82%, transparent);
        --g-mono: color-mix(in srgb, #f8f4f4 34%, transparent);
        --g-track-bg: color-mix(in srgb, #f8f4f4 14%, transparent);
        --g-track-fill: #e1ad66;
        --g-pill-border: #e1ad66;
        --g-pill-color: #e1ad66;
      }
    }

    .g-card {
      position: relative;
      width: 300px;
      box-sizing: border-box;
      padding: 22px 22px 0;
      border-radius: var(--g-radius);
      box-shadow: var(--g-shadow);
      border: 1px solid var(--g-border);
      background: var(--g-bg);
      overflow: hidden;
      font-family: var(--g-font-body);
    }
    .g-card.entering { opacity: 0.6; transform: translateY(14px) scale(0.985); transition: none; }
    .g-card.resting {
      opacity: 1; transform: translateY(0) scale(1);
      transition: opacity ${FADE_IN_MS}ms ease, transform ${FADE_IN_MS}ms ease;
    }
    .g-card.exiting {
      opacity: 0; transform: translateY(-8px) scale(1.01);
      transition: opacity ${FADE_OUT_MS}ms ease, transform ${FADE_OUT_MS}ms ease;
    }

    .g-dismiss {
      position: absolute; top: 12px; right: 13px; width: 20px; height: 20px;
      display: flex; align-items: center; justify-content: center;
      border: none; background: transparent; font-size: 15px; line-height: 1;
      padding: 0; cursor: pointer; border-radius: var(--g-radius-sm);
      font-family: var(--g-font-body); color: var(--g-dismiss);
    }
    .g-dismiss:hover { background: color-mix(in srgb, var(--g-text) 8%, transparent); }

    .g-head { display: flex; align-items: baseline; gap: 8px; padding-right: 22px; }
    .g-word {
      font-family: var(--g-font-heading); font-weight: var(--g-font-heading-weight);
      font-size: 34px; line-height: 1.04; letter-spacing: -0.01em; color: var(--g-text);
    }
    .g-pos { font-family: var(--g-font-body); font-style: italic; font-size: 13px; color: var(--g-pos); }

    .g-def { margin: 10px 0 0; line-height: 1.55; font-size: 14.5px; color: var(--g-def); }

    .g-foot {
      display: flex; justify-content: space-between; align-items: center;
      margin-top: 18px; padding-bottom: 16px;
    }
    .g-logo {
      display: block; width: 24px; height: 24px;
    }
    .g-pill {
      display: inline-flex; align-items: center; font-size: 10px; letter-spacing: 0.02em;
      padding: 2px 9px; border-radius: var(--g-radius-pill);
      border: 1px solid var(--g-pill-border); color: var(--g-pill-color);
      font-family: var(--g-font-body);
    }

    .g-track { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--g-track-bg); }
    .g-track-fill { height: 100%; width: 100%; background: var(--g-track-fill); }
  `;

  let shadowRoot = null;
  let current = null; // { restTimer, exitTimer }

  function getShadowRoot() {
    if (shadowRoot) return shadowRoot;

    const host = document.createElement("div");
    host.id = "garvey-host";
    Object.assign(host.style, {
      position: "fixed",
      right: "16px",
      bottom: "16px",
      zIndex: "2147483647",
    });
    document.documentElement.appendChild(host);

    shadowRoot = host.attachShadow({ mode: "closed" });

    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href =
      "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&family=Lora:wght@400;600&display=swap";
    shadowRoot.appendChild(fontLink);

    const style = document.createElement("style");
    style.textContent = STYLE;
    shadowRoot.appendChild(style);

    return shadowRoot;
  }

  function clearCurrent() {
    if (!current) return;
    clearTimeout(current.restTimer);
    clearTimeout(current.exitTimer);
    current.card?.remove();
    current = null;
  }

  function showCard({ word, pos, definition, register, restMs }) {
    clearCurrent();
    const root = getShadowRoot();

    const card = document.createElement("div");
    card.className = "g-card entering";
    card.innerHTML = `
      <button class="g-dismiss" aria-label="Dismiss">&times;</button>
      <div class="g-head">
        <span class="g-word"></span>
        <span class="g-pos"></span>
      </div>
      <p class="g-def"></p>
      <div class="g-foot">
        <img class="g-logo" alt="Garvey" />
      </div>
      <div class="g-track"><div class="g-track-fill"></div></div>
    `;
    card.querySelector(".g-word").textContent = word;
    card.querySelector(".g-pos").textContent = pos;
    card.querySelector(".g-def").textContent = definition;
    card.querySelector(".g-logo").src = chrome.runtime.getURL("icons/icon48.png");

    root.appendChild(card);

    const trackFill = card.querySelector(".g-track-fill");
    const dismissBtn = card.querySelector(".g-dismiss");
    dismissBtn.addEventListener("click", clearCurrent);

    current = { card, restTimer: null, exitTimer: null };

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        card.classList.remove("entering");
        card.classList.add("resting");
        trackFill.style.transition = `width ${restMs}ms linear`;
        requestAnimationFrame(() => {
          trackFill.style.width = "0%";
        });
      });
    });

    current.restTimer = setTimeout(() => {
      card.classList.remove("resting");
      card.classList.add("exiting");
      current.exitTimer = setTimeout(() => {
        card.remove();
        if (current?.card === card) current = null;
      }, FADE_OUT_MS + 50);
    }, restMs);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "GARVEY_SHOW_CARD") return;
    showCard(message);
  });
})();
