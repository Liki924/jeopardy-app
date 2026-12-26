import { VALUES, categoryName, clueAt } from './game.js';
import { canAnswer, ranking, reduce, stakeLimits } from './engine.js';

const mediaUrl = (game, name) => (name ? `app://media/${game.id}/${name}` : null);

const task = (game, clue) => ({
  text: clue.text,
  image: mediaUrl(game, clue.image),
  hasAudio: Boolean(clue.audio),
});

const currentClue = (game, state) => clueAt(game, { round: state.round, ...state.current });

const finaleResults = (state) => state.finale.results.map(({ player, amount, correct }) => ({
  name: state.players[player].name,
  amount,
  correct,
}));

const finalePlayer = (state) =>
  (state.phase === 'finaleReveal' ? state.finale.order[state.finale.results.length] : null);

// Alles, was hier steht, darf auf dem Fernseher erscheinen. Deshalb nennt jede Phase ihre
// Felder einzeln, statt Teile von Spiel oder Zustand durchzureichen.
const tvPhases = {
  board: (game, state) => ({
    categories: state.used[state.round].slice(0, game.settings.categories).map((cells, cat) => ({
      name: categoryName(game, state.round, cat),
      cells: cells.map((used, row) => ({ value: VALUES[state.round][row], open: !used })),
    })),
  }),

  wagerIntro: (game, state) => ({
    cell: { cat: state.current.cat, row: state.current.row },
    category: categoryName(game, state.round, state.current.cat),
    playerName: state.players[state.current.player].name,
  }),

  clue: (game, state) => ({
    cell: { cat: state.current.cat, row: state.current.row },
    category: categoryName(game, state.round, state.current.cat),
    value: state.current.stake ?? VALUES[state.round][state.current.row],
    ...task(game, currentClue(game, state)),
    answer: null,
  }),

  solution: (game, state) => ({
    ...tvPhases.clue(game, state),
    answer: currentClue(game, state).answer,
  }),

  roundEnd: () => ({}),

  finaleCategory: (game, state) => ({
    category: game.finale.category,
    finalists: state.finale.order.map((i) => state.players[i].name),
  }),

  finaleClue: (game, state) => ({
    category: game.finale.category,
    ...task(game, game.finale.clue),
    results: finaleResults(state),
  }),

  finaleReveal: (game, state) => ({
    ...tvPhases.finaleClue(game, state),
    playerName: state.players[finalePlayer(state)].name,
  }),

  ranking: (game, state) => ({
    ranking: ranking(state),
    answer: state.finale?.results.length ? game.finale.clue.answer : null,
  }),
};

const choosing = (state) => !state.finale && state.phase !== 'ranking';

export function tvView(game, state) {
  return {
    phase: state.phase,
    round: state.round,
    players: state.players.map(({ name, score }, i) => ({ name, score, chooser: choosing(state) && i === state.chooser })),
    ...tvPhases[state.phase](game, state),
  };
}

function nextStep(game, state) {
  if (state.phase !== 'roundEnd') return null;
  const { phase } = reduce(game, state, { type: 'NEXT_ROUND' });
  return { board: 'round', finaleCategory: 'finale', ranking: 'ranking' }[phase];
}

export function hostView(game, state) {
  const inFinale = ['finaleClue', 'finaleReveal'].includes(state.phase);
  const clue = inFinale ? game.finale.clue : (state.current && currentClue(game, state));
  const tv = tvView(game, state);
  return {
    ...tv,
    gameId: game.id,
    title: game.title,
    answer: clue ? clue.answer : (tv.answer ?? null),
    audio: mediaUrl(game, clue?.audio),
    music: inFinale || state.phase === 'finaleCategory' ? mediaUrl(game, game.finale.music) : null,
    wagers: state.wagers.filter((w) => w.round === state.round),
    isWager: Boolean(state.current?.isWager),
    canAnswer: canAnswer(state),
    stakeLimits: ['wagerIntro', 'finaleReveal'].includes(state.phase) ? stakeLimits(state) : null,
    finalePlayer: finalePlayer(state),
    next: nextStep(game, state),
  };
}
