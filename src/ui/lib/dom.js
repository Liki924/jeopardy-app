const PROPERTIES = new Set(['value', 'checked', 'disabled', 'selected']);

/** Baut ein Element. Texte landen immer als Text im Dokument, nie als HTML. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (PROPERTIES.has(key)) element[key] = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  // Eine Auswahl kann ihren Wert erst annehmen, wenn es die Optionen gibt.
  if (tag === 'select' && 'value' in props) element.value = props.value;
  return element;
}

/** Läuft die Aktion noch, zählt ein weiterer Klick nicht. */
export function once(work) {
  let running = false;
  return async (event) => {
    if (running) return;
    running = true;
    try {
      await work(event);
    } finally {
      running = false;
    }
  };
}

export const button = (label, onclick, props = {}) =>
  h('button', { type: 'button', ...props, onclick: once(onclick), class: props.class ?? 'quiet' }, label);

/** Zeigt einen Dialog und liefert den Wert der gewählten Schaltfläche, beim Abbrechen null. */
export function dialog({ title, body, actions, wide = false }) {
  return new Promise((resolve) => {
    let answer = null;
    const close = (value) => {
      answer = value;
      element.close();
    };
    const element = h('dialog', { 'aria-label': title, class: wide ? 'wide' : null },
      h('h2', {}, title),
      body,
      h('div', { class: 'actions' }, actions.map(({ label, value, kind, onclick }) =>
        button(label, onclick ?? (() => close(typeof value === 'function' ? value() : value)), { class: kind ?? 'quiet' }))));
    element.addEventListener('close', () => {
      element.remove();
      resolve(answer);
    });
    document.body.append(element);
    element.showModal();
  });
}

export const confirmDialog = async (title, text, okLabel) => (await dialog({
  title,
  body: h('p', {}, text),
  actions: [{ label: okLabel, value: true, kind: 'danger' }, { label: 'Abbrechen', value: null }],
})) === true;

export const confirmLoss = (text) => confirmDialog('Trotzdem verlassen?', text, 'Ohne Speichern verlassen');

let notice = null;

export function clearNotice() {
  notice?.remove();
  notice = null;
}

/** Ein Hinweis am unteren Rand. Er bleibt stehen, bis er geschlossen oder ersetzt wird. */
export function showNotice(text) {
  clearNotice();
  notice = h('div', { class: 'notice', role: 'alert' }, h('p', {}, text), button('Hinweis schließen', clearNotice));
  document.body.append(notice);
}

/** Führt eine Aktion aus und zeigt einen Fehler als Hinweis. Liefert undefined, wenn sie fehlschlug. */
export async function attempt(work) {
  try {
    return await work();
  } catch (error) {
    showNotice(error.message);
    return undefined;
  }
}

export const formatPoints = (points) => `${points < 0 ? '−' : ''}${Math.abs(points).toLocaleString('de-DE')}`;
