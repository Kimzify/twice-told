/* Counts what happens on the page, for the visitor statistics (Umami). The server adds Umami's script only when
   statistics are turned on. Never give this a story, a scene, a book or anything a person typed.

   Names: "click: …" for a button, "problem: …" for anything that went wrong, and a plain word for a result. */

const script = () => document.querySelector('script[data-website-id]');
const early = []; // what happened before Umami's script arrived

export function track(name, data) {
  try {
    if (window.umami) window.umami.track(name, data);
    else if (script() && early.length < 30) early.push([name, data]);
  } catch {
    // Statistics must never break the page.
  }
}

export const problem = (what, data) => track(`problem: ${what}`, data);
export const click = (what, data) => track(`click: ${what}`, data);

// Only our own file and line. The message of an error could hold words of a story.
export const placeOf = text => String(text ?? '').match(/\/(js\/[\w/-]+\.js(?::\d+)?)/)?.[1] ?? 'unknown';

// Errors nobody expected. The same one is counted once, because a broken picture can fail 60 times a second.
export function watchForErrors() {
  const seen = new Set();
  const report = (kind, where) => {
    const key = `${kind} ${where}`;
    if (seen.has(key) || seen.size >= 5) return;
    seen.add(key);
    problem('page error', { kind, where });
  };
  addEventListener('error', e => {
    if (e.message) report(e.error?.name ?? 'Error', placeOf(e.error?.stack ?? `${e.filename}:${e.lineno}`));
  });
  addEventListener('unhandledrejection', e => report(e.reason?.name ?? 'Error', placeOf(e.reason?.stack)));
  script()?.addEventListener('load', () => {
    for (const [name, data] of early.splice(0)) track(name, data);
  });
}
