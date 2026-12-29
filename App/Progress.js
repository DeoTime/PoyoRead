// How two copies of what you have read become one. The site's pages, the saved chapters and the app
// each keep a copy, and any of them can be behind, so both sides join copies with this rule.
//   { title: { at: time, path: last chapter, next: the one after it, chapters: { number: [page, pages, finished] }, info, removedAt } }
// A title taken off the list stays behind without a path or chapters, so an older copy can't bring it back.
globalThis.comixJoinProgress = (a, b) => {
  const MOST_TITLES = 400;
  const joined = { ...a };
  for (const [title, theirs] of Object.entries(b)) {
    const ours = joined[title];
    if (!ours) { joined[title] = theirs; continue; }
    const [older, newer] = theirs.at >= ours.at ? [ours, theirs] : [theirs, ours];
    const removedAt = Math.max(older.removedAt || 0, newer.removedAt || 0);
    const [info] = [newer.info, older.info].filter(Boolean).sort((x, y) => (y.checked || 0) - (x.checked || 0));
    joined[title] = {
      ...newer, ...(removedAt && { removedAt }), ...(info && { info }),
      chapters: { ...(older.at > removedAt ? older.chapters : {}), ...newer.chapters },
    };
  }
  return Object.fromEntries(Object.entries(joined).sort((x, y) => y[1].at - x[1].at).slice(0, MOST_TITLES));
};
// The same for copies kept as text, which is how the app holds them (see ReadingProgress.swift).
globalThis.comixJoinProgressText = (a, b) => JSON.stringify(globalThis.comixJoinProgress(JSON.parse(a), JSON.parse(b)));
