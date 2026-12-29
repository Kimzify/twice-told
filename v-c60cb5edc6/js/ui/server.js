/* Every word to the server goes through here. On GitHub Pages the page and the server have different addresses.
   Many browsers block cookies between two addresses, so the page shows a pass itself. It gets the pass
   for the code in the invite link, and keeps it in this browser. Without an invite you are a guest. The site
   can be open to guests or not: the server decides that.

   There can be two servers, and the first one is not always on. The page uses the first one that lets it in.
   The first one is our own computer, so guests only ask the last one. */

const PASS = 'twice-told pass';
const CODE = 'twice-told invite';
const STORIES = 'twice-told stories'; // privacy.html reads this too

// Without an address, the server that gave us this page is the one to ask.
const servers = () => (document.body.dataset.server || '').split(' ');
const PATIENCE = 8000; // how long to wait for a server when there is another one to ask

// Some browsers refuse to keep anything. Then the invite link has to be opened again next time.
const kept = {
  get(name) {
    try {
      return localStorage.getItem(name) ?? '';
    } catch {
      return '';
    }
  },
  set(name, value) {
    try {
      if (value) localStorage.setItem(name, value);
      else localStorage.removeItem(name);
    } catch {
      // Nothing to do: the pass still works until the page closes.
    }
  },
};

let here = ''; // the server that let us in
let pass = '';
let code = '';
let guest = null; // null: the server has not said it yet
let asking = null;

function post(server, path, body, signal) {
  const headers = { 'Content-Type': 'application/json' };
  if (pass) headers.Authorization = `Bearer ${pass}`;
  return fetch(server + path, { method: 'POST', headers, body: JSON.stringify(body), signal });
}

export async function send(path, body) {
  try {
    return await post(here, path, body);
  } catch (e) {
    asking = null; // this server is gone: look for one again next time
    throw e;
  }
}

// The number of a saved story, never its words. With it, the person can delete the story on the privacy page.
export function remember(id) {
  let stories = [];
  try {
    stories = JSON.parse(kept.get(STORIES) || '[]');
  } catch {
    // Broken: start again.
  }
  kept.set(STORIES, JSON.stringify([...stories, { id, server: here, time: Date.now() }]));
}

function findInvite() {
  code ||= window.invite || kept.get(CODE);
  pass ||= kept.get(PASS);
}

async function knock() {
  findInvite();
  kept.set(CODE, code); // so that a reload before the answer does not lose the invite
  let answer = 'offline';
  const mine = code || pass ? servers() : servers().slice(-1);
  for (const [i, server] of mine.entries()) {
    const last = i === mine.length - 1; // it may need time to wake up, so it gets all the time
    answer = await ask(server, last ? undefined : AbortSignal.timeout?.(PATIENCE));
    if (answer === 'open') break;
  }
  if (answer !== 'open' && answer !== 'closed') return answer;
  if (answer === 'closed') pass = '';
  code = window.invite = '';
  kept.set(CODE, '');
  kept.set(PASS, pass);
  return answer;
}

async function ask(server, signal) {
  try {
    const reply = await post(server, '/api/join', { code }, signal);
    if (!reply.ok) return reply.status === 403 ? 'closed' : 'broken';
    const door = await reply.json();
    pass = server ? door.pass : ''; // on the same address, our cookie does this
    guest = Boolean(door.guest);
    here = server;
    return 'open';
  } catch {
    return 'offline';
  }
}

// May this browser search? The question also wakes the server, while the person is still writing.
export function enter() {
  asking ??= knock().then(answer => {
    if (answer === 'offline' || answer === 'broken') asking = null; // ask again next time
    return answer;
  });
  return asking;
}

// Is this somebody without an invite? A guess from what the browser has, until the server has said it.
export function isGuest() {
  findInvite();
  return guest ?? Boolean(document.body.dataset.server && !code && !pass);
}
