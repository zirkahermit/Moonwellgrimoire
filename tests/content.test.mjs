import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const books=JSON.parse(readFileSync('data/books.json','utf8'));
const programmes=JSON.parse(readFileSync('data/programmes.json','utf8'));
const read=path=>readFileSync('dist'+path+'index.html','utf8');
const graph=html=>JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];

test('each individual book advertises its actual PDF price without invented ratings or private seller fields',()=>{
 for(const b of books){
  const path='/books/'+b.slug+'/',nodes=graph(read(path));
  const product=nodes.find(n=>Array.isArray(n['@type'])&&n['@type'].includes('Product'));
  assert.equal(product.name,b.title);assert.equal(product.offers.price,(b.priceCents/100).toFixed(2));assert.equal(product.offers.priceCurrency,'EUR');
  assert.equal(product.offers.availability,'https://schema.org/InStock');assert.equal(product.numberOfPages,b.pages);
  assert.equal(product.encodingFormat,'application/pdf');assert.equal(product.url,'https://moonwellgrimoire.com'+path);
  assert.equal(product.review,undefined);assert.equal(product.aggregateRating,undefined);
  assert.equal(nodes.find(n=>n['@type']==='BreadcrumbList').itemListElement.at(-1).item,product.url);
  for(const node of nodes) for(const field of ['address','telephone','vatID','taxID'])assert.equal(node[field],undefined);
 }
});

test('all 21 planned programmes have real internal links and stay out of search and checkout until ready',()=>{
 assert.equal(programmes.length,21);
 assert.equal(new Set(programmes.map(p=>p.id)).size,21);
 assert.equal(programmes.filter(p=>p.format==='Masterclass').length,9);
 assert.equal(programmes.filter(p=>p.format==='Complete Course').length,4);
 assert.equal(programmes.filter(p=>p.section==='workshops').length,8);
 const sitemap=readFileSync('dist/sitemap.xml','utf8');
 for(const p of programmes){
  const path='/'+p.section+'/'+p.id+'/',html=read(path);
  assert.match(html,/<meta name="robots" content="noindex,nofollow">/);
  assert.ok(!sitemap.includes('<loc>https://moonwellgrimoire.com'+path+'</loc>'));
  assert.ok(read('/'+p.section+'/').includes('href="'+path+'"'));
  assert.ok(html.includes('In preparation'));
  assert.ok(html.includes('Ask about this programme'));
  assert.equal(p.formUrl,null);
  assert.ok(!graph(html).some(n=>n['@type']==='Course'||n['@type']==='Event'||n.offers));
 }
 for(const path of ['/admin/','/my-library/','/order/','/access/']) assert.ok(!read(path).includes('application/ld+json'));
});

test('the free practice resource contains six printable personal study sheets and no payment or subscription gate',()=>{
 const html=read('/practice-pages/');
 assert.equal((html.match(/class="practice-sheet"/g)||[]).length,6);
 assert.match(html,/Print or save as PDF/);
 assert.match(html,/id="practice-print" disabled/);
 assert.ok(!html.includes('type="email"'));
 assert.ok(!html.includes('data-add='));
 assert.ok(html.includes('class="practice-footer"'));
});
