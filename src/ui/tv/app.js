import { renderTv } from './render.js';

const screen = document.createElement('div');
document.body.append(screen);
window.tv.onView((view) => renderTv(screen, view));
document.body.dataset.ready = '';
