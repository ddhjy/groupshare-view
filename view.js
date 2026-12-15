import {linkFragment, payload, webLink, copyLink} from './share-link.js';
import {readGroup} from './reader.js';

const $ = id => document.getElementById(id);
const element = (tag, text) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
};
let current = '', revision = 0;

function status(text, error = false) {
  $('status').classList.toggle('error', error);
  $('status').textContent = text;
}

function render(folder, target) {
  let groups = 0;
  for (const {url, title} of folder.pages) {
    const a = element('a'), label = element('span');
    a.href = url.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = url.href;
    label.append(element('strong', title), element('small', url.href));
    a.append(label);
    target.append(a);
  }
  for (const child of folder.children) {
    const details = element('details'), summary = element('summary'), body = element('div');
    details.open = true;
    summary.append(element('strong', child.name), element('small', child.count + ' 页'));
    groups += 1 + render(child, body);
    details.append(summary, body);
    target.append(details);
  }
  return groups;
}

async function preview(hash, password = '') {
  const token = ++revision;
  current = hash;
  const encrypted = hash.startsWith('enc.');
  $('fallback').hidden = $('list').hidden = $('copy').hidden = true;
  $('fallback').value = $('password').value = '';
  $('list').replaceChildren();
  $('entry').hidden = !!hash;
  $('locked').hidden = !encrypted;
  $('change').hidden = !hash;
  $('unlock').disabled = false;
  $('title').textContent = encrypted ? '加密标签组' : '标签组预览';
  $('info').textContent = encrypted ? '请向分享人索取密码。' : '粘贴旧链接，即可转换为能存进 Notion 的网页链接。';
  $('hint').textContent = '链接在浏览器中解析。未加密的链接包含整组标题和完整网址。';
  status('');
  if (!hash) return;
  if (encrypted && !password) {
    $('copy').hidden = false;
    $('password').focus();
    return;
  }
  $('unlock').disabled = true;
  status('正在读取标签组…');
  try {
    const group = await readGroup(hash, password);
    if (token !== revision) return;
    const fragment = document.createDocumentFragment();
    const nested = render(group, fragment);
    $('title').textContent = group.name;
    $('info').textContent = (nested ? nested + ' 个子组 · ' : '') + group.count + ' 页';
    $('list').append(fragment);
    $('locked').hidden = true;
    $('list').hidden = $('copy').hidden = false;
    $('hint').textContent = '点击网页可在新标签中打开。要还原整组，请将链接粘贴到 Dia 的 GroupShare 扩展中，选择「展开整组」。';
    status('');
  } catch {
    if (token !== revision) return;
    if (encrypted) {
      $('unlock').disabled = false;
      $('password').focus();
      status('密码不正确或链接已损坏，请核对后再试。', true);
    } else {
      $('entry').hidden = false;
      status('无法读取标签组，请重新粘贴完整链接。', true);
    }
  }
}
function start() {
  $('input').value = '';
  const raw = location.hash.slice(1);
  const hash = payload(raw);
  preview(hash);
  if (raw && !hash) status('链接格式有误，请粘贴完整链接。', true);
}
$('read').onclick = () => {
  const hash = payload(linkFragment($('input').value));
  if (!hash) return status('请粘贴包含完整标签组的链接。', true);
  preview(hash);
};
$('change').onclick = () => {
  history.replaceState(null, '', location.pathname);
  start();
  $('input').focus();
};
$('unlock').onclick = () => preview(current, $('password').value);
$('password').onkeydown = e => { if (e.key === 'Enter') $('unlock').click(); };
$('copy').onclick = async () => {
  const token = revision, href = webLink(current);
  try {
    await copyLink(href, $('title').textContent);
    if (revision === token) status('已复制网页链接，可直接粘贴到 Notion。');
  } catch {
    if (revision !== token) return;
    $('fallback').hidden = false;
    $('fallback').value = href;
    $('fallback').select();
    status('请手动复制下方的完整链接。');
  }
};
window.addEventListener('hashchange', start);
start();
