export const VALUES = [[100, 200, 300, 400, 500], [200, 400, 600, 800, 1000]];
export const WAGERS_PER_ROUND = [1, 2];
export const MAX_CATEGORIES = 6;
export const MIN_CATEGORIES = 3;
export const ROWS = 5;

const INVALID = 'Das ist kein gültiges Jeopardy-Spiel.';

const emptyClue = () => ({ text: '', answer: '', image: null, audio: null, wager: false });
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

export function createGame(id, title) {
  return {
    version: 1,
    id,
    title,
    updatedAt: 0,
    settings: { rounds: 2, categories: 6, finale: true, wagerMode: 'random' },
    rounds: times(2, () => ({
      categories: times(MAX_CATEGORIES, () => ({ name: '', clues: times(ROWS, emptyClue) })),
    })),
    finale: { category: '', clue: emptyClue(), music: null },
  };
}

export const clueAt = (game, { round, cat, row }) => game.rounds[round].categories[cat].clues[row];

const hasTask = (clue) => Boolean(clue.text.trim() || clue.image || clue.audio);
const hasAnswer = (clue) => Boolean(clue.answer.trim());

export const isFilled = (clue) => hasTask(clue) && hasAnswer(clue);

export function visibleRefs(game, round) {
  return times(game.settings.categories, (cat) => times(ROWS, (row) => ({ round, cat, row }))).flat();
}

const allVisibleRefs = (game) => times(game.settings.rounds, (round) => visibleRefs(game, round)).flat();

export const categoryName = (game, round, cat) =>
  game.rounds[round].categories[cat].name.trim() || `Kategorie ${cat + 1}`;

export function progress(game) {
  const clues = allVisibleRefs(game).map((ref) => clueAt(game, ref));
  if (game.settings.finale) clues.push(game.finale.clue);
  return { filled: clues.filter(isFilled).length, total: clues.length };
}

function clueGap(clue) {
  if (!hasTask(clue) && !hasAnswer(clue)) return 'noch leer';
  if (!hasTask(clue)) return 'Aufgabe fehlt';
  if (!hasAnswer(clue)) return 'Lösung fehlt';
  return null;
}

export function missing(game) {
  const gaps = [];
  for (let round = 0; round < game.settings.rounds; round++) {
    const label = `Runde ${round + 1}`;
    for (let cat = 0; cat < game.settings.categories; cat++) {
      if (!game.rounds[round].categories[cat].name.trim()) {
        gaps.push(`${label}: Kategorie ${cat + 1} hat keinen Namen`);
      }
    }
    for (const ref of visibleRefs(game, round)) {
      const gap = clueGap(clueAt(game, ref));
      if (gap) gaps.push(`${label}, ${categoryName(game, round, ref.cat)} ${VALUES[round][ref.row]}: ${gap}`);
    }
    if (game.settings.wagerMode === 'manual') {
      const set = visibleRefs(game, round).filter((ref) => clueAt(game, ref).wager).length;
      const wanted = WAGERS_PER_ROUND[round];
      if (set < wanted) {
        gaps.push(`${label}: ${set} von ${wanted} ${wanted === 1 ? 'Einsatz-Feld' : 'Einsatz-Feldern'} festgelegt`);
      }
    }
  }
  if (game.settings.finale) {
    if (!game.finale.category.trim()) gaps.push('Finale: Kategorie fehlt');
    const gap = clueGap(game.finale.clue);
    if (gap) gaps.push(`Finale: ${gap}`);
  }
  return gaps;
}

export const isPlayable = (game) => allVisibleRefs(game).some((ref) => isFilled(clueAt(game, ref)));

export const finaleReady = (game) =>
  game.settings.finale && Boolean(game.finale.category.trim()) && isFilled(game.finale.clue);

export function toggleWager(game, ref) {
  const next = structuredClone(game);
  const clue = clueAt(next, ref);
  if (clue.wager) {
    clue.wager = false;
    return next;
  }
  const limit = WAGERS_PER_ROUND[ref.round];
  const { categories } = next.rounds[ref.round];
  const markedCats = categories.map((c, cat) => (c.clues.some((x) => x.wager) ? cat : -1)).filter((cat) => cat >= 0);
  const clear = (cat) => categories[cat].clues.forEach((x) => { x.wager = false; });

  if (markedCats.includes(ref.cat)) {
    clear(ref.cat);
  } else if (limit === 1) {
    markedCats.forEach(clear);
  } else if (markedCats.length >= limit) {
    const hidden = markedCats.find((cat) => cat >= next.settings.categories);
    if (hidden === undefined) throw new Error('In Runde 2 gibt es höchstens zwei Einsatz-Felder.');
    clear(hidden);
  }
  clue.wager = true;
  return next;
}

export function mediaNames(game) {
  const clues = game.rounds.flatMap((r) => r.categories.flatMap((c) => c.clues)).concat(game.finale.clue);
  return [...clues.flatMap((c) => [c.image, c.audio]), game.finale.music].filter(Boolean);
}

const str = (value) => (typeof value === 'string' ? value : '');
const strOrNull = (value) => (typeof value === 'string' && value ? value : null);

function normalizeClue(raw) {
  return {
    text: str(raw?.text),
    answer: str(raw?.answer),
    image: strOrNull(raw?.image),
    audio: strOrNull(raw?.audio),
    wager: raw?.wager === true,
  };
}

export function normalizeGame(raw) {
  if (!raw || raw.version !== 1 || typeof raw.id !== 'string' || typeof raw.title !== 'string'
    || !Array.isArray(raw.rounds)) {
    throw new Error(INVALID);
  }
  const settings = raw.settings ?? {};
  const validCount = Number.isInteger(settings.categories)
    && settings.categories >= MIN_CATEGORIES && settings.categories <= MAX_CATEGORIES;
  return {
    version: 1,
    id: raw.id,
    title: raw.title,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    settings: {
      rounds: settings.rounds === 1 ? 1 : 2,
      categories: validCount ? settings.categories : MAX_CATEGORIES,
      finale: settings.finale !== false,
      wagerMode: settings.wagerMode === 'manual' ? 'manual' : 'random',
    },
    rounds: times(2, (r) => ({
      categories: times(MAX_CATEGORIES, (c) => {
        const category = raw.rounds[r]?.categories?.[c];
        return { name: str(category?.name), clues: times(ROWS, (i) => normalizeClue(category?.clues?.[i])) };
      }),
    })),
    finale: {
      category: str(raw.finale?.category),
      clue: normalizeClue(raw.finale?.clue),
      music: strOrNull(raw.finale?.music),
    },
  };
}
