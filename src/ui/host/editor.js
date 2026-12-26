import {
  MAX_CATEGORIES, MIN_CATEGORIES, VALUES, categoryName, clueAt, isFilled, progress, toggleWager,
} from '../../shared/game.js';
import { attempt, button, clearNotice, confirmLoss, dialog, h, showNotice } from '../lib/dom.js';
import { canPlayAudio, canShowImage, soundButton } from '../lib/sound.js';
import { renderTv } from '../tv/render.js';

const SAVE_DELAY = 400;

const MEDIA = {
  image: { kind: 'image', noun: 'Bild', check: canShowImage, broken: 'Das Bild lässt sich nicht anzeigen. Speichere es als JPG oder PNG und versuche es noch mal.' },
  audio: { kind: 'audio', noun: 'Ton', check: canPlayAudio, broken: 'Der Ton lässt sich nicht abspielen. Speichere ihn als MP3 und versuche es noch mal.' },
  music: { kind: 'audio', noun: 'Musik', check: canPlayAudio, broken: 'Die Musik lässt sich nicht abspielen. Speichere sie als MP3 und versuche es noch mal.' },
};

export async function showEditor(root, nav, gameId) {
  let game = await attempt(() => window.api.games.load(gameId));
  if (!game) {
    root.append(h('main', { class: 'home' }, button('Alle Spiele', nav.home)));
    return null;
  }

  let tab = 0; // 0 und 1 sind die Runden, 'finale' das Finale
  let selected = { cat: 0, row: 0 };
  let sounds = [];

  const media = (name) => `app://media/${game.id}/${name}`;
  const ref = () => ({ round: tab, ...selected });
  const clue = () => (tab === 'finale' ? game.finale.clue : clueAt(game, ref()));
  const taskName = () => (tab === 'finale'
    ? { category: game.finale.category.trim() || 'Finale' }
    : { category: categoryName(game, tab, selected.cat), value: VALUES[tab][selected.row] });

  // Speichern

  const unsaved = h('p', { class: 'unsaved', role: 'alert', hidden: true },
    'Deine letzten Änderungen sind noch nicht gespeichert. Prüfe, ob auf dem Laptop Speicherplatz frei ist.');
  let timer = null;
  let saving = Promise.resolve(true);

  async function save() {
    try {
      await window.api.games.save(game);
      unsaved.hidden = true;
      return true;
    } catch {
      unsaved.hidden = false;
      timer ??= setTimeout(flush, SAVE_DELAY * 10);
      return false;
    }
  }

  /** Speichert Ausstehendes sofort. Liefert false, wenn das nicht ging. */
  function flush() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      saving = save();
    }
    return saving;
  }

  function changed() {
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
    updateProgress();
  }

  // Kopf mit Name und Spielgröße

  const progressText = h('p', { class: 'progress' });
  function updateProgress() {
    const { filled, total } = progress(game);
    progressText.textContent = `${filled} von ${total} ausgefüllt`;
  }

  const setting = (key, convert) => (event) => {
    game.settings[key] = convert(event.target);
    if (tab === 1 && game.settings.rounds === 1) tab = 0;
    if (tab === 'finale' && !game.settings.finale) tab = 0;
    selected.cat = Math.min(selected.cat, game.settings.categories - 1);
    changed();
    draw();
  };

  const select = (label, key, options, convert) => h('label', {}, label,
    h('select', { value: String(game.settings[key]), onchange: setting(key, (e) => convert(e.value)) },
      options.map(([value, text]) => h('option', { value }, text))));

  const counts = Array.from({ length: MAX_CATEGORIES - MIN_CATEGORIES + 1 }, (_, i) => String(MIN_CATEGORIES + i));
  const settings = h('div', { class: 'settings' },
    select('Runden', 'rounds', [['1', '1'], ['2', '2']], Number),
    select('Kategorien', 'categories', counts.map((n) => [n, n]), Number),
    h('label', {},
      h('input', { type: 'checkbox', checked: game.settings.finale, onchange: setting('finale', (e) => e.checked) }),
      'Mit Finale'),
    select('Einsatz-Felder', 'wagerMode', [['random', 'zufällig verteilen'], ['manual', 'selbst festlegen']], String));

  const tabs = h('div', { role: 'tablist', class: 'tabs' });
  function drawTabs() {
    const names = [[0, 'Runde 1']];
    if (game.settings.rounds === 2) names.push([1, 'Runde 2']);
    if (game.settings.finale) names.push(['finale', 'Finale']);
    tabs.replaceChildren(...names.map(([key, name]) => h('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(tab === key),
      onclick: () => { tab = key; draw(); },
    }, name)));
  }

  // Brett

  const stage = h('div', { class: 'editor-stage' });

  function cell(cat, row) {
    const target = { round: tab, cat, row };
    const content = clueAt(game, target);
    const isSelected = selected.cat === cat && selected.row === row;
    const extras = [content.image && 'Bild', content.audio && 'Ton',
      content.wager && game.settings.wagerMode === 'manual' && 'Einsatz'].filter(Boolean);
    return h('button', {
      type: 'button',
      class: `cell${isFilled(content) ? ' filled' : ''}`,
      'aria-label': `${categoryName(game, tab, cat)} ${VALUES[tab][row]}`,
      'aria-description': isFilled(content) ? 'ausgefüllt' : 'unvollständig',
      'aria-pressed': String(isSelected),
      onclick: () => {
        selected = { cat, row };
        draw();
        card.querySelector('textarea').focus();
      },
    },
    h('strong', {}, String(VALUES[tab][row])),
    h('span', { class: 'excerpt' }, content.text),
    extras.length ? h('span', { class: 'extras' }, extras.join(', ')) : null);
  }

  function drawBoard() {
    if (tab === 'finale') {
      stage.replaceChildren(h('label', { class: 'finale-category' }, 'Kategorie des Finales',
        h('input', {
          type: 'text',
          value: game.finale.category,
          placeholder: 'Zum Beispiel Weltall',
          oninput: (event) => { game.finale.category = event.target.value; changed(); updateCardTitle(); },
        }),
        h('p', {}, 'Die Spieler sehen zuerst nur die Kategorie und schreiben ihren Einsatz auf.')));
      return;
    }
    const { categories } = game.rounds[tab];
    const columns = Array.from({ length: game.settings.categories }, (_, cat) => h('div', { class: 'column' },
      h('textarea', {
        rows: 2,
        'aria-label': `Name der Kategorie ${cat + 1}`,
        placeholder: `Kategorie ${cat + 1}`,
        value: categories[cat].name,
        onkeydown: (event) => { if (event.key === 'Enter') event.preventDefault(); },
        oninput: (event) => {
          categories[cat].name = event.target.value.replace(/\n/g, ' ');
          changed();
          redrawCells(cat);
          updateCardTitle();
        },
      }),
      VALUES[tab].map((_, row) => cell(cat, row))));
    stage.replaceChildren(h('div', { class: `editor-board columns-${game.settings.categories}` }, columns));
  }

  function redrawCells(cat) {
    stage.querySelectorAll('.column')[cat].querySelectorAll('.cell')
      .forEach((old, row) => old.replaceWith(cell(cat, row)));
  }

  // Karte mit der Aufgabe

  const card = h('section', { class: 'cue-card', 'aria-label': 'Ausgewähltes Feld' });

  const cardTitle = h('h2', {});
  function updateCardTitle() {
    const { category, value } = taskName();
    cardTitle.textContent = value ? `${category} für ${value}` : `Finale: ${category}`;
  }

  const textField = (label, hint, key, rows) => h('label', {}, h('span', {}, label), h('small', { 'aria-hidden': 'true' }, hint),
    h('textarea', {
      rows,
      'aria-label': label,
      value: clue()[key],
      oninput: (event) => {
        clue()[key] = event.target.value;
        changed();
        if (tab !== 'finale') redrawCells(selected.cat);
      },
    }));

  function setMedia(where, slot, name) {
    if (slot === 'music') game.finale.music = name;
    else where()[slot] = name;
    changed();
    draw();
  }

  function mediaField(slot) {
    const { kind, noun, check, broken } = MEDIA[slot];
    const name = slot === 'music' ? game.finale.music : clue()[slot];
    const target = tab === 'finale' ? null : ref();
    const where = () => (target ? clueAt(game, target) : game.finale.clue);

    const pick = () => attempt(async () => {
      clearNotice();
      const picked = await window.api.media.pick(game.id, kind);
      if (!picked) return;
      if (await check(media(picked))) setMedia(where, slot, picked);
      else showNotice(broken);
    });

    if (!name) return h('div', { class: 'media' }, button(`${noun} auswählen`, pick));

    let preview;
    if (kind === 'image') {
      preview = h('img', { src: media(name), alt: 'Bild zur Aufgabe' });
    } else {
      const sound = soundButton(media(name), `${noun} anhören`, `${noun} anhalten`);
      sounds.push(sound);
      preview = sound.element;
    }
    return h('div', { class: 'media' }, preview,
      button(`${noun} ersetzen`, pick),
      button(`${noun} entfernen`, () => setMedia(where, slot, null)));
  }

  const wagerField = () => h('label', { class: 'check' },
    h('input', {
      type: 'checkbox',
      'aria-label': 'Einsatz-Feld',
      checked: clue().wager,
      onchange: (event) => {
        try {
          game = toggleWager(game, ref());
          clearNotice();
          changed();
          draw();
        } catch (error) {
          event.target.checked = false;
          showNotice(error.message);
        }
      },
    }),
    'Verstecktes Einsatz-Feld');

  function preview() {
    const { text, answer, image, audio } = clue();
    const view = {
      phase: 'clue', ...taskName(), text, image: image && media(image), hasAudio: Boolean(audio), answer: null, players: [],
    };
    const screen = h('div', {});
    const toggle = (event) => {
      view.phase = view.phase === 'clue' ? 'solution' : 'clue';
      view.answer = view.phase === 'solution' ? answer : null;
      event.target.textContent = view.answer === null ? 'Lösung zeigen' : 'Lösung verdecken';
      renderTv(screen, view);
    };
    dialog({
      title: 'So sieht es auf dem Fernseher aus',
      wide: true,
      body: h('div', { class: 'preview' }, screen),
      actions: [{ label: 'Lösung zeigen', onclick: toggle }, { label: 'Schließen', value: null }],
    });
    renderTv(screen, view);
  }

  function next() {
    const { categories } = game.settings;
    const index = (selected.cat * 5 + selected.row + 1) % (categories * 5);
    selected = { cat: Math.floor(index / 5), row: index % 5 };
    draw();
    card.querySelector('textarea').focus();
  }

  function drawCard() {
    sounds.forEach((sound) => sound.stop());
    sounds = [];
    updateCardTitle();
    const inFinale = tab === 'finale';
    card.replaceChildren(...[
      cardTitle,
      textField('Aufgabe', 'Steht auf dem Fernseher', 'text', 4),
      textField('Lösung', 'Siehst nur du, bis sie aufgelöst wird', 'answer', 2),
      mediaField('image'),
      mediaField('audio'),
      inFinale ? h('div', { class: 'music' }, h('small', {}, 'Läuft, während alle ihre Lösung aufschreiben'), mediaField('music')) : null,
      !inFinale && game.settings.wagerMode === 'manual' ? wagerField() : null,
      h('div', { class: 'actions' }, button('Vorschau', preview), inFinale ? null : button('Nächstes Feld', next)),
    ].filter(Boolean));
  }

  function draw() {
    drawTabs();
    drawBoard();
    drawCard();
    updateProgress();
  }

  root.append(h('main', { class: 'editor' },
    h('header', {},
      button('Alle Spiele', nav.home),
      h('input', {
        type: 'text',
        class: 'title',
        'aria-label': 'Name des Spiels',
        value: game.title,
        oninput: (event) => { game.title = event.target.value; changed(); },
      }),
      unsaved,
      button('Spielen', () => nav.setup(game.id), { class: 'primary' })),
    h('div', { class: 'editor-bar' }, tabs, settings, progressText),
    stage,
    card));
  draw();

  return {
    mayLeave: async () => await flush() || confirmLoss('Deine letzten Änderungen lassen sich nicht speichern und gehen verloren.'),
    async leave() {
      sounds.forEach((sound) => sound.stop());
      clearTimeout(timer);
      await window.api.games.clean(gameId).catch(() => {});
    },
  };
}
