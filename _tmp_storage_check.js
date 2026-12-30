const fs=require('fs');
const d=JSON.parse(fs.readFileSync('_tmp_storage_old.json','utf8'));
const a=d.dailyHistory.slice(-91);
for(let n=1;n<=a.length;n++){
 const b=a.slice(0,n);const sv=b.reduce((s,x)=>s+x.stockVolume,0)/n, sh=b.reduce((s,x)=>s+x.shipVolume,0)/13;
 if(n%10===0||n===a.length) console.log(n,sv/sh);
}
// test last 91 aggregate shipVolume / 13 = weekly ship volume; current 0 shipVolume=42.9704
console.log('cur ship',d.current[0].shipVolume,'sum ship last?',a.reduce((s,x)=>s+x.shipVolume,0));
// maybe shipVolume=total shipment * volume and avg volume from stockVolume average, but stock count maybe weighted differently per style? For style stock= current final stock 235, avg volume 45.9469.
// avg volume / volume=549.6 units; 235 stock -> 13.9 weeks means weekly shipments 39.5 final style volume = 3.3 m3.
