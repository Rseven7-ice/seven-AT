from pathlib import Path
import json, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(r'D:/deepseek AI工作台/加拿大看板')
HTML=ROOT/'加拿大看板_20261216'/'ATPROSS运营看板.html'
JANUS=ROOT/'加拿大看板_20261216'/'janus.data.json'
s=HTML.read_text('utf8')

# 1) HTML button in the stockage filter bar
marker='<input data-page-node-id="SAGE_SEARCH" id="sg-search" placeholder="搜索 MSKU / ASIN / 本地SKU" type="text" style="min-width:230px">'
assert marker in s
btn=marker+'\n          <button type="button" class="chip" id="sg-export-xlsx" title="按当前筛选、排序和库龄档导出库龄明细为 Excel">⬇ 下载 Excel</button>'
s=s.replace(marker,btn,1)

# 2) CSS small addition near stockage styles
css='''
#sg-export-xlsx{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;cursor:pointer}
#sg-export-xlsx:hover{background:var(--blue-soft);border-color:var(--blue);color:var(--blue)}
'''
head=s.find('</head>');last=s.rfind('</style>',0,head)
s=s[:last]+css+'\n'+s[last:]

# 3) JS: export helpers before sgRender
marker_js='function sgRender(){'
assert marker_js in s
helpers=r'''var SG_ZIP_CRC_TABLE=null;
function sgCrc32(u8){
  if(!SG_ZIP_CRC_TABLE){SG_ZIP_CRC_TABLE=new Uint32Array(256);for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);SG_ZIP_CRC_TABLE[n]=c>>>0;}}
  var crc=0xFFFFFFFF;for(var i=0;i<u8.length;i++)crc=(crc>>>8)^SG_ZIP_CRC_TABLE[(crc^u8[i])&0xFF];return (crc^0xFFFFFFFF)>>>0;
}
function sgZipStore(files){
  var enc=new TextEncoder(),entries=files.map(function(f){return {name:enc.encode(f.name),data:(typeof f.data==='string')?enc.encode(f.data):f.data};});
  var local=[],central=[],offset=0;
  entries.forEach(function(e){
    var crc=sgCrc32(e.data);
    var lh=new Uint8Array(30+e.name.length),ld=new DataView(lh.buffer);
    ld.setUint32(0,0x04034b50,true);ld.setUint16(4,20,true);ld.setUint16(6,0x0800,true);ld.setUint16(8,0,true);ld.setUint16(10,0,true);ld.setUint16(12,0,true);
    ld.setUint32(14,crc,true);ld.setUint32(18,e.data.length,true);ld.setUint32(22,e.data.length,true);ld.setUint16(26,e.name.length,true);ld.setUint16(28,0,true);lh.set(e.name,30);
    local.push(lh,e.data);
    var ch=new Uint8Array(46+e.name.length),cd=new DataView(ch.buffer);
    cd.setUint32(0,0x02014b50,true);cd.setUint16(4,20,true);cd.setUint16(6,20,true);cd.setUint16(8,0x0800,true);cd.setUint16(10,0,true);cd.setUint16(12,0,true);cd.setUint16(14,0,true);
    cd.setUint32(16,crc,true);cd.setUint32(20,e.data.length,true);cd.setUint32(24,e.data.length,true);cd.setUint16(28,e.name.length,true);cd.setUint16(30,0,true);cd.setUint16(32,0,true);cd.setUint16(34,0,true);cd.setUint16(36,0,true);cd.setUint32(38,0,true);cd.setUint32(42,offset,true);ch.set(e.name,46);
    central.push(ch);offset+=lh.length+e.data.length;
  });
  var centralSize=central.reduce(function(a,p){return a+p.length;},0);
  var eocd=new Uint8Array(22),ed=new DataView(eocd.buffer);
  ed.setUint32(0,0x06054b50,true);ed.setUint16(8,entries.length,true);ed.setUint16(10,entries.length,true);ed.setUint32(12,centralSize,true);ed.setUint32(16,offset,true);ed.setUint16(20,0,true);
  var parts=local.concat(central,[eocd]),total=parts.reduce(function(a,p){return a+p.length;},0),out=new Uint8Array(total),pos=0;
  parts.forEach(function(p){out.set(p,pos);pos+=p.length;});return out;
}
function sgXmlEsc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\r?\n/g,' ');}
function sgColName(n){var s='';while(n>=0){s=String.fromCharCode(65+(n%26))+s;n=Math.floor(n/26)-1;}return s;}
function sgBuildXlsx(rows,sheetName){
  var sheetRows=rows.map(function(row,ri){
    return '<row r="'+(ri+1)+'">'+row.map(function(v,ci){
      var ref=sgColName(ci)+(ri+1);
      if(typeof v==='number'&&isFinite(v))return '<c r="'+ref+'"'+(ri===0?' s="1"':'')+'><v>'+v+'</v></c>';
      return '<c r="'+ref+'"'+(ri===0?' s="1"':'')+' t="inlineStr"><is><t xml:space="preserve">'+sgXmlEsc(v)+'</t></is></c>';
    }).join('')+'</row>';
  }).join('');
  var maxCol=sgColName(Math.max.apply(null,rows.map(function(r){return r.length;}))-1||'A');
  var sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:'+maxCol+rows.length+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="4" width="24" customWidth="1"/><col min="5" max="16" width="14" customWidth="1"/></cols><sheetData>'+sheetRows+'</sheetData></worksheet>';
  var styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+sgXmlEsc(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>';
  var wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  var rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var types='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  return sgZipStore([
    {name:'[Content_Types].xml',data:types},{name:'_rels/.rels',data:rels},{name:'xl/workbook.xml',data:workbook},{name:'xl/_rels/workbook.xml.rels',data:wbRels},{name:'xl/styles.xml',data:styles},{name:'xl/worksheets/sheet1.xml',data:sheet}
  ]);
}
function sgExportXlsx(){
  try{
    var rows=sgRows(),meta=(STOCK_AGE&&STOCK_AGE.meta)||{};
    var head=SG_COLS.map(function(c){return c[1];});
    var data=rows.map(function(r){
      return SG_COLS.map(function(c){
        var k=c[0];
        if(k==='msku'||k==='asin'||k==='fnsku'||k==='sku')return r[k]||'';
        if(k==='total')return (Number(r.sellable)||0)+(Number(r.fba_transfer)||0)+(Number(r.pending_transfer)||0);
        if(k==='a270')return (Number(r.a270)||0)+(Number(r.a330)||0)+(Number(r.a365)||0)+(Number(r.a365p)||0);
        if(k==='wavg')return Number(r.wavg)||0;
        return Number(r[k])||0;
      });
    });
    var totalRow=SG_COLS.map(function(c,i){
      var k=c[0];
      if(i===0)return '合计（当前筛选 '+rows.length+' 个 MSKU）';
      if(k==='asin'||k==='fnsku'||k==='sku'||k==='wavg')return '';
      if(k==='a270')return (Number(data.reduce(function(a,r){return a+(Number(r[i])||0);},0))||0);
      return data.reduce(function(a,r){return a+(Number(r[i])||0);},0);
    });
    var bytes=sgBuildXlsx([head].concat(data,[totalRow]),'库龄明细');
    var blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    var a=document.createElement('a');var url=URL.createObjectURL(blob);
    var d=new Date(),ymd=(''+d.getFullYear())+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
    a.href=url;a.download='ATPROSS_库龄明细_'+ymd+'.xlsx';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(url);a.remove();},800);
    if(typeof toast==='function')toast('库龄明细已导出（'+rows.length+' 个 MSKU）');
  }catch(e){if(typeof toast==='function')toast('导出失败：'+e.message);}
}
'''
s=s.replace(marker_js,helpers+marker_js,1)
# bind button at end of sgRender before closing function; locate unique end snippet after sgRender
old_bind="  document.querySelectorAll('#sg-thead th[data-k]').forEach(function(th){th.onclick=function(){var k=th.dataset.k;if(SG_STATE.sortKey===k)SG_STATE.sortDir*=-1;else{SG_STATE.sortKey=k;SG_STATE.sortDir=(k==='msku'||k==='asin'||k==='fnsku'||k==='sku')?1:-1;}sgRender();};});\n}"
assert old_bind in s
new_bind=old_bind[:-2]+"  var sgEx=document.getElementById('sg-export-xlsx');if(sgEx)sgEx.onclick=sgExportXlsx;\n}"
s=s.replace(old_bind,new_bind,1)
HTML.write_text(s,'utf8')
print('main export patched',len(s))

# 4) Janus sync script helpers/bind + DOM button
j=json.loads(JANUS.read_text('utf8'))
for n in j.values():
    c=n.get('content')
    if not isinstance(c,str):continue
    if marker_js in c and 'function sgBuildXlsx' not in c:
        c=c.replace(marker_js,helpers+marker_js,1).replace(old_bind,new_bind,1)
        n['content']=c;break
# add button node to janus sg-filter after sg-search
sf=next((n for n in j.values() if n.get('tag')=='div' and (n.get('attributes') or {}).get('id')=='sg-filter'),None)
if sf and not any((n.get('attributes') or {}).get('id')=='sg-export-xlsx' for n in j.values()):
    import random,string
    bid='sgbtn'+''.join(random.choices(string.ascii_letters+string.digits,k=10))
    tid='sgbtnt'+''.join(random.choices(string.ascii_letters+string.digits,k=10))
    j[bid]={'page-node-id':bid,'type':'element','parentId':sf['page-node-id'],'tag':'button','attributes':{'type':'button','class':'chip','id':'sg-export-xlsx','title':'按当前筛选、排序和库龄档导出库龄明细为 Excel'},'children':[tid]}
    j[tid]={'page-node-id':tid,'type':'text','parentId':bid,'content':'⬇ 下载 Excel'}
    kids=j[sf['page-node-id']]['children']
    # insert after sg-search element
    pos=len(kids)
    for i,k in enumerate(kids):
        if j.get(k,{}).get('attributes',{}).get('id')=='sg-search':pos=i+1;break
    kids.insert(pos,bid)
# add CSS to style node in janus
for n in j.values():
    c=n.get('content')
    if isinstance(c,str) and '.sg-kpis{' in c and '#sg-export-xlsx' not in c:
        n['content']=c+'\n'+css;break
JANUS.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')),'utf8')
print('janus synced')