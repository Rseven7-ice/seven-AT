const fs=require('fs');
const s=fs.readFileSync('index.html','utf8');
const p=s.indexOf('var PB_SOURCE = '), ls=s.slice(p,s.indexOf('\n',p));
const d=JSON.parse(ls.slice(ls.indexOf('['),ls.lastIndexOf(']')+1));
const byModel={};for(const r of d){(byModel[r.model]??=[]).push(r.sku)};
for(const [k,v] of Object.entries(byModel)) console.log(k+': '+v.join(', '));
console.log('--- unique models',Object.keys(byModel).length);
