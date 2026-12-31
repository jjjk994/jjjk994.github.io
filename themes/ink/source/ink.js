'use strict';
const root = document.documentElement;
const mode = document.getElementById('theme');
function modeLabel() {
  const label = root.dataset.mode === 'dark' ? '切换到日间模式' : '切换到夜间模式';
  mode.title = label;
  mode.setAttribute('aria-label',label);
}
modeLabel();
mode.addEventListener('click',()=>{
  root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('ink-mode', root.dataset.mode); } catch {}
  modeLabel();
});
const finder = document.getElementById('finder');
const field = finder.querySelector('input');
const results = document.getElementById('results');
let allPosts;
function inform(text) {
  const el = document.createElement('p');
  el.textContent = text;
  results.replaceChildren(el);
}
function search() {
  if (!allPosts) return;
  const words = field.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matched = allPosts.filter(p => {
    const source = [p.title,p.description,p.text,...p.cat,...p.tags].join(' ').toLowerCase();
    return words.every(token=>source.includes(token));
  });
  if(!matched.length) return inform('没有找到相关文章，换个词试试。');
  results.replaceChildren(...matched.map(p=>{
    const link = document.createElement('a');
    const name = document.createElement('strong');
    const info = document.createElement('span');
    link.href = p.path;
    name.textContent = p.title;
    info.textContent = (p.shelf ? '栏目 · ' : '')+(p.description || p.text.slice(0,80));
    link.append(name,info);
    return link;
  }));
}
async function openFinder() {
  finder.showModal();
  field.select();
  if (!allPosts) {
    inform('正在读取文章…');
    try {
      const response = await fetch('/search.json');
      if (!response.ok) throw Error();
      allPosts = await response.json();
      try {
        const extra=await fetch('/sections.json');
        if(extra.ok) allPosts.push(...await extra.json());
      } catch { /* The articles are still searchable offline. */ }
    } catch { inform('文章索引暂时不可用，请稍后重新打开搜索。'); return; }
  }
  search();
}
document.getElementById('search').addEventListener('click',openFinder);
field.addEventListener('input',search);
field.addEventListener('keydown',e=>{
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    results.querySelector('a')?.click();
  }
});
document.addEventListener('keydown',e=>{
  if (!finder.open && e.key==='/' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing && !e.target.closest('input,textarea,[contenteditable]')) {
    e.preventDefault(); openFinder();
  }
});
finder.addEventListener('click',e=>{
  const box = finder.getBoundingClientRect();
  if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) finder.close();
});
document.querySelectorAll('.prose pre > code').forEach(code=>{
  const bar = document.createElement('div');
  bar.className = 'codebar';
  const btn = document.createElement('button');
  btn.textContent = '复制代码';
  btn.addEventListener('click',async()=>{
    try { await navigator.clipboard.writeText(code.textContent); btn.textContent = '已复制 ✓'; }
    catch {
      const selection = window.getSelection();
      selection.selectAllChildren(code);
      btn.textContent = '已选中，请手动复制';
    }
    setTimeout(()=>{ btn.textContent='复制代码'; },2000);
  });
  bar.append(code.className.replace('language-','') || '代码',btn);
  code.parentElement.before(bar);
});
const toc = [...document.querySelectorAll('.toc-link')];
if (toc.length) {
  function activeHeading() {
    const current = toc.filter(a=>document.getElementById(decodeURIComponent(a.hash.slice(1)))?.getBoundingClientRect().top < 130).pop();
    for(const a of toc) {
      if (a===current) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
  }
  window.addEventListener('scroll',activeHeading,{passive:true});
  activeHeading();
}

const nav=document.getElementById('site-nav');
const toggleNav=document.getElementById('toggle-nav');
const switches=[...nav.querySelectorAll('.expand')];
const hoverNav=matchMedia('(min-width:1141px) and (hover:hover)');
let hovered=null;
function showGroup(button,byHover=false){
  hovered=byHover?button:null;
  switches.forEach(b=>b.setAttribute('aria-expanded',String(b===button)));
}
const closeGroups=()=>showGroup(null);
const setMenu=open=>{
  toggleNav.setAttribute('aria-expanded',String(open));
  toggleNav.setAttribute('aria-label',open?'收起导航':'展开导航');
  nav.classList.toggle('opened',open);
  if(!open)closeGroups();
};
toggleNav.onclick=()=>setMenu(!nav.classList.contains('opened'));
hoverNav.addEventListener('change',()=>setMenu(false));
for(const button of switches){
  const group=button.closest('.nav-group');
  group.addEventListener('pointerenter',e=>{
    if(e.pointerType==='mouse'&&hoverNav.matches&&button.getAttribute('aria-expanded')!=='true'){
      showGroup(button,true);
    }
  });
  group.addEventListener('pointerleave',()=>{
    if(hovered===button&&!group.contains(document.activeElement))closeGroups();
  });
  button.onclick=()=>{
    const open=hovered===button||button.getAttribute('aria-expanded')!=='true';
    showGroup(open?button:null);
  };
}
document.addEventListener('click',e=>{
  if(!nav.contains(e.target)&&!toggleNav.contains(e.target))setMenu(false);
  if(e.target.closest('#site-nav a'))setMenu(false);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||finder.open)return;
  const expanded=switches.find(b=>b.getAttribute('aria-expanded')==='true');
  if(expanded){closeGroups();expanded.focus();}
  else if(nav.classList.contains('opened')){setMenu(false);toggleNav.focus();}
});
nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))closeGroups()});
const plain=document.getElementById('plain-input');
if(plain)plain.oninput=()=>{document.getElementById('plain-output').textContent=plain.value};
