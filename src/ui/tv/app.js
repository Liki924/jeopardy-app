import { fontsReady, renderTv } from './render.js';

const screen = document.createElement('div');
document.body.append(screen);
await fontsReady;
window.tv.onView((view) => renderTv(screen, view));
document.body.dataset.ready = '';
