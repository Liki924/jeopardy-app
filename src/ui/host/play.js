import { button, clearNotice, confirmDialog, confirmLoss, dialog, formatPoints, h, showNotice } from '../lib/dom.js';
import { soundButton } from '../lib/sound.js';
import { renderTv } from '../tv/render.js';

const { play, tv } = window.api;

const NEXT_LABEL = { round: 'Runde 2 starten', finale: 'Finale starten', ranking: 'Rangliste zeigen' };

/** Was gerade offen ist. Ändert sich das, beginnen Auswahl, Ton und verdeckte Lösung von vorn. */
function contentKey(view) {
  if (view.cell) return `feld-${view.round}-${view.cell.cat}-${view.cell.row}`;
  if (['finaleClue', 'finaleReveal'].includes(view.phase)) return 'finale';
  return `${view.phase}-${view.round}`;
}

export function showPlay(root, nav) {
  let view = null;
  let canUndo = false;
  let saveFailed = false;
  let displays = { count: 2, tvOpen: true, asWindow: false, boardOn: null, hostOnTv: false, choices: [] };
  let key = null;
  let selected = null;
  let revealed = false;
  let audio = null;
  let music = null;

  const header = h('header', {});
  const hints = h('div', { class: 'hints' });
  const stage = h('div', { class: 'play-stage' });
  const players = h('ol', { class: 'host-players', 'aria-label': 'Punktestände' });
  const card = h('section', { class: 'cue-card', 'aria-label': 'Deine Karte' });
  root.append(h('main', { class: 'play' }, header, hints, stage, players, card));

  async function send(call) {
    const { ok, message } = await call;
    if (ok) clearNotice();
    else showNotice(message);
  }
  const dispatch = (type, values) => send(play.dispatch({ type, ...values }));

  // Der zweite Klick eines Doppelklicks träfe sonst die Schaltfläche, die gerade erst erschienen ist.
  const action = (label, onclick, props) => button(label, (event) => (event.detail < 2 ? onclick() : undefined), props);
  const primary = { class: 'primary-on-card' };

  // Auf diesen Bildschirmen könnten die Spieler die Lösung mitlesen.
  const exposed = () => displays.count === 1 || displays.hostOnTv;
  const masked = () => exposed() && !revealed;
  const reveal = () => { revealed = true; draw(); };

  // Kopf, Hinweise und Punktestände

  function drawHeader() {
    header.replaceChildren(
      h('h1', {}, view.title || 'Ohne Namen'),
      displays.boardOn !== null && displays.choices.length > 1 ? button('Anderer Bildschirm', () => send(tv.close())) : '',
      // Ohne den Schutz vor Mehrfachklicks: Wer dreimal klickt, will drei Schritte zurück.
      h('button', { type: 'button', class: 'quiet', disabled: !canUndo, onclick: () => send(play.undo()) }, 'Rückgängig'),
      view.phase === 'ranking' ? '' : action('Zur Startseite', nav.home));
  }

  function drawHints() {
    const rows = [];
    const { count, tvOpen, asWindow, choices } = displays;
    const needsBoard = !tvOpen || (asWindow && choices.length > 0);
    if (displays.hostOnTv) {
      rows.push(h('p', {}, 'Dieses Fenster liegt gerade auf dem Fernseher. Zieh es mit der Maus auf den Laptop, damit nur du die Lösungen siehst.'));
    } else if (count === 1) {
      rows.push(h('p', {}, 'Es ist nur ein Bildschirm da. Schließe den Fernseher per HDMI an, drücke Windows-Taste + P und wähle „Erweitern“.'),
        tvOpen ? null : button('Brett als Fenster öffnen', () => send(tv.openAsWindow())));
    } else if (needsBoard && choices.length === 1) {
      rows.push(h('p', {}, 'Das Brett ist gerade nicht auf dem Fernseher.'),
        button('Brett auf dem Fernseher zeigen', () => send(tv.open(choices[0].id))));
    } else if (needsBoard) {
      rows.push(h('p', {}, 'Welcher Bildschirm ist der Fernseher?'),
        choices.map(({ id, label }) => button(`Brett zeigen auf: ${label}`, () => send(tv.open(id)))));
    }
    if (saveFailed) {
      rows.push(h('p', { role: 'alert' }, 'Der Spielstand lässt sich gerade nicht speichern. Du kannst weiterspielen, aber lass die App offen.'));
    }
    hints.replaceChildren(...rows.flat().filter(Boolean));
  }

  function editPlayer(index) {
    const { name, score } = view.players[index];
    const input = h('input', { type: 'number', step: 1, value: score, 'aria-label': 'Punktestand' });
    const wantsScore = {};
    dialog({
      title: name,
      body: h('label', { class: 'score-field' }, 'Punktestand', input),
      actions: [
        { label: 'Punkte übernehmen', value: wantsScore, kind: 'primary' },
        { label: `${name} wählt das nächste Feld`, value: true },
        { label: 'Abbrechen', value: null },
      ],
    }).then((answer) => {
      if (answer === wantsScore) dispatch('SET_SCORE', { player: index, score: input.valueAsNumber });
      else if (answer) dispatch('SET_CHOOSER', { player: index });
    });
    input.select();
  }

  function drawPlayers() {
    players.replaceChildren(...view.players.map(({ name, score, chooser }, i) =>
      h('li', { class: chooser ? 'chooser' : null },
        h('span', {}, name),
        h('strong', { class: score < 0 ? 'negative' : null }, formatPoints(score)),
        button('Ändern', () => editPlayer(i), { 'aria-label': `${name} bearbeiten` }))));
  }

  // Links: das Brett zum Anklicken oder das Bild vom Fernseher

  function drawStage() {
    if (view.phase !== 'board') {
      const screen = h('div', {});
      stage.replaceChildren(h('div', { class: 'mirror' }, screen));
      renderTv(screen, { ...view, players: [] });
      return;
    }
    const isWager = (cat, row) => !masked() && view.wagers.some((w) => w.cat === cat && w.row === row);
    stage.replaceChildren(h('div', { class: 'host-board' }, view.categories.map(({ name, cells }, cat) =>
      h('div', { class: 'column' },
        h('div', { class: 'column-name' }, name),
        cells.map(({ value, open }, row) => h('button', {
          type: 'button',
          class: 'cell',
          disabled: !open,
          'aria-label': `${name} ${value}`,
          onclick: (event) => { if (event.detail < 2) dispatch('OPEN', { cat, row }); },
        },
        open ? h('strong', {}, String(value)) : null,
        open && isWager(cat, row) ? h('span', { class: 'extras' }, 'Einsatz-Feld') : null))))));
  }

  // Rechts: die Karte, die nur der Host sieht

  const answerBlock = () => h('div', { class: 'answer' },
    h('small', {}, 'Lösung'),
    masked() && view.phase !== 'solution'
      ? action('Lösung zeigen', reveal)
      : h('p', {}, view.answer));

  const soundRow = (sound, restartLabel) => (sound ? h('div', { class: 'media' }, sound.element,
    button(restartLabel, () => { sound.audio.currentTime = 0; sound.audio.play(); })) : null);

  function stakeForm(submitButtons) {
    const { min, max } = view.stakeLimits;
    const input = h('input', { type: 'number', min, max, step: 1, id: 'stake', 'aria-label': 'Einsatz' });
    const form = h('form', { class: 'stake', novalidate: true, onsubmit: (event) => event.preventDefault() },
      h('label', { for: 'stake' }, `Einsatz (höchstens ${formatPoints(max)})`),
      h('div', { class: 'stake-row' }, input, button('Alles setzen', () => { input.value = max; input.focus(); })),
      h('div', { class: 'actions' }, submitButtons(() => input.valueAsNumber)));
    return { form, input };
  }

  function select(player) {
    if (!view.canAnswer.includes(player)) return;
    selected = player;
    drawCard();
  }

  function judge(correct) {
    if (view.phase !== 'clue' || selected === null) return;
    const player = selected;
    selected = view.isWager ? player : null;
    dispatch('JUDGE', { player, correct });
  }

  const cards = {
    board() {
      const chooser = view.players.find((p) => p.chooser);
      return [
        h('h2', {}, `${chooser.name} wählt`),
        h('p', {}, 'Klick das genannte Feld auf dem Brett an.'),
        view.wagers.length && masked() ? action('Einsatz-Felder zeigen', reveal) : null,
        h('div', { class: 'actions' }, action('Runde beenden', endRound)),
      ];
    },

    wagerIntro() {
      const { name } = view.players.find((p) => p.chooser);
      const { form, input } = stakeForm((amount) => {
        const submit = () => dispatch('STAKE', { amount: amount() });
        return h('button', { type: 'submit', class: 'primary-on-card', onclick: submit }, 'Einsatz festlegen');
      });
      queueMicrotask(() => input.focus());
      return [
        h('h2', {}, view.category),
        h('p', {}, h('b', { 'data-testid': 'wager-player' }, name), ' hat ein Einsatz-Feld gefunden und spielt allein. Frag nach dem Einsatz, bevor die Aufgabe erscheint.'),
        form,
      ];
    },

    clue() {
      const judging = h('div', { class: 'actions judge' },
        action('Richtig', () => judge(true), { class: 'right', disabled: selected === null }),
        action('Falsch', () => judge(false), { class: 'wrong', disabled: selected === null }));
      const shared = [h('h2', {}, `${view.category} für ${formatPoints(view.value)}`), answerBlock(), soundRow(audio, 'Ton von vorn')];
      if (view.isWager) return [...shared, h('h3', {}, `${view.players[selected].name} antwortet`), judging];
      return [
        ...shared,
        h('h3', {}, 'Wer hat zuerst gebuzzert?'),
        h('div', { class: 'buzzers' }, view.players.map(({ name }, i) => button(name, () => select(i), {
          class: 'buzzer',
          disabled: !view.canAnswer.includes(i),
          'aria-pressed': String(selected === i),
        }))),
        judging,
        action('Keiner wusste es', () => dispatch('NOBODY')),
      ];
    },

    solution: () => [
      h('h2', {}, `${view.category} für ${formatPoints(view.value)}`),
      answerBlock(),
      soundRow(audio, 'Ton von vorn'),
      h('div', { class: 'actions' }, action('Weiter', () => dispatch('CONTINUE'), primary)),
    ],

    roundEnd: () => [
      h('h2', {}, `Runde ${view.round + 1} ist vorbei`),
      h('p', {}, view.next === 'finale'
        ? 'Ins Finale kommt, wer mehr als 0 Punkte hat. Punktestände kannst du vorher noch ändern.'
        : 'Lies die Punktestände vor.'),
      h('div', { class: 'actions' }, action(NEXT_LABEL[view.next], () => dispatch('NEXT_ROUND'), primary)),
    ],

    finaleCategory: () => [
      h('h2', {}, `Finale: ${view.category}`),
      h('p', {}, `Es spielen ${view.finalists.join(', ') || 'keine Spieler'}. Alle schreiben jetzt verdeckt ihren Einsatz auf, höchstens ihren Punktestand.`),
      h('div', { class: 'actions' }, action('Aufgabe zeigen', () => dispatch('SHOW_FINALE_CLUE'), primary)),
    ],

    finaleClue: () => [
      h('h2', {}, `Finale: ${view.category}`),
      answerBlock(),
      soundRow(audio, 'Ton von vorn'),
      soundRow(music, 'Musik von vorn'),
      h('p', {}, 'Alle schreiben ihre Lösung auf. Sammle danach die Zettel ein.'),
      h('div', { class: 'actions' }, action('Auflösen', () => dispatch('START_REVEAL'), primary)),
    ],

    finaleReveal() {
      const { form, input } = stakeForm((amount) => [
        action('Richtig', () => dispatch('FINALE_JUDGE', { amount: amount(), correct: true }), { class: 'right' }),
        action('Falsch', () => dispatch('FINALE_JUDGE', { amount: amount(), correct: false }), { class: 'wrong' }),
      ]);
      queueMicrotask(() => input.focus());
      return [
        h('h2', { 'data-testid': 'finale-player' }, `Zettel von ${view.players[view.finalePlayer].name}`),
        answerBlock(),
        soundRow(audio, 'Ton von vorn'),
        form,
      ];
    },

    ranking: () => [
      h('h2', {}, view.ranking.filter((r) => r.place === 1).length > 1 ? 'Gleichstand an der Spitze' : `${view.ranking[0].name} gewinnt`),
      h('ol', { class: 'host-ranking' }, view.ranking.map(({ name, score, place }) =>
        h('li', {}, `${place}. ${name}: ${formatPoints(score)}`))),
      h('div', { class: 'actions' }, action('Spiel beenden', nav.home, primary)),
    ],
  };

  async function endRound() {
    const open = view.categories.flatMap((c) => c.cells).filter((c) => c.open).length;
    const text = open === 1 ? 'Ein Feld ist noch offen und wird nicht mehr gespielt.' : `${open} Felder sind noch offen und werden nicht mehr gespielt.`;
    if (await confirmDialog('Runde beenden?', text, 'Runde beenden')) dispatch('END_ROUND');
  }

  function drawCard() {
    card.replaceChildren(...cards[view.phase]().flat().filter(Boolean));
  }

  function draw() {
    if (!view) return;
    drawHeader();
    drawHints();
    drawPlayers();
    drawStage();
    drawCard();
  }

  function newContent() {
    audio?.stop();
    music?.stop();
    audio = view.audio ? soundButton(view.audio, 'Ton abspielen', 'Ton anhalten') : null;
    music = view.music ? soundButton(view.music, 'Musik abspielen', 'Musik anhalten') : null;
    selected = null;
    revealed = false;
  }

  window.api.onPlay((update) => {
    ({ view, canUndo, saveFailed } = update);
    if (contentKey(view) !== key) {
      key = contentKey(view);
      newContent();
    }
    if (view.phase !== 'finaleClue') music?.stop();
    if (view.isWager && view.phase === 'clue') [selected] = view.canAnswer;
    if (selected !== null && !view.canAnswer.includes(selected)) selected = null;
    draw();
  });

  window.api.onDisplays((update) => {
    if (update.count !== displays.count || update.hostOnTv !== displays.hostOnTv) revealed = false;
    displays = update;
    draw();
  });

  function onKey(event) {
    if (event.repeat || event.altKey || document.querySelector('dialog[open]') || event.target.matches('input')) return;
    const pressed = event.key.toLowerCase();
    if (event.ctrlKey) {
      if (pressed === 'z' && canUndo) send(play.undo());
      return;
    }
    if (view?.phase !== 'clue') return;
    if (/^[1-6]$/.test(pressed)) select(Number(pressed) - 1);
    else if (pressed === 'r') judge(true);
    else if (pressed === 'f') judge(false);
    else if (pressed === 'k' && !view.isWager) dispatch('NOBODY');
  }
  document.addEventListener('keydown', onKey);

  return {
    async mayLeave() {
      if (!saveFailed || (await play.save()).ok) return true;
      return confirmLoss('Der Spielstand lässt sich nicht speichern. Alles seit dem letzten Speichern geht verloren.');
    },
    async leave() {
      document.removeEventListener('keydown', onKey);
      window.api.onPlay(null);
      window.api.onDisplays(null);
      audio?.stop();
      music?.stop();
      await play.leave();
    },
  };
}
