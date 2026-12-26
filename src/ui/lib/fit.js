const LARGEST = 0.13; // Anteil der Höhe des Fernsehbilds
const SMALLEST_UNBROKEN = 0.026;

function largestFitting(fits, low, high) {
  let best = low;
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (fits(middle)) {
      best = middle;
      low = middle;
    } else {
      high = middle;
    }
  }
  return best;
}

/** Vergrößert den Text eines Kastens so weit, wie er hineinpasst. */
function fit(box, screenHeight) {
  const text = box.firstElementChild;
  const fits = (size) => {
    text.style.fontSize = `${size}px`;
    return text.scrollWidth <= box.clientWidth && text.offsetHeight <= box.clientHeight;
  };
  const largest = screenHeight * (Number(box.dataset.fit) || LARGEST);
  const readable = Math.min(screenHeight * SMALLEST_UNBROKEN, largest);
  // Wörter erst trennen, wenn die Schrift sonst zu klein für die Couch würde.
  text.style.overflowWrap = 'normal';
  const smallest = fits(readable) ? readable : 1;
  if (smallest === 1) text.style.overflowWrap = 'anywhere';
  text.style.fontSize = `${largestFitting(fits, smallest, largest)}px`;
}

export function fitAll(root) {
  const height = Math.min(root.clientHeight, root.clientWidth * 0.75);
  root.querySelectorAll('[data-fit]').forEach((box) => fit(box, height));
}
