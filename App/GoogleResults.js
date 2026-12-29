// Runs in a hidden web view that shows a Google results page. It reports which of the site's titles
// Google found, best first. comixGoogle holds the site's host and the number of this search.
(async () => {
  const { site, id } = globalThis.comixGoogle;
  const send = (answer) => webkit.messageHandlers.comixGoogle.postMessage(JSON.stringify({ id, ...answer }));
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));

  // Google asks some visitors to agree to something or prove they are human. That is not ours to answer.
  if (!location.pathname.startsWith('/search')) { send({ problem: 'blocked' }); return; }

  // Google hides where its links go, but prints the address: "https://comix.li › title › w2399-omniscient-re...".
  const host = site.replace(/\./g, '\\.');
  const printed = new RegExp(`(?:^|[^\\w.-])${host} › title(?: › ([\\w-]+))?`);
  const linked = new RegExp(`https?://${host}/title/([\\w-]+)`);
  const find = () => {
    const found = [];
    for (const link of document.querySelectorAll('a[href]')) {
      const heading = link.querySelector('h3, [role="heading"]')?.textContent;
      const address = heading && (link.textContent.match(printed) || decodeURIComponent(link.href.replace(/%(?![\da-f]{2})/gi, '%25')).match(linked));
      if (!address) continue;
      // A title starts with its short code, which is all the site needs. Chapters and cut-off addresses only give a name.
      const part = address[1] || '';
      const isChapter = /^\d+-(?:vol|chapter|ch)\b/.test(part);
      const name = heading.replace(/\s+-\s+Comix$/i, '').replace(/\s+·\s+(?:Vol|Ch)\..*$/i, '').replace(/^(?:Vol|Ch)\.\S+\s+-\s+/i, '').trim();
      found.push(!part || isChapter ? { name } : { code: part.split('-')[0], name });
    }
    return found;
  };
  let found = [], last = -1;
  for (const end = Date.now() + 6000; Date.now() < end; await pause(100)) {
    found = find();
    if (found.length && found.length === last) break;   // the list has stopped growing
    last = found.length;
    if (!found.length && /did not match any documents/i.test(document.body.textContent)) break;
  }
  send({ found });
})();
