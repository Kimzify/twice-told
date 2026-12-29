/* The name of the site on the first page. On a large screen it is a wooden sign in the window (render/furniture.js),
   which stays there during the search. On a phone the window is behind the card, so there the name is the title of the card. */

import { $ } from '../state.js';
import { hangSign } from '../render/furniture.js';

export function initBrand() {
  const phone = matchMedia('(max-width: 820px)'); // the same width as in the css
  const [title, below] = [$('#ask h1'), $('#ask .any')];
  const words = [title.textContent, below.textContent];
  const write = () => {
    title.textContent = phone.matches ? 'Twice Told' : words[0];
    below.innerText = phone.matches ? words.join('\n') : words[1];
  };
  write();
  phone.addEventListener('change', write);

  // The sign is painted only once, so the letters must be there first.
  document.fonts.load('700 80px Amiri', 'Twice Told').catch(() => {}).then(hangSign);
}
