import { button } from './dom.js';

/** Schaltfläche, die einen Ton abspielt und anhält. stop() hält ihn beim Verlassen der Ansicht an. */
export function soundButton(url, playLabel, pauseLabel, props) {
  const audio = new Audio(url);
  const element = button(playLabel, () => (audio.paused ? audio.play() : audio.pause()), props);
  const update = () => { element.textContent = audio.paused ? playLabel : pauseLabel; };
  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, update);
  return {
    element,
    audio,
    stop: () => audio.pause(),
  };
}

const PATIENCE = 10_000;

function within(promise) {
  return Promise.race([promise, new Promise((_, reject) => { setTimeout(reject, PATIENCE); })]);
}

export const canShowImage = (url) => {
  const image = new Image();
  image.src = url;
  return within(image.decode()).then(() => true, () => false);
};

export const canPlayAudio = (url) => {
  const audio = new Audio();
  const loaded = new Promise((resolve, reject) => {
    audio.addEventListener('loadeddata', resolve);
    audio.addEventListener('error', reject);
  });
  audio.preload = 'auto';
  audio.src = url;
  return within(loaded).then(() => true, () => false);
};
