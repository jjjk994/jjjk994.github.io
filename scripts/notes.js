const fs = require('node:fs');
const path = require('node:path');
const sections = require('../source/_data/sections.json');
const categoryOf = post => post.categories?.first()?.name || '';
const groupOf = cat => sections.find(group => group.name === cat || group.children.some(child => child.name === cat));
const topicOf = cat => groupOf(cat)?.children.find(child => child.name === cat);
const sectionLink = cat => {
  const group=groupOf(cat), topic=topicOf(cat);
  return group ? '/'+group.slug+'/'+(topic ? topic.slug+'/' : '') : null;
};
hexo.extend.helper.register('shelves', () => sections);
hexo.extend.helper.register('group_of', groupOf);
hexo.extend.helper.register('section_link', sectionLink);
hexo.extend.helper.register('post_art', post => {
  const category = categoryOf(post);
  return new Map([['first-release','release'],['notifications','letter'],['hello','notes']]).get(post.slug)
    || topicOf(category)?.art || groupOf(category)?.art || 'notes';
});
hexo.extend.helper.register('formula', (value, displayMode=false)=>require('katex').renderToString(value,{displayMode,trust:false,throwOnError:false}));
const md = require('markdown-it')({html:false, linkify:true,highlight(code,lang){
  const h = require('highlight.js');
  return lang && h.getLanguage(lang) ? h.highlight(code,{language:lang}).value : '';
}}).use(require('markdown-it-texmath'),{engine:require('katex'),delimiters:'dollars',katexOptions:{throwOnError:false,trust:false,maxSize:20,maxExpand:500}});
md.renderer.rules.heading_open = function(tokens, i, options, env, self) {
  tokens[i].attrSet('id','part-'+i);
  return self.renderToken(tokens,i,options);
};
hexo.extend.renderer.register('md','html', data=>md.render(data.text), true);
hexo.extend.generator.register('journal-assets',function(locals){
  const posts=locals.posts.sort('-date').toArray();
  const index=posts.map(p=>({title:p.title,path:'/'+p.path,description:p.description||'',text:require('hexo-util').stripHTML(p.content),
    tags:p.tags.map(t=>t.name),cat:[...new Set([groupOf(categoryOf(p))?.name,...p.categories.map(t=>t.name)].filter(Boolean))]}));
  const routes = [{path:'.nojekyll',data:'\n'},{path:'search.json',data:JSON.stringify(index)}];
  const sectionIndex=[];
  for(const group of sections){
    for(const topic of [null,...group.children]){
      const current=topic || group, url=sectionLink(current.name);
      const names=topic||!group.children.length ? [current.name] : group.children.map(child=>child.name);
      const articles=posts.filter(p=>names.includes(categoryOf(p)));
      if(url!=='/projects/') routes.push({path:url.slice(1)+'index.html',layout:'shelf',
        data:{title:current.name,description:current.description,section:group.slug,group,topic,articles}});
      sectionIndex.push({title:current.name,path:url,description:current.description,cat:[group.name],tags:[],text:current.keywords||'',shelf:true});
    }
  }
  routes.push({path:'sections.json',data:JSON.stringify(sectionIndex)});
  for (const [slug,title] of [['timeline','成长时间轴'],['friends','友情链接'],['guestbook','留言板']]){
    routes.push({path:slug+'/index.html',layout:slug,data:{title,section:slug}});
  }
  for (const [alias,to] of [['随笔','/life/'],['项目开发','/projects/youzhi/']]) {
    if (!locals.categories.findOne({name:alias})) routes.push({path:'categories/'+alias+'/index.html',data:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url='+to+'"><title>栏目已迁移</title><a href="'+to+'">打开新栏目</a></html>'});
  }
  if(!posts.length){
    routes.push({path:'archives/index.html',layout:'archive',data:{archive:true,posts:locals.posts}});
    routes.push({path:'atom.xml',data:'<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>希忘的手记</title><id>https://jjjk994.github.io/</id><updated>'+new Date().toISOString()+'</updated><author><name>jjjk994</name></author></feed>'});
  }
  const add=(name,file)=>routes.push({path:name,data:()=>fs.createReadStream(file)});
  const f=path.join(hexo.base_dir,'node_modules/@fontsource/ma-shan-zheng');
  const fontCss=fs.readFileSync(path.join(f,'400.css'),'utf8');
  const letters=[...'你好，我是希忘。的手记最新文章分类目录标签归档项目关于小站日常留言大学习网络安全生活随笔成长时间轴友情链接板计算机导论高等数学数据结构基础开发邮知校园助手编程实践'].map(s=>s.codePointAt(0));
  let css='';
  for(const [block] of fontCss.matchAll(/@font-face[^}]+}/g)){
    const ranges=[...block.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)];
    if(!ranges.some(([,a,b])=>letters.some(v=>v>=parseInt(a,16)&&v<=parseInt(b||a,16))))continue;
    const filename=block.match(/files\/([^)]+)/)[1];
    add('type/files/'+filename,path.join(f,'files',filename));css+=block+'\n';
  }
  add('type/LICENSE.txt',path.join(f,'LICENSE'));
  routes.push({path:'type/pen.css',data:css});
  const k=path.join(hexo.base_dir,'node_modules/katex');
  add('math/katex.min.css',path.join(k,'dist/katex.min.css'));add('math/LICENSE.txt',path.join(k,'LICENSE'));
  for(const name of fs.readdirSync(path.join(k,'dist/fonts'))) if(name.endsWith('.woff2')) add('math/fonts/'+name,path.join(k,'dist/fonts',name));
  return routes;
});
