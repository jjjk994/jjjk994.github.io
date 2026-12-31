import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import YAML from 'yaml';
import MarkdownIt from 'markdown-it';
import texmath from 'markdown-it-texmath';
import katex from 'katex';
import hljs from 'highlight.js';

const studio = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(studio);
const posts = path.join(root, 'source', '_posts');
const drafts = path.join(root, '.drafts');
const pending = path.join(drafts, '.publish-pending');
const port = Number(process.env.PORT || 17327);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT 必须在 1 到 65535 之间。');
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
const token = randomBytes(32).toString('hex');
const run = promisify(execFile);
const maxBytes = 2 * 1024 * 1024;
const renderer = new MarkdownIt({ html:false, linkify:true, highlight(code, lang) {
  return lang && hljs.getLanguage(lang) ? hljs.highlight(code, {language:lang}).value : '';
}}).use(texmath, { engine:katex, delimiters:'dollars', katexOptions:{
  throwOnError:false, trust:false, maxSize:20, maxExpand:500,
}});

class Problem extends Error {
  constructor(message, code = 400) { super(message); this.code = code; }
}
function check(ok, message, code) { if (!ok) throw new Problem(message, code); }
function validSlug(value) {
  return typeof value === 'string' && /^[a-z0-9](?:[a-z0-9_-]{0,98}[a-z0-9])?$/.test(value)
    && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(value);
}
function verifyBody(body) {
  check(typeof body === 'string' && !body.includes('\0'), '正文格式不正确。');
  return body.replace(/\r\n?/g, '\n');
}
function article(input) {
  const {slug, title, category = '', tags = [], description = '', body = ''} = input;
  check(validSlug(slug), '短名只能用小写字母和数字，中间可用连字符或下划线，请避开系统保留名。');
  check(typeof title === 'string' && title.trim(), '请填写标题。');
  check(Array.isArray(tags) && tags.length <= 64, '标签格式无效或超过 64 个。');
  for (const field of [title,category,description,...tags]) {
    check(typeof field === 'string' && !/[\x00-\x1f\x7f]/.test(field), '文章信息必须是单行文字。');
  }
  return { slug, title:title.trim(), category:category.trim(), tags:[...new Set(tags.map(t => t.trim()).filter(Boolean))],
    description:description.trim(), body:verifyBody(body) };
}
function nowShanghai() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0,19).replace('T',' ');
}
async function regular(folder, create = false) {
  if (create) await fs.mkdir(folder, {recursive:true, mode:0o700});
  check((await fs.lstat(folder)).isDirectory() && path.resolve(await fs.realpath(folder)) === path.resolve(folder),
    '写作目录含有重定向，无法安全读写。', 409);
}
async function read(file) {
  let stat;
  try { stat = await fs.lstat(file); } catch (err) { if (err.code === 'ENOENT') return null; throw err; }
  check(stat.isFile() && stat.size <= maxBytes * 2, '文件过大或不是常规文件，请检查 ' + path.basename(file), 409);
  return fs.readFile(file, 'utf8');
}
async function atomic(file, content) {
  const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
  try {
    await fs.writeFile(temp, content, {flag:'wx', mode:0o600});
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, {force:true}); }
}
function decodePost(markdown, slug) {
  const m = markdown.replace(/^\uFEFF/, '').match(/^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?\n([\s\S]*)$/m);
  check(m && m.index === 0, '无法读取文章头部，请检查 ' + slug + '.md', 409);
  const meta = YAML.parse(m[1], { maxAliasCount:0 });
  const {date} = meta;
  check((!meta.slug || meta.slug === slug) && typeof date === 'string' && date.length > 0,
    '文件名、短名或日期有误，请检查 ' + slug + '.md', 409);
  const category = Array.isArray(meta.categories) ? meta.categories[0] : meta.categories;
  const tags = Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [];
  const data = article({slug, title:meta.title, category:category || '', description:meta.description || '',
    tags, body:m[2].replace(/^\r?\n/, '').replace(/\r?\n$/, '')});
  return {...data, date, draft:false, published:true};
}
function encodePost(post) {
  const {slug,title,date,category,tags,description,body} = post;
  const metadata = {slug,title,date,categories:category ? [category] : [],tags,description};
  // A JSON string or list is a valid, escaped YAML scalar or flow sequence.
  const header = Object.entries(metadata).map(([k,v]) => k + ': ' + JSON.stringify(v)).join('\n');
  return '---\n' + header + '\n---\n\n' + body + '\n';
}
async function listPosts() {
  const entries = new Map();
  for (const file of await fs.readdir(posts)) {
    if (!file.endsWith('.md')) continue;
    const slug = file.slice(0,-3);
    if (!validSlug(slug)) continue;
    const raw = await read(path.join(posts, file));
    if (raw !== null) entries.set(slug, decodePost(raw,slug));
  }
  for (const file of await fs.readdir(drafts)) {
    if (!file.endsWith('.json')) continue;
    const slug = file.slice(0,-5);
    if (!validSlug(slug)) continue;
    const raw = await read(path.join(drafts, file));
    if (raw === null) continue;
    const data = JSON.parse(raw);
    check(data.slug === slug, '草稿与文件名不符，请检查 ' + file, 409);
    const original = entries.get(slug);
    entries.set(slug, {...article(data), date:original?.date || data.date || '', draft:true, published:!!original});
  }
  return [...entries.values()].sort((a,b) => b.date.localeCompare(a.date));
}

async function command(binary, args, error, options = {}) {
  try {
    const {stdout} = await run(binary, args, {
      cwd:root, windowsHide:true, timeout:120000, maxBuffer:8*1024*1024, ...options,
    });
    return stdout.trim();
  } catch { throw new Problem(error, 409); }
}
const git = (...args) => command('git', args, '请检查 Git、当前分支及本地仓库状态。');
async function cleanMain() {
  check(await git('branch','--show-current') === 'main', '请先切换到 main 分支。',409);
  check(!await git('status','--porcelain=v1','--untracked-files=all'),
    '项目还有其他改动，已暂停发布。请先单独处理这些改动，再重试。',409);
  return git('rev-parse','--verify','HEAD');
}
async function generate(post, head) {
  const base = await fs.mkdtemp(path.join(drafts,'build-'));
  const site = path.join(base,'site');
  try {
    // Use a private index and a fresh copy of the committed tree. Nothing from
    // the editor's draft directory or the user's staged files can enter docs.
    await fs.mkdir(site);
    const env = {...process.env, GIT_DIR:await git('rev-parse','--absolute-git-dir'),
      GIT_WORK_TREE:site, GIT_INDEX_FILE:path.join(base,'index')};
    const staged = (...args) => command('git',args,'暂存发布文件失败，请检查本地 Git 设置。',{cwd:site,env});
    await staged('read-tree',head);
    await staged('checkout-index','-a');
    const relative = 'source/_posts/' + post.slug + '.md';
    const target = path.join(site,relative);
    await regular(path.dirname(target));
    await atomic(target,encodePost(post));
    const docs = path.join(site,'docs');
    await fs.rm(docs,{recursive:true,force:true});
    await fs.symlink(path.join(root,'node_modules'), path.join(site,'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    await command(process.execPath,[path.join(root,'node_modules','hexo','bin','hexo'),'generate'],
      'Hexo 生成失败，请检查文章的 Markdown、分类和标签。',{cwd:site});
    const route = '/posts/' + post.slug + '/';
    const index = await read(path.join(docs,'search.json'));
    check(index && JSON.parse(index).some(p => p.path === route && p.title === post.title) &&
      (await fs.stat(path.join(docs,'posts',post.slug,'index.html'))).size > 0 &&
      (await fs.stat(path.join(docs,'index.html'))).size > 0,
      '生成的站点缺少该文章或首页，发布已中止。',409);
    await staged('add','-A','--',relative,'docs');
    const tree = await staged('write-tree');
    if (tree === await git('rev-parse',head+'^{tree}')) return head;
    return command('git',['commit-tree',tree,'-p',head,'-m','发布文章：' + post.title],
      '无法创建发布提交，请先配置本地 Git 用户名和邮箱。');
  } finally {
    // Never follow the dependency junction while removing the temporary build.
    await fs.rm(base,{recursive:true,force:true,maxRetries:3,retryDelay:150});
  }
}
async function publish(post, draftFile) {
  check(post.body.trim(), '请填写正文。');
  for (const value of [post.category,...post.tags]) {
    check(value.length <= 80 && !/[\\/:*?"<>|%#]/.test(value) && !/[. ]$/.test(value) &&
      !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(value), '分类或标签不能用作目录名，请去掉特殊符号或缩短名称。');
  }
  check(![post.body,post.title,post.description,...post.tags,post.category].some(s => s.includes('{%')),
    '写作台不执行 Hexo 模板指令，请移除模板起始标记。');
  const head = await cleanMain();
  const upstream = await git('rev-parse','--verify','refs/remotes/origin/main');
  const retry = JSON.parse(await read(pending) || 'null');
  if (head !== upstream) {
    check(retry && retry.slug === post.slug && retry.commit === head && retry.base === upstream,
      '本地有尚未同步的提交，请先重试上次的文章或检查 main 与 origin/main 的差异。',409);
  }
  const commit = await generate(post,head);
  check(await cleanMain() === head && await git('rev-parse','refs/remotes/origin/main') === upstream,
    '构建期间仓库发生了变化，发布已中止。',409);
  if (commit !== head) {
    await atomic(pending,JSON.stringify({slug:post.slug, commit, base:upstream}));
    await command('git',['merge','--ff-only',commit], '本地分支不能安全快进，请检查项目状态。');
  }
  check(await cleanMain() === commit, '发布前发现其他改动，请检查项目状态。',409);
  // Push exactly the verified commit. No force, no publication of unrelated branches or tags.
  await command('git',['push','--no-follow-tags','origin',commit + ':refs/heads/main'],
    '尚未确认推送成功。检查网络、Git 登录和远端分支后，重新发布同一篇即可。',
    {env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
  await fs.rm(pending,{force:true});
  await fs.rm(draftFile,{force:true});
  return {ok:true, slug:post.slug, commit};
}

let writing = false;
async function persist(input, publishing) {
  check(!writing,'正在处理上一条保存或发布请求，请稍后重试。',409);
  writing = true;
  try {
    const post = article(input);
    const draft = path.join(drafts,post.slug+'.json');
    const source = await read(path.join(posts,post.slug+'.md'));
    const firstDate = source === null ? '' : decodePost(source,post.slug).date;
    post.date = firstDate || nowShanghai();
    await atomic(draft,JSON.stringify(post,null,2)+'\n');
    if (!publishing) return {ok:true, slug:post.slug};
    try { return await publish(post,draft); }
    catch (err) {
      throw new Problem('本机已保留草稿。' + (err instanceof Problem ? err.message : '请检查本地文件及构建结果后重试。'),409);
    }
  } finally { writing = false; }
}

const resources = new Map([
  ['/', [path.join(studio,'index.html'),'text/html; charset=utf-8']],
  ['/index.html', [path.join(studio,'index.html'),'text/html; charset=utf-8']],
  ['/style.css', [path.join(studio,'style.css'),'text/css; charset=utf-8']],
  ['/app.js', [path.join(studio,'app.js'),'text/javascript; charset=utf-8']],
  ['/math/katex.min.css', [path.join(root,'node_modules/katex/dist/katex.min.css'),'text/css; charset=utf-8']],
]);
async function requestData(req) {
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''),'仅接受 JSON。',415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= maxBytes, '文章内容超过 2 MB。',413);
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Problem('请提交有效的 JSON。'); }
  check(data && typeof data === 'object' && !Array.isArray(data),'请提交文章对象。');
  return data;
}
const server = http.createServer(async (req,res) => {
  function json(data, status = 200) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https:; frame-src 'self' about:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const route = req.url.split('?',1)[0];
    check(req.headers.host === host && (!req.headers.origin || req.headers.origin === origin),'只允许本机写作台访问。',403);
    if (req.method === 'GET') {
      if (route === '/api/state') return json({token,posts:await listPosts()});
      let resource = resources.get(route);
      if (/^\/math\/fonts\/KaTeX_[a-zA-Z0-9_-]+\.woff2$/.test(route)) {
        resource = [path.join(root,'node_modules/katex/dist/fonts',path.basename(route)),'font/woff2'];
      }
      check(resource, '找不到该页面。',404);
      const file = await fs.readFile(resource[0]);
      res.writeHead(200,{'Content-Type':resource[1]});
      return res.end(file);
    }
    check(req.method === 'POST' && ['/api/save','/api/publish','/api/preview'].includes(route),'接口不存在。',404);
    check(req.headers.origin === origin && req.headers['x-studio-token'] === token,'写作台验证失败，请复制未保存的内容后刷新。',403);
    const data = await requestData(req);
    if (route === '/api/preview') return json({html:renderer.render(verifyBody(data.body))});
    return json(await persist(data,route === '/api/publish'));
  } catch (err) {
    if (err instanceof Problem) return json({error:err.message},err.code);
    json({error:'操作失败，请检查文章头部、草稿格式及目录权限。'},500);
  }
});
const autoOpen = !process.argv.includes('--no-open');
function openBrowser() {
  if (!autoOpen) return;
  const [file,...args] = process.platform === 'win32' ? ['rundll32.exe','url.dll,FileProtocolHandler',origin+'/'] :
    [process.platform === 'darwin' ? 'open' : 'xdg-open',origin+'/'];
  const browser = spawn(file,args,{detached:true,stdio:'ignore',windowsHide:true});
  browser.on('error',() => console.log('请手动打开 ' + origin));
  browser.unref();
}
await regular(posts);
await regular(drafts,true);
server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? '端口已被占用。若已启动写作台，请打开 ' + origin : '写作台启动失败：' + err.message);
  process.exitCode = 1;
});
server.listen(port,'127.0.0.1',() => {
  console.log('希忘的手记 · 本地写作台  ' + origin + '/\n使用期间请保留此窗口，按 Ctrl+C 退出。');
  openBrowser();
});
