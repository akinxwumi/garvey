function fisherYates(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Appends only the entries from `batch` whose word isn't already present (case-insensitive).
 * Used by scripts/generate-word-bank.mjs while accumulating batches from Groq — not used by the
 * running extension, which treats words.json as the sole, fully-authoritative source (see
 * loadWordsFromFile below).
 */
export function dedupeAndAppend(existingWords, batch) {
  const existingLower = new Set(existingWords.map((w) => w.word.toLowerCase()));
  const additions = [];

  for (const entry of batch) {
    const lower = entry.word.toLowerCase();
    if (existingLower.has(lower)) continue;
    existingLower.add(lower);
    additions.push({
      word: entry.word,
      pos: entry.pos,
      definition: entry.definition,
      register: entry.register,
    });
  }

  return { words: [...existingWords, ...additions], addedCount: additions.length };
}

/**
 * Normalizes bundled words.json entries into the extension's storage shape. words.json is the
 * single source of truth for the word bank, so this fully replaces the stored list on every
 * sync — hand edits, additions, and deletions in the file all take effect immediately.
 */
export function loadWordsFromFile(fileEntries) {
  return fileEntries.map((entry) => ({
    word: entry.word,
    pos: entry.pos,
    definition: entry.definition,
    register: entry.register,
  }));
}

/**
 * Guarantees `shuffle.order` covers every index in [0, wordsLength). If the bank grew since the
 * last shuffle, only the newly-added indices are shuffled and appended to the existing order —
 * this preserves "no repeats before full coverage" while still letting the bank grow pre-threshold.
 */
export function ensureShuffle(wordsLength, shuffle) {
  if (wordsLength === 0) {
    return { order: [], cursor: 0 };
  }
  if (shuffle.order.length === 0) {
    return { order: fisherYates([...Array(wordsLength).keys()]), cursor: 0 };
  }
  if (shuffle.order.length < wordsLength) {
    const newIndices = [];
    for (let i = shuffle.order.length; i < wordsLength; i++) newIndices.push(i);
    return { order: [...shuffle.order, ...fisherYates(newIndices)], cursor: shuffle.cursor };
  }
  return shuffle;
}

export function pickNext(words, shuffle) {
  if (words.length === 0) {
    return { word: null, shuffle };
  }

  let { order, cursor } = ensureShuffle(words.length, shuffle);

  if (cursor >= order.length) {
    order = fisherYates([...Array(words.length).keys()]);
    cursor = 0;
  }

  const word = words[order[cursor]];
  cursor += 1;

  return { word, shuffle: { order, cursor } };
}
