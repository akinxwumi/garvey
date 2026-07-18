# Garvey

A Chrome extension that surfaces one elevated vocabulary word at a time in the corner of the
screen, on a random ~20–40 minute cadence — a quiet nudge to keep words you already loosely know
"warm," rather than teaching brand-new ones.

## 1. Load the extension

1. Clone this repo.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select this project's folder.
5. Garvey's icon should now appear in your toolbar (pin it via the puzzle-piece menu if it's not
   visible). Click it — or right-click → **Options** — to open the options page.

That's it for the mechanics. The extension already ships with an English word list
(`words.en.json`), so cards should start appearing shortly after install (the first one arrives in
~15 seconds; after that it's every 20–40 minutes, jittered).

## 2. Using a different language (e.g. French)

Garvey's word bank is just a JSON file — `words.<code>.json` at the project root, one per
language. There's already a small `words.fr.json` starter file; you can replace or extend it.

### Option A — ask Claude to write the word list (no API key needed)

Open `words.fr.json` and ask Claude (Claude Code, or claude.ai with the file pasted in) to
populate it. A prompt like this works well — it mirrors the calibration built into this project's
own generation script, so the register stays consistent:

> Populate `words.fr.json` with 300 French vocabulary words as a JSON array. Each entry must be an
> object with keys: `word` (string, French), `pos` (short part-of-speech abbreviation conventional
> for French, e.g. "n.f.", "n.m.", "v.", "adj."), `definition` (one-line, concise, written in
> French), and `register` (one of `"formal"`, `"vivid"`, `"persuasive"`).
>
> Target: words a well-read adult French speaker has definitely encountered before and would
> recognize instantly, but doesn't use actively in daily speech — think exam-level vocabulary, not
> everyday words. GOOD calibration examples: malléable, sagace, cajoler, galvaniser, répréhensible,
> désuet, prodigieux, mélancolie, s'assurer de, perpétuer, propension, cataclysmique. BAD examples
> (too literary/poetic/archaic — avoid these): susurrer, zéphyr, suranné, alangui.
>
> Make sure every word is unique (case-insensitive) and the result is valid JSON — just the array,
> no extra commentary.

Have Claude overwrite the whole file with its output (replacing the 8-word starter list). No Groq
key, no script — Claude is just writing you a JSON file directly.

### Option B — run the included generation script (needs a Groq API key)

If you'd rather generate it via Groq's API:

```bash
GROQ_API_KEY=your_key_here node scripts/generate-word-bank.mjs --language=fr --count=300 --delay=30
```

- `--language` is a code from `lib/constants.js`'s `WORD_LANGUAGES` list (`en` or `fr`).
- `--count` is how many words to reach (defaults to 1000).
- `--delay` is seconds paced between batches, to avoid Groq's rate limits — raise it if you see
  `429` errors.
- Safe to re-run or interrupt (Ctrl+C) — it writes progress after every batch and resumes from
  what's already in the file.

This only ever needs to be run once (or occasionally, to top up); the extension itself never calls
Groq.

### Switch to it in the extension

1. Open Garvey's options page.
2. Set **Language** to French.
3. The word count shown should update to match `words.fr.json`. If you edit the file again later,
   click **Reload word list** to pick up the changes without switching languages back and forth.

## 3. Options page reference

- **Language** — which `words.<code>.json` file is active.
- **Pause Garvey** — stops the ambient timer entirely.
- **Test it → Show a word now** — shows a card immediately on any open website tab, without
  waiting for the timer. Useful for previewing.
- **Interval between words** — the min/max minutes for the jitter window (default 20–40).
- **Local word file → Reload word list** — re-reads the current language's JSON file from disk
  (after you've hand-edited it or regenerated it).

## Word list format

Every `words.<code>.json` file is a flat JSON array:

```json
[
  { "word": "malléable", "pos": "adj.", "definition": "Qui peut être façonné facilement.", "register": "formal" }
]
```

`register` is one of `"formal"`, `"vivid"`, or `"persuasive"` — it's just a small pill shown on the
card, feel free to pick whichever fits.
