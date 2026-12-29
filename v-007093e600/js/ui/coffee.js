/* "Buy me a coffee": a book in the pile on the first page, with a normal link to our page at Ko-fi.
   The server takes the "hidden" away only when it knows its address (front.py). */

import { $ } from '../state.js';
import { click } from './track.js';

export function initCoffee() {
  $('#coffee').onclick = () => click('buy me a coffee');
}
