// The viewer address, the gs2. prefix and the groupshare: Markdown tag keep
// their names from before the rename to Wrap: shared links, exported files
// and the hosted viewer all depend on them.
export const viewer = 'https://ddhjy.github.io/groupshare-view/';

// Markdown editors can escape underscores. Accept escapes only within
// a complete, single Wrap payload, never rewrite ordinary URLs.
export function payload(value) {
  if (typeof value !== 'string' || value.length > 8 * 1024 * 1024) return '';
  const clean = value.replace(/(?:\\|%5[cC])([_-])/g, '$1');
  return /^(?:gs2\.[\w-]+|enc\.[\w-]+\.[\w-]+\.[\w-]+)$/.test(clean) ? clean : '';
}

export function linkFragment(input) {
  const text = input.trim();
  const tag = text.match(/<!-- groupshare:([^\s<>]+) -->/);
  if (tag) return payload(tag[1]) || tag[1];
  const anchor = text.match(/^\[.*\]\(<?(?:https|chrome-extension):\/\/[^\s#]*#([^\s)>]+)>?\)$/i);
  if (anchor) return payload(anchor[1]);
  const raw = text.slice(text.indexOf('#') + 1);
  return payload(raw) || raw;
}

export function webLink(hash) {
  const data = payload(hash);
  if (!data) throw new Error('请使用完整的 Wrap 链接。');
  return viewer + '#' + data;
}

// Text fields get the exact URL. Rich editors get one named hyperlink.
export async function copyLink(url, title) {
  const hash = payload(linkFragment(url));
  const href = webLink(hash);
  if (navigator.clipboard?.write && globalThis.ClipboardItem) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = hash.startsWith('enc.') ? 'Wrap 加密标签组' : title || 'Wrap 标签组';
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([href], {type:'text/plain'}),
        'text/html': new Blob([link.outerHTML], {type:'text/html'})
      })]);
      return;
    } catch { /* The browser may allow plain text only. */ }
  }
  await navigator.clipboard.writeText(href);
}
