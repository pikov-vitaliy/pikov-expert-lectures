import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const python=(args)=>spawnSync('python',['-X','utf8',...args],{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:1<<26});
const sources=()=>JSON.parse(read('kapo/_build/course-sources.json'));

test('KAPO diagrams, pages and home page are built from the checked-in course texts',()=>{
 for(const script of ['build-schemes.py','build-library.py','build-home.py']){
  const result=python([`kapo/_build/${script}`,'--check']);
  assert.equal(result.status,0,`${script}: ${result.stdout}${result.stderr}`);
 }
});

test('KAPO publishes the complete reference book and says the same numbers on the home page',()=>{
 const html=read('kapo/index.html');
 assert.doesNotMatch(html,/visual-placeholder|Московский авиационный|\bМАИ\b|mai-logo/i);
 const counts=JSON.parse(read('kapo/_build/counts.json'));
 const library=JSON.parse(read('kapo/_build/library-index.json'));
 // Числа записаны буквально: пропавший раздел должен остановить выпуск, а не уменьшить счётчик.
 assert.deepEqual(
  {modules:counts.modules,practices:counts.practices,labs:counts.labs,terms:counts.terms,tickets:counts.tickets,pages:counts.pages,schemes:counts.schemes},
  {modules:18,practices:42,labs:1,terms:163,tickets:20,pages:763,schemes:7});
 assert.equal(library.length,counts.pages);
 assert.deepEqual(JSON.parse(read('kapo/_build/unresolved-links.json')),[]);
 for(const r of library)assert.ok(fs.existsSync(path.join(root,'kapo/library',r.href)),r.href);
 const pages=fs.readdirSync(path.join(root,'kapo/library')).filter(x=>/^doc-.*\.html$/.test(x));
 assert.equal(pages.length,library.length,'library contains a page that is not in the index');
 for(const file of ['composition-analysis-national-standard-draft.pdf','composition-analysis-national-standard-draft.docx'])assert.ok(fs.statSync(path.join(root,'kapo/downloads',file)).size>100000);
});

test('KAPO offers the Obsidian archive and the archive holds every course text',()=>{
 const html=read('kapo/index.html');
 assert.match(html,/href="#downloads"[^>]*>Скачать для Obsidian</);
 assert.match(html,/href="downloads\/sca-osa-course\.zip"/);
 const listing=python(['-c','import sys,zipfile,json;print(json.dumps({p:zipfile.ZipFile(p).namelist() for p in sys.argv[1:]}))','kapo/downloads/sca-osa-course.zip','kapo/downloads/sca-lab.zip']);
 assert.equal(listing.status,0,listing.stderr);
 const names=JSON.parse(listing.stdout);
 const course=names['kapo/downloads/sca-osa-course.zip'];
 assert.ok(sources().length>700);
 // README.md в архиве получает дату редакции, поэтому сверяется только его наличие.
 const same=python(['-c','import sys,zipfile,json,hashlib;z=zipfile.ZipFile(sys.argv[1]);l=json.load(open(sys.argv[2],encoding="utf-8"));print([s["path"] for s in l if s["path"]!="README.md" and ("SCA-and-OSA/"+s["path"] not in z.namelist() or hashlib.sha256(z.read("SCA-and-OSA/"+s["path"]).replace(b"\\r\\n",b"\\n")).hexdigest()!=s["sha256"])])','kapo/downloads/sca-osa-course.zip','kapo/_build/course-sources.json']);
 assert.equal(same.status,0,same.stderr);
 assert.equal(same.stdout.trim(),'[]','archive differs from the course texts');
 assert.ok(course.includes('SCA-and-OSA/README.md'));
 assert.ok(!course.some(x=>/workspace.*\.json$|\.trash\//.test(x)),'personal Obsidian state must not be published');
 assert.equal(names['kapo/downloads/sca-lab.zip'].length,28);
 const sums=read('kapo/downloads/SHA256SUMS.txt');
 for(const file of ['sca-osa-course.zip','sca-lab.zip'])assert.ok(sums.includes(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'kapo/downloads',file))).digest('hex')),file);
});

test('KAPO keeps every address of the previous edition',()=>{
 const rows=read('kapo/_build/redirects.csv').trim().split(/\r?\n/).slice(1).map(x=>x.split(';'));
 assert.equal(rows.length,206);
 const htaccess=read('kapo/.htaccess');
 for(const [from,to] of rows){
  assert.ok(!fs.existsSync(path.join(root,'kapo/library',from)),from);
  assert.ok(fs.existsSync(path.join(root,'kapo/library',to)),to);
  assert.ok(htaccess.includes(`Redirect 301 /library/${from} /library/${to}`),from);
 }
 assert.match(htaccess,/^ErrorDocument 404 \/404\.html$/m);
 const sitemap=read('kapo/sitemap.xml');
 for(const r of JSON.parse(read('kapo/_build/library-index.json')))assert.ok(sitemap.includes(`/library/${r.href}</loc>`),r.href);
});

test('GOST retains the exact eight original teaching screens and exposes nine current landings and preserves the original map privately',()=>{
 const html=read('gost56939/index.html');
 const screens=[...html.matchAll(/<section class="screen"[\s\S]*?<\/section>/g)].map(m=>hash(m[0].replace(/\r\n/g,'\n')));
 // причина: на титуле в h1 вынесен номер стандарта, на последнем экране ссылка ведёт в русский каталог; хеши этих двух экранов новые, шесть учебных прежние.
 assert.equal(screens.length,8);assert.deepEqual(screens,JSON.parse(read('gost56939/_build/original-screen-hashes.json')));
 assert.match(html,/class="materials-link"[^>]+target="_blank"[^>]+rel="noopener noreferrer"/);
 const sources=JSON.parse(read('gost56939/_build/materials-provenance.json'));
 assert.equal(sources.length,10);
 for(const s of sources)assert.equal(hash(fs.readFileSync(path.join(root,'gost56939',s.public),'utf8').replace(/\r\n/g,'\n')),s.publishedSha256,s.public);
 const hub=read('gost56939/materials/index.html');
 assert.equal((hub.match(/<article class="card"(?:\s[^>]*)?>/g)||[]).length,9);
 assert.doesNotMatch(hub,/process-map-original/);
 const archived=sources.find(s=>s.archived);
 assert.equal(hash(read("gost56939/"+archived.archived).replace(/\r\n/g,"\n")),archived.archivedSha256);
 assert.match(read("gost56939/"+archived.public),/http-equiv="refresh"/);
 assert.doesNotMatch(read("gost56939/sitemap.xml"),/process-map-original/);
});
test('Archify maps have real SVG nodes and course diagrams are present',()=>{
 for(const name of ['component-decision','supply-acceptance']){
  const html=read(`kapo/diagrams/${name}.html`);
  assert.match(html,/<svg[\s>]/);assert.match(html,/viewBox=/);
  const spec=JSON.parse(read(`kapo/_build/diagrams/${name}.json`));
  assert.equal(spec.meta.quality_profile,'showcase');assert.ok(spec.nodes.length>=6);
 }
 assert.equal(fs.readdirSync(path.join(root,'kapo/assets/course-diagrams')).filter(x=>x.endsWith('.svg')).length,7);
});

test('GOST materials catalogue has one link per destination across header, cards and footer',()=>{
 const hub=read('gost56939/materials/index.html');
 const destinations=[...hub.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>new URL(m[1],'https://gost56939.pikov.expert/materials/').href);
 assert.equal(destinations.length,13);
 assert.equal(new Set(destinations).size,destinations.length,'Duplicate navigation destination');
 assert.equal(destinations.filter(url=>url.endsWith('/process-map/index.html')).length,1);
 assert.ok(destinations.includes('https://gost56939.pikov.expert/index.html'));
});
