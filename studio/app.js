'use strict';
const $ = id => document.getElementById(id);
const fields = ['slug', 'title', 'category', 'tags', 'description', 'body'];
const body = $('body');
const preview = $('preview');
const site = 'https://jjjk994.github.io/posts/';
let token, posts = [], opened = null, saved = '', busy = false;
let previewTimer, revision = 0, activePreview;
const snapshot = () => JSON.stringify(fields.map(id => $(id).value));
const dirty = () => saved !== '' && snapshot() !== saved;
const isBusy = () => busy || !token;
const splitTags = () => [...new Set($('tags').value.split(/[,，、;；\n]/).map(x => x.trim()).filter(Boolean))];
const payload = () => Object.fromEntries(fields.map(id => [id, id === 'tags' ? splitTags() : id === 'body' ? body.value : $(id).value.trim()]));
const address = slug => site + encodeURIComponent(slug) + '/';

async function api(path, data, signal) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: data ? { 'Content-Type': 'application/json', 'x-studio-token': token } : {},
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store', signal
  });
  let result;
  try { result = await response.json(); }
  catch { throw new Error('服务没有返回有效内容，请检查本地写作台是否正在运行。'); }
  if (!response.ok || result.error) throw new Error(result.error || '请求没有完成，请稍后重试。');
  return result;
}
function message(text = '', ok = false, link = '') {
  const panel = $('feedback');
  panel.hidden = !text;
  panel.toggleAttribute('data-ok', ok);
  panel.textContent = text;
  if (link) {
    const a = document.createElement('a');
    a.href = link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = '查看公开文章 ↗';
    panel.append(a);
  }
}
function status(label) {
  $('status').textContent = label || (dirty() ? '有未保存的修改' : opened ? opened.draft ? '草稿已保存' : '已发布' : '尚未编辑');
  $('status').toggleAttribute('data-dirty', dirty());
}
function lock(value, label) {
  busy = value;
  for (const id of ['workspace','posts','save','publish','create']) $(id).disabled = isBusy();
  status(label);
}
function fillMenu() {
  const picker = $('posts');
  picker.replaceChildren(new Option('打开文章', ''));
  for (const draft of [true, false]) {
    const group = document.createElement('optgroup');
    group.label = draft ? '草稿' : '已发布';
    posts.forEach((post, index) => {
      if (!!post.draft === draft) group.append(new Option(post.title || post.slug, String(index)));
    });
    if (group.children.length) picker.append(group);
  }
  const categories = new Set(posts.map(x => x.category).filter(Boolean));
  $('categories').replaceChildren(...Array.from(categories, name => new Option(name, name)));
  picker.value = opened ? String(posts.indexOf(opened)) : '';
}
function defaultSlug() {
  const d = new Date();
  const stamp = [d.getFullYear(), d.getMonth()+1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2,'0'));
  return 'note-' + stamp.slice(0,3).join('') + '-' + stamp.slice(3).join('');
}
function openPost(post, resetInputs = true) {
  opened = post;
  if (resetInputs) {
    for (const field of fields) $(field).value = post ? (field === 'tags' ? post.tags.join('，') : post[field] || '') : '';
    if (!post) $('slug').value = defaultSlug();
    body.scrollTop = 0;
    preview.contentWindow?.scrollTo(0, 0);
    message();
    switchView(false);
  }
  $('slug').readOnly = !!post;
  $('slug').title = post ? '已保存文章的网址固定，新网址请新建文章。' : '使用小写英文字母、数字、连字符或下划线';
  $('kind').textContent = !post ? '新文章' : post.draft ? '本地草稿' : '已发布';
  $('publish').lastChild.textContent = post && !post.draft ? '发布更新' : '发布文章';
  saved = snapshot();
  fillMenu();
  reflect(true);
}
async function start() {
  lock(true, '连接中…');
  try {
    const state = await api('state');
    if (!state.token || !Array.isArray(state.posts)) throw new Error('写作台数据不完整。');
    token = state.token;
    posts = state.posts;
    openPost(null);
    lock(false);
  } catch (error) {
    message('无法连接本地写作台。' + error.message);
    const retry = document.createElement('button');
    retry.textContent = '重新连接';
    retry.onclick = () => { retry.disabled = true; start(); };
    $('feedback').append(retry);
    lock(false, '未连接');
  }
}
function discard() {
  return !dirty() || window.confirm('当前文章还有未保存的修改，确定放弃这些修改？');
}
$('posts').onchange = () => {
  const index = $('posts').value;
  if (index !== '' && posts[Number(index)] !== opened && discard()) openPost(posts[Number(index)]);
  else $('posts').value = opened ? String(posts.indexOf(opened)) : '';
};
$('create').onclick = () => {
  if (!discard()) return;
  openPost(null);
  $('title').focus();
};
window.addEventListener('beforeunload', event => {
  if (!busy && !dirty()) return;
  event.preventDefault();
  event.returnValue = '';
});
function validate(article, publish) {
  let problem;
  if (!article.title) problem = ['title', '请先填写文章标题。'];
  else if (!/^[a-z0-9](?:[a-z0-9_-]{0,98}[a-z0-9])?$/.test(article.slug)) problem = ['slug', '请填写网址短名，限 1–100 位小写英文字母、数字，中间可用连字符或下划线，例如 my-first-post。'];
  else if (!opened && posts.some(post => post.slug === article.slug)) problem = ['slug', '这个网址已被使用。请换一个短名，或从「打开文章」选择原文章编辑。'];
  else if (publish && !article.body.trim()) problem = ['body', '请先写下正文再发布。'];
  if (!problem) return true;
  message(problem[1]);
  if (problem[0] === 'body') switchView(false);
  $(problem[0]).focus();
  return false;
}
async function persist(publish) {
  if (isBusy()) return;
  const article = payload();
  if (!validate(article, publish)) return;
  lock(true, publish ? '正在发布…' : '正在保存…');
  message();
  try {
    await api(publish ? 'publish' : 'save', article);
    const stored = { ...opened, ...article, draft: !publish };
    try {
      const state = await api('state');
      token = state.token || token;
      if (Array.isArray(state.posts)) posts = state.posts;
    } catch { /* The write succeeded. Preserve the editor even if refreshing the menu fails. */ }
    const same = posts.find(post => post.slug === article.slug && !!post.draft === !publish);
    if (publish) posts = posts.filter(post => post.slug !== article.slug || !post.draft);
    if (!same) posts.unshift(stored);
    $('slug').value = article.slug;
    openPost(same || stored, false);
    if (publish) message('发布请求已成功提交，网站更新可能需要几分钟。', true, address(article.slug));
    else message('草稿已保存到本机，公开页面未更新。', true);
  } catch (error) {
    message((publish ? '发布未确认。' : '保存未确认。') + error.message);
  } finally { lock(false); }
}
$('save').onclick = () => persist(false);
$('publish').onclick = () => {
  const article = payload();
  if (isBusy() || !validate(article, true)) return;
  $('articleTitle').textContent = '《' + article.title + '》';
  $('confirmUrl').textContent = address(article.slug);
  $('confirmPublish').returnValue = 'cancel';
  $('confirmPublish').showModal();
};
$('confirmPublish').onclose = () => {
  if ($('confirmPublish').returnValue === 'publish') persist(true);
};

// Use a script-disabled, non-navigable document for server-rendered Markdown.
function previewDocument() {
  const doc = preview.contentDocument;
  if (!doc.body.classList.contains('reading')) {
    for (const path of ['/math/katex.min.css', './style.css']) {
      const sheet = doc.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = new URL(path, location.href).href;
      doc.head.append(sheet);
    }
    doc.documentElement.lang = 'zh-CN';
    doc.body.className = 'reading';
    doc.body.replaceChildren(...['h1','small','p','article'].map(tag => doc.createElement(tag)));
    doc.addEventListener('click', event => event.preventDefault());
    doc.addEventListener('auxclick', event => event.preventDefault());
  }
  return doc;
}
function previewHeader() {
  const doc = previewDocument();
  doc.querySelector('h1').textContent = $('title').value.trim() || '未命名文章';
  const meta = [opened?.date?.slice(0,10), $('category').value.trim(), ...splitTags().map(tag => '#' + tag)].filter(Boolean);
  doc.querySelector('small').textContent = meta.join('  ·  ');
  doc.querySelector('small').hidden = !meta.length;
  doc.querySelector('p').textContent = $('description').value.trim();
  doc.querySelector('p').hidden = !$('description').value.trim();
}
const htmlTags = new Set('a abbr article b blockquote br caption code dd del details div dl dt em eq eqn figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre s section small span strong sub summary sup table tbody td th thead tr u ul'.split(' '));
const mathTags = new Set('math semantics annotation mtext mn mo mi mspace mover munder munderover msup msub msubsup mfrac mroot msqrt mtable mtr mtd mlabeledtr mrow menclose mstyle mpadded mphantom'.split(' '));
const mathAttrs = new Set('display encoding mathvariant displaystyle scriptlevel accent accentunder stretchy fence separator symmetric largeop movablelimits lspace rspace width height depth voffset linethickness notation columnalign columnspacing columnlines rowspacing rowlines'.split(' '));
const svgAttrs = new Set('width height viewBox preserveAspectRatio d x1 y1 x2 y2 stroke-width'.split(' '));

// KaTeX positions individual glyphs with inline dimensions. Keep only those
// declarations and simple colors, never arbitrary styles or resource URLs.
function mathStyle(value) {
  return value.split(';').map(rule => rule.trim()).filter(rule =>
    /^(?:height|width|min-width|vertical-align|left|top|bottom|padding-left|margin(?:-left|-right|-top)?|border(?:-bottom|-top|-right)?-width|text-shadow):\s*-?[\d.]+(?:em|px|%)?(?: +-?[\d.]+(?:em|px|%)?){0,3}$/.test(rule) ||
    /^(?:color|background-color|border-color):\s*(?:#[\da-f]{3,8}|[a-z]+)$/i.test(rule) ||
    /^(?:position:\s*relative|border(?:-right)?-style:\s*(?:solid|dashed|dotted))$/.test(rule)
  ).join(';');
}
function display(html) {
  const doc = previewDocument();
  const template = doc.createElement('template');
  template.innerHTML = html;
  for (const el of template.content.querySelectorAll('*')) {
    const isHTML = el.namespaceURI === 'http://www.w3.org/1999/xhtml';
    const isMath = el.namespaceURI === 'http://www.w3.org/1998/Math/MathML' && el.closest('.katex-mathml');
    const isSVG = el.namespaceURI === 'http://www.w3.org/2000/svg' && el.closest('.katex-html');
    if (!(isHTML && htmlTags.has(el.localName)) && !(isMath && mathTags.has(el.localName)) &&
        !(isSVG && ['svg', 'path', 'line'].includes(el.localName))) { el.remove(); continue; }
    for (const attr of [...el.attributes]) {
      if ((isMath && mathAttrs.has(attr.name)) || (isSVG && svgAttrs.has(attr.name))) continue;
      if (['alt','title','class','colspan','rowspan','start'].includes(attr.name)) continue;
      if (isHTML && el.localName === 'span' && el.closest('.katex')) {
        if (attr.name === 'aria-hidden' && attr.value === 'true') continue;
        if (attr.name === 'style') {
          const safe = mathStyle(attr.value);
          if (safe) { attr.value = safe; continue; }
        }
      }
      if (attr.name === 'src' && el.localName === 'img' && /^https:\/\//i.test(attr.value)) {
        el.referrerPolicy = 'no-referrer';
        continue;
      }
      el.removeAttribute(attr.name);
    }
  }
  doc.querySelector('article').replaceChildren(template.content);
}
function schedulePreview(immediate) {
  clearTimeout(previewTimer);
  activePreview?.abort();
  const version = ++revision;
  const text = body.value;
  if (immediate || !text.trim()) display('');
  $('previewStatus').textContent = text.trim() ? '排版中…' : '';
  if (!text.trim()) return;
  previewTimer = setTimeout(async () => {
    activePreview = new AbortController();
    try {
      const result = await api('preview', { body: text }, activePreview.signal);
      if (version !== revision) return;
      display(result.html);
      $('previewStatus').textContent = '';
    } catch (error) {
      if (version !== revision || error.name === 'AbortError') return;
      $('previewStatus').textContent = '预览更新失败';
      $('previewStatus').title = error.message;
    }
  }, immediate ? 0 : 220);
}
function reflect(reset = false, field = '') {
  status();
  $('url').textContent = '公开地址  ' + address($('slug').value.trim() || 'my-first-post');
  previewHeader();
  if (reset || field === 'body') {
    $('count').textContent = Array.from(body.value.replace(/\s/g, '')).length.toLocaleString('zh-CN') + ' 字';
    schedulePreview(reset);
  }
}
$('workspace').addEventListener('input', event => {
  message();
  reflect(false, event.target.id);
});
function switchView(showPreview) {
  $('spread').classList.toggle('previewing', showPreview);
  $('showEditor').setAttribute('aria-pressed', String(!showPreview));
  $('showPreview').setAttribute('aria-pressed', String(showPreview));
}
$('showEditor').onclick = () => switchView(false);
$('showPreview').onclick = () => switchView(true);
const fence = String.fromCharCode(96).repeat(3);
const tools = [
  ['H₂', '二级标题', '## ', '', '小标题', true],
  ['B', '加粗（Ctrl + B）', '**', '**', '重点文字'],
  ['I', '斜体（Ctrl + I）', '*', '*', '斜体文字'],
  ['❝', '引用', '> ', '', '引用文字', true],
  ['☷', '无序列表', '- ', '', '列表项', true],
  ['↗', '链接（Ctrl + K）', '[', '](https://)', '链接文字'],
  ['▧', '插入图片网址', '![', '](https://)', '图片说明'],
  ['</>', '代码块', fence + '\n', '\n' + fence, '代码', true]
];
function format(index) {
  const [, , left, right, sample, block] = tools[index];
  const {selectionStart: start, selectionEnd: end, value, scrollTop} = body;
  const before = block && start && value[start-1] !== '\n' ? '\n' : '';
  const after = block && end < value.length && value[end] !== '\n' ? '\n' : '';
  const chosen = value.slice(start, end) || sample;
  const content = block && !right ? chosen.split('\n').join('\n' + left) : chosen;
  const replacement = before + left + content + right + after;
  body.focus();
  if (!document.execCommand('insertText', false, replacement)) {
    body.setRangeText(replacement, start, end, 'end');
    body.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const from = start + before.length + left.length;
  if (right.includes('https://')) body.setSelectionRange(from + content.length + 2, from + content.length + 10);
  else body.setSelectionRange(from, from + content.length);
  body.scrollTop = scrollTop;
}
tools.forEach(([label, name], i) => {
  const button = document.createElement('button');
  button.textContent = label;
  button.title = name;
  button.setAttribute('aria-label', name);
  button.onmousedown = event => event.preventDefault();
  button.onclick = () => format(i);
  $('tools').append(button);
});
document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing || $('confirmPublish').open) return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    if (!event.repeat) persist(false);
  } else if (event.target === body && ['b','i','k'].includes(key)) {
    event.preventDefault();
    format({b:1,i:2,k:5}[key]);
  }
});
start();
