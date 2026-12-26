import { VALUES, WAGERS_PER_ROUND, MAX_CATEGORIES, ROWS, clueAt, finaleReady, isFilled, visibleRefs } from './game.js';

export class RuleError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RuleError';
  }
}

const refuse = (message) => { throw new RuleError(message); };
const demand = (condition, message) => { if (!condition) refuse(message); };
const inPhase = (state, ...phases) => demand(phases.includes(state.phase), 'Das geht gerade nicht.');

function checkNames(names) {
  const clean = names.map((name) => String(name).trim());
  demand(clean.length >= 2 && clean.length <= 6, 'Es braucht 2 bis 6 Spieler.');
  demand(clean.every(Boolean), 'Jeder Spieler braucht einen Namen.');
  demand(new Set(clean.map((n) => n.toLocaleLowerCase('de'))).size === clean.length,
    'Jeder Name darf nur einmal vorkommen.');
  return clean;
}

function shuffle(items, rng) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const playableRefs = (game, round) =>
  (round < game.settings.rounds ? visibleRefs(game, round) : []).filter((ref) => isFilled(clueAt(game, ref)));

function placeWagers(game, round, rng) {
  const refs = playableRefs(game, round);
  if (game.settings.wagerMode === 'manual') return refs.filter((ref) => clueAt(game, ref).wager);
  const placed = [];
  while (placed.length < WAGERS_PER_ROUND[round]) {
    const options = refs.filter((ref) => !placed.some((p) => p.cat === ref.cat));
    if (!options.length) break;
    placed.push(options[Math.floor(rng() * options.length)]);
  }
  return placed;
}

const hasOpenCells = (state, round) => state.used[round].flat().some((used) => !used);

export function createState(game, names, rng = Math.random) {
  const players = checkNames(names).map((name) => ({ name, score: 0 }));
  const tieOrder = shuffle(players.keys(), rng);
  const used = VALUES.map(() => Array.from({ length: MAX_CATEGORIES }, () => Array(ROWS).fill(true)));
  for (const round of [0, 1]) {
    for (const { cat, row } of playableRefs(game, round)) used[round][cat][row] = false;
  }
  const state = {
    phase: 'board',
    round: 0,
    players,
    chooser: tieOrder[0],
    tieOrder,
    used,
    wagers: [0, 1].flatMap((round) => placeWagers(game, round, rng)),
    current: null,
    finale: null,
  };
  if (!hasOpenCells(state, 0)) state.round = 1;
  demand(hasOpenCells(state, state.round), 'Das Spiel hat noch keine ausgefüllte Aufgabe.');
  return state;
}

const finalePlayer = (state) => state.finale.order[state.finale.results.length];

export function stakeLimits(state) {
  inPhase(state, 'wagerIntro', 'finaleReveal');
  if (state.phase === 'finaleReveal') {
    return { min: 0, max: Math.max(0, state.players[finalePlayer(state)].score) };
  }
  const highest = Math.max(...VALUES[state.round]);
  return { min: 0, max: Math.max(highest, state.players[state.current.player].score) };
}

export function canAnswer(state) {
  if (state.phase !== 'clue') return [];
  const { isWager, player, failed } = state.current;
  if (isWager) return [player];
  return [...state.players.keys()].filter((i) => !failed.includes(i));
}

function checkStake(amount, { min, max }) {
  demand(Number.isInteger(amount) && amount >= min && amount <= max, `Der Einsatz muss zwischen ${min} und ${max} liegen.`);
}

const checkPlayer = (state, player) => demand(state.players[player] !== undefined, 'Diesen Spieler gibt es nicht.');

function trailingPlayer(state) {
  const lowest = Math.min(...state.players.map((p) => p.score));
  return state.tieOrder.find((i) => state.players[i].score === lowest);
}

const finaleOrder = (state) => [...state.players.keys()]
  .filter((i) => state.players[i].score > 0)
  .sort((a, b) => state.players[a].score - state.players[b].score);

export function ranking(state) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  return sorted.map(({ name, score }) => ({
    name,
    score,
    place: sorted.findIndex((p) => p.score === score) + 1,
  }));
}

// Jede Regel bekommt eine eigene Kopie des Zustands und darf sie verändern.
const rules = {
  OPEN(state, { cat, row }) {
    inPhase(state, 'board');
    demand(state.used[state.round][cat]?.[row] === false, 'Dieses Feld ist schon gespielt.');
    const isWager = state.wagers.some((w) => w.round === state.round && w.cat === cat && w.row === row);
    state.current = { cat, row, isWager, player: isWager ? state.chooser : null, stake: null, failed: [] };
    state.phase = isWager ? 'wagerIntro' : 'clue';
  },

  STAKE(state, { amount }) {
    inPhase(state, 'wagerIntro');
    checkStake(amount, stakeLimits(state));
    state.current.stake = amount;
    state.phase = 'clue';
  },

  JUDGE(state, { player, correct }) {
    inPhase(state, 'clue');
    demand(canAnswer(state).includes(player), 'Dieser Spieler ist gerade nicht dran.');
    const { isWager, stake, row, failed } = state.current;
    const points = isWager ? stake : VALUES[state.round][row];
    state.players[player].score += correct ? points : -points;
    if (correct) {
      state.chooser = player;
    } else {
      failed.push(player);
    }
    if (correct || isWager || failed.length === state.players.length) state.phase = 'solution';
  },

  NOBODY(state) {
    inPhase(state, 'clue');
    demand(!state.current.isWager, 'Bei einem Einsatz-Feld gibt es nur richtig oder falsch.');
    state.phase = 'solution';
  },

  CONTINUE(state) {
    inPhase(state, 'solution');
    state.used[state.round][state.current.cat][state.current.row] = true;
    state.current = null;
    state.phase = hasOpenCells(state, state.round) ? 'board' : 'roundEnd';
  },

  END_ROUND(state) {
    inPhase(state, 'board');
    state.phase = 'roundEnd';
  },

  NEXT_ROUND(state, _action, game) {
    inPhase(state, 'roundEnd');
    if (state.round === 0 && hasOpenCells(state, 1)) {
      state.round = 1;
      state.chooser = trailingPlayer(state);
      state.phase = 'board';
    } else if (finaleReady(game) && finaleOrder(state).length) {
      state.finale = { order: finaleOrder(state), results: [] };
      state.phase = 'finaleCategory';
    } else {
      state.phase = 'ranking';
    }
  },

  SHOW_FINALE_CLUE(state) {
    inPhase(state, 'finaleCategory');
    state.phase = state.finale.order.length ? 'finaleClue' : 'ranking';
  },

  START_REVEAL(state) {
    inPhase(state, 'finaleClue');
    state.phase = 'finaleReveal';
  },

  FINALE_JUDGE(state, { amount, correct }) {
    inPhase(state, 'finaleReveal');
    checkStake(amount, stakeLimits(state));
    const player = finalePlayer(state);
    state.players[player].score += correct ? amount : -amount;
    state.finale.results.push({ player, amount, correct: Boolean(correct) });
    if (state.finale.results.length === state.finale.order.length) state.phase = 'ranking';
  },

  SET_SCORE(state, { player, score }) {
    checkPlayer(state, player);
    demand(Number.isSafeInteger(score), 'Der Punktestand muss eine ganze Zahl sein.');
    state.players[player].score = score;
    if (state.phase === 'finaleCategory') state.finale.order = finaleOrder(state);
  },

  SET_CHOOSER(state, { player }) {
    checkPlayer(state, player);
    state.chooser = player;
    if (state.phase === 'wagerIntro') state.current.player = player;
  },
};

export function reduce(game, state, action) {
  const rule = Object.hasOwn(rules, action?.type ?? '') ? rules[action.type] : null;
  demand(rule, 'Unbekannte Aktion.');
  const next = structuredClone(state);
  rule(next, action, game);
  return next;
}
