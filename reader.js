// Read-only GroupShare link viewer. The URL fragment stays in the browser.
import {payload} from './share-link.js';

const maxBytes = 4 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true});
function requireValid(ok) {
  if (!ok) throw new Error('链接不完整或格式有误，请复制完整链接后再试。');
}
function bytes(data) {
  requireValid(/^[\w-]+$/.test(data));
  return Uint8Array.from(atob(data.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
}

async function unlock(hash, password) {
  const [, salt, nonce, ciphertext] = hash.split('.');
  requireValid(salt.length === 22 && nonce.length === 16);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password),
    'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name:'PBKDF2', salt:bytes(salt), iterations:100000, hash:'SHA-256'
  }, base, {name:'AES-GCM', length:256}, false, ['decrypt']);
  return decoder.decode(await crypto.subtle.decrypt({
    name:'AES-GCM', iv:bytes(nonce)
  }, key, bytes(ciphertext)));
}

async function unpack(raw) {
  if (raw.startsWith('{')) return JSON.parse(raw);
  if (!raw.startsWith('gs2.')) return JSON.parse(decoder.decode(bytes(raw)));
  const stream = new Blob([bytes(raw.slice(4))]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('标签组内容过大。');
    }
    chunks.push(value);
  }
  return JSON.parse(decoder.decode(await new Blob(chunks).arrayBuffer()));
}

function label(text, fallback) {
  requireValid(text == null || (typeof text === 'string' && text.length <= 4096));
  return text?.trim() || fallback;
}

export async function readGroup(fragment, password) {
  let raw = payload(fragment);
  requireValid(raw);
  if (raw.startsWith('enc.')) {
    requireValid(password);
    raw = await unlock(raw, password);
  }
  let data = await unpack(raw);
  // An older, encrypted GroupShare export may contain just one group.
  if (!data.v && Array.isArray(data.u ?? data.urls)) {
    const name = data.t ?? data.title;
    data = {v:2, name, groups:[{title:name}], tabs:(data.u ?? data.urls).map(url => ({url, group:0}))};
  }
  const groups = data.groups ?? [];
  requireValid(data.v === 2 && Array.isArray(groups) && groups.length <= 5000 &&
    Array.isArray(data.tabs) && data.tabs.length > 0 && data.tabs.length <= 5000);
  const folder = (name, depth) => ({name, depth, pages:[], children:[], count:0});
  const root = folder(label(data.name, '共享标签组'), 0);
  const nodes = [];
  for (const group of groups) {
    const id = group.parent;
    requireValid(id === undefined || (Number.isInteger(id) && id >= 0 && id < nodes.length));
    const parent = id === undefined ? root : nodes[id];
    requireValid(parent.depth <= 32);
    const child = folder(label(group.title, '标签组'), parent.depth + 1);
    nodes.push(child);
    parent.children.push(child);
  }
  for (const tab of data.tabs) {
    const id = tab.group ?? -1;
    requireValid(Number.isInteger(id) && id >= -1 && id < nodes.length);
    requireValid(typeof tab.url === 'string' && tab.url.length <= 65536 &&
      /^https?:\/\//i.test(tab.url) && !/[\u0000-\u001f]/.test(tab.url));
    const url = new URL(tab.url);
    requireValid(['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password);
    (nodes[id] ?? root).pages.push({url, title:label(tab.title, url.hostname)});
  }
  for (const node of [root, ...nodes].reverse()) {
    node.count = node.pages.length + node.children.reduce((n, child) => n + child.count, 0);
  }
  return root.children.length === 1 && !root.pages.length && root.children[0].name === root.name
    ? root.children[0] : root;
}
