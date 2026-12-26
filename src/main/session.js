import { createState, reduce } from '../shared/engine.js';
import { normalizeGame } from '../shared/game.js';

export class GameSession {
  #game;
  #initial;
  #actions;
  #state;

  constructor(game, initial, actions) {
    this.#game = game;
    this.#initial = initial;
    this.#actions = [];
    this.#state = initial;
    for (const action of actions) {
      try {
        this.dispatch(action);
      } catch {
        break;
      }
    }
  }

  static start(game, names, rng) {
    const copy = structuredClone(game);
    return new GameSession(copy, createState(copy, names, rng), []);
  }

  static fromJSON({ game, initial, actions }) {
    if (!Array.isArray(initial?.players) || !Array.isArray(actions)) throw new Error('Unlesbarer Spielstand.');
    return new GameSession(normalizeGame(game), initial, actions);
  }

  toJSON() {
    return { version: 1, game: this.#game, initial: this.#initial, actions: this.#actions };
  }

  get game() { return this.#game; }
  get state() { return this.#state; }
  get canUndo() { return this.#actions.length > 0; }

  dispatch(action) {
    this.#state = reduce(this.#game, this.#state, action);
    this.#actions = [...this.#actions, structuredClone(action)];
  }

  undo() {
    this.#actions = this.#actions.slice(0, -1);
    this.#state = this.#actions.reduce((state, action) => reduce(this.#game, state, action), this.#initial);
  }
}
