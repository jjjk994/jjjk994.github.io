const fs = require('node:fs');
const path = require('node:path');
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
  const routes = [{path:'.nojekyll',data:'\n'},{path:'search.json',data:JSON.stringify(posts.map(p=>({title:p.title,path:'/'+p.path,description:p.description||'',text:require('hexo-util').stripHTML(p.content),tags:p.tags.map(t=>t.name),cat:p.categories.map(t=>t.name)})))}];
  const add=(name,file)=>routes.push({path:name,data:()=>fs.createReadStream(file)});
  const f=path.join(hexo.base_dir,'node_modules/@fontsource/ma-shan-zheng');
  const fontCss=fs.readFileSync(path.join(f,'400.css'),'utf8');
  const letters=[...'你好，我是希忘。的手记最新文章分类目录标签归档项目关于小站日常留言'].map(s=>s.codePointAt(0));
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
