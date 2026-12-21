import { zipSync, strToU8 } from 'fflate';
import { normalizeSetup, pageDims, splitBand } from '../rich/pageSetup.js';

const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P='http://schemas.openxmlformats.org/package/2006';
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=v=>String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const twips=mm=>Math.round(mm*1440/25.4);
const text=v=>'<w:t xml:space="preserve">'+esc(v)+'</w:t>';
const tag=(n,v)=>'<w:'+n+' w:val="'+esc(v)+'"/>';
const wrap=(n,v)=>'<w:'+n+'>'+v+'</w:'+n+'>';
const hex=s=>{
 if(/^#[a-f\d]{6}$/i.test(s))return s.slice(1);
 const rgb=/^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s);
 return rgb?rgb.slice(1).map(v=>Number(v).toString(16).padStart(2,'0')).join(''):null;
};
const align=a=>({justify:'both',center:'center',right:'right',left:'left'}[a]||'left');
function format(el,base){
 const t=el.tagName,s=el.style,f={...base};
 if(/^(STRONG|B|TH)$/.test(t)||s.fontWeight==='bold'||Number(s.fontWeight)>=600)f.b=true;
 if(['EM','I'].includes(t)||s.fontStyle==='italic')f.i=true;
 if(t==='U'||s.textDecoration.includes('underline'))f.u=true;
 if(['S','STRIKE','DEL'].includes(t)||s.textDecoration.includes('line-through'))f.strike=true;
 if(t==='A'){f.color='6045CC';f.u=true;}
 if(t==='MARK')f.bg='FFF39B';
 if(t==='SUP'||t==='SUB')f.vert=t==='SUP'?'superscript':'subscript';
 if(t==='CODE'||t==='PRE')f.font='Consolas';
 if(/^H[1-6]$/.test(t)||el.dataset.docStyle==='title'){
   f.b=true;f.size=[48,38,32,28,26,24][Number(t[1]||1)-1]||48;
 }
 if(s.fontFamily)f.font=s.fontFamily.split(',')[0].replace(/['"]/g,'').trim();
 if(/^\d+(\.\d+)?(pt|px)$/.test(s.fontSize))f.size=Math.round(parseFloat(s.fontSize)*(s.fontSize.endsWith('pt')?2:1.5));
 f.color=hex(s.color)||f.color;f.bg=hex(s.backgroundColor)||f.bg;
 return f;
}
function run(value,f={}){
 const props=(f.font?'<w:rFonts w:ascii="'+esc(f.font)+'" w:hAnsi="'+esc(f.font)+'"/>':'')+
   (f.b?'<w:b/>':'')+(f.i?'<w:i/>':'')+(f.strike?'<w:strike/>':'')+
   (f.color?tag('color',f.color):'')+(f.size?tag('sz',f.size)+tag('szCs',f.size):'')+
   (f.u?tag('u','single'):'')+(f.bg?'<w:shd w:fill="'+f.bg+'"/>':'')+(f.vert?tag('vertAlign',f.vert):'');
 return wrap('r',wrap('rPr',props)+String(value).split(/([\t\n])/).map(v=>v==='\n'?'<w:br/>':v==='\t'?'<w:tab/>':text(v)).join(''));
}
export function makeWord(root,raw,view={}){
 const setup=normalizeSetup(raw),dims=pageDims(setup),m=setup.margins;
 const width=twips(dims.w-m.left-m.right);
 const files={},rels=[],types=[],lists=[],nums=[];
 const add=(file,data)=>{files[file]=strToU8(xml+data);};
 function part(name,value,type=name){
   add('word/'+name+'.xml',value);
   types.push('<Override PartName="/word/'+name+'.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+type+'+xml"/>');
 }
 function link(type,target,external=false){
   const id='rId'+(rels.length+1);
   rels.push('<Relationship Id="'+id+'" Type="'+R+'/'+type+'" Target="'+esc(target)+'"'+(external?' TargetMode="External"':'')+'/>');
   return id;
 }
 let skipped=0,foot=0,end=0;
 function image(el){
   const match=/^data:image\/(png|jpeg|jpg|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(el.getAttribute('src')||'');
   const fallback=()=>{skipped++;return run('['+(el.alt||'Image')+']',{i:true});};
   if(!match)return fallback();
   let bytes;
   try{bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));}catch{return fallback();}
   const n=rels.length+1,path='media/image'+n+'.'+match[1].toLowerCase().replace('jpeg','jpg');
   files['word/'+path]=bytes;
   const id=link('image',path);
   const size=el.dataset.width||el.style.width||el.getAttribute('width')||'';
   const px=width/15;
   const w=Math.min(px,Math.max(1,size.endsWith('%')?px*parseFloat(size)/100:parseFloat(size)||el.naturalWidth||px));
   const h=w*(el.naturalHeight||el.height||3)/(el.naturalWidth||el.width||4);
   const scale=9525*Math.min(1,twips(dims.h-m.top-m.bottom)/15/h);
   const extent='cx="'+Math.round(w*scale)+'" cy="'+Math.round(h*scale)+'"';
   return '<w:r><w:drawing><wp:inline><wp:extent '+extent+'/><wp:docPr id="'+n+'" name="Image '+n+'" descr="'+esc(el.alt)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+extent+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
 }
 function inline(el,f){
   if(el.nodeType===3)return run(el.nodeValue,f);
   if(el.nodeType!==1)return '';
   const t=el.tagName,style=format(el,f);
   if(t==='BR')return '<w:r><w:br/></w:r>';
   if(t==='IMG')return image(el);
   if(t==='VIDEO'||t==='IFRAME'){skipped++;return run('[Video]',style);}
   if(el.hasAttribute('data-footnote'))return run(++foot,style);
   if(el.hasAttribute('data-endnote'))return run(++end,style);
   const body=Array.from(el.childNodes,n=>inline(n,style)).join('');
   const href=el.getAttribute('href')||'';
   if(t==='A'&&/^(https?:\/\/|mailto:)/i.test(href))return '<w:hyperlink r:id="'+link('hyperlink',href,true)+'">'+body+'</w:hyperlink>';
   return body;
 }
 const defaults={size:Math.round((setup.bodySize||view.size||16)*1.5),font:({mono:'Consolas',sans:'Arial',serif:'Georgia'})[setup.bodyFont||view.font]||'Georgia'};
 function paragraph(el,body,num='',depth=0){
   const style=el.style||{};
   const jc=align(el.dataset?.align||style.textAlign||view.align);
   const p=(el.hasAttribute?.('data-keep-next')?'<w:keepNext/>':'')+num+
     (view.dir==='rtl'?'<w:bidi/>':'')+'<w:spacing w:after="100" w:line="'+Math.round(240*(setup.bodyLine||view.lh||1.15))+'" w:lineRule="auto"/>'+
     (depth?'<w:ind w:left="'+depth*360+'"/>':'')+tag('jc',jc)+
     (/^H[1-6]$/.test(el.tagName)?tag('outlineLvl',Number(el.tagName[1])-1):'');
   return wrap('p',wrap('pPr',p)+body);
 }
 function blocks(el,f=defaults,depth=0,number='',prefix=''){
   let result='',buffer=prefix;
   function flush(node=el,force=false){
     if(!buffer&&!force)return;
     result+=paragraph(node,buffer,number,depth);number='';buffer='';
   }
   for(const child of el.childNodes){
     if(child.nodeType===3&&!child.nodeValue.trim()&&!buffer)continue;
     const t=child.tagName;
     if(!t){buffer+=inline(child,f);continue;}
     if(t==='LABEL'||t==='INPUT')continue;
     if(['SECTION','DIV','BLOCKQUOTE','FIGURE'].includes(t)){
       flush();result+=blocks(child,format(child,f),depth+(t==='BLOCKQUOTE'?1:0),number);number='';continue;
     }
     if(t==='UL'||t==='OL'){
       flush();
       const id=nums.length+1,ordered=t==='OL',task=child.dataset.type==='taskList';
       const start=ordered?Math.max(1,child.start||1):1;
       lists.push('<w:abstractNum w:abstractNumId="'+id+'"><w:lvl w:ilvl="0">'+tag('start',start)+tag('numFmt',ordered?'decimal':'bullet')+tag('lvlText',ordered?'%1.':'•')+'<w:pPr><w:ind w:left="'+(depth+1)*360+'" w:hanging="300"/></w:pPr></w:lvl></w:abstractNum>');
       nums.push('<w:num w:numId="'+id+'">'+tag('abstractNumId',id)+'</w:num>');
       for(const li of child.children)result+=blocks(li,f,depth+1,task?'':wrap('numPr',tag('ilvl',0)+tag('numId',id)),task?run(li.dataset.checked==='true'?'☑ ':'☐ '):'');
       continue;
     }
     if(t==='TABLE'){
       flush();
       const rows=Array.from(child.rows),cols=Math.max(1,...rows.map(row=>Array.from(row.cells).reduce((a,c)=>a+c.colSpan,0)));
       const borders=['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="5" w:color="B9BBCB"/>').join('');
       const grid=wrap('tblGrid',('<w:gridCol w:w="'+Math.round(width/cols)+'"/>').repeat(cols));
       result+=wrap('tbl',wrap('tblPr','<w:tblW w:w="5000" w:type="pct"/>'+wrap('tblBorders',borders))+grid+rows.map(row=>wrap('tr',Array.from(row.cells,c=>{
         const bg=hex(c.style.backgroundColor)||(c.tagName==='TH'?'EBE8FC':'');
         const props=(c.colSpan>1?tag('gridSpan',c.colSpan):'')+(bg?'<w:shd w:fill="'+bg+'"/>':'');
         return wrap('tc',wrap('tcPr',props)+(blocks(c,format(c,f))||'<w:p/>'));
       }).join(''))).join(''));
       continue;
     }
     if(t==='HR'){
       flush();result+=child.hasAttribute('data-page-break')?'<w:p><w:r><w:br w:type="page"/></w:r></w:p>':'<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6"/></w:pBdr></w:pPr></w:p>';continue;
     }
     if(/^(P|H[1-6]|PRE|IMG|FIGCAPTION)$/.test(t)){
       buffer+=inline(child,f);flush(child,true);continue;
     }
     buffer+=inline(child,f);
   }
   flush();return result;
 }
 const body=blocks(root);
 if(nums.length){part('numbering',wrap('numbering',lists.join('')+nums.join('')).replace('<w:numbering>','<w:numbering xmlns:w="'+W+'">'));link('numbering','numbering.xml');}
 let refs='';
 for(const kind of ['header','footer'])for(const [suffix,type] of [['','default'],['First','first'],['Even','even']]){
   const value=setup[kind+suffix];
   if(!value||(suffix==='First'&&!setup.diffFirst)||(suffix==='Even'&&!setup.oddEven))continue;
   const name=kind+suffix,band=splitBand(value),node=kind==='header'?'hdr':'ftr';
   const content=Object.values(band).map(v=>v.split(/(\{pages?\})/).map(x=>x==='{page}'||x==='{pages}'?'<w:fldSimple w:instr="'+(x==='{page}'?'PAGE':'NUMPAGES')+'"/>':run(x,{size:18})).join('')).join('<w:r><w:tab/></w:r>');
   part(name,'<w:'+node+' xmlns:w="'+W+'"><w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="'+Math.round(width/2)+'"/><w:tab w:val="right" w:pos="'+width+'"/></w:tabs></w:pPr>'+content+'</w:p></w:'+node+'>',kind);
   refs+='<w:'+kind+'Reference w:type="'+type+'" r:id="'+link(kind,name+'.xml')+'"/>';
 }
 if(setup.oddEven){part('settings','<w:settings xmlns:w="'+W+'"><w:evenAndOddHeaders/></w:settings>');link('settings','settings.xml');}
 const sect=refs+'<w:pgSz w:w="'+twips(dims.w)+'" w:h="'+twips(dims.h)+'" w:orient="'+setup.orientation+'"/><w:pgMar '+['top','right','bottom','left'].map(k=>'w:'+k+'="'+twips(m[k])+'"').join(' ')+' w:header="360" w:footer="360" w:gutter="0"/><w:cols w:num="'+setup.columns+'" w:space="'+twips(setup.columnGap)+'"/>'+(setup.diffFirst?'<w:titlePg/>':'');
 part('document','<w:document xmlns:w="'+W+'" xmlns:r="'+R+'" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'+(setup.pageColor?'<w:background w:color="'+esc(setup.pageColor.slice(1))+'"/>':'')+wrap('body',body+wrap('sectPr',sect))+'</w:document>','document.main');
 add('word/_rels/document.xml.rels','<Relationships xmlns="'+P+'/relationships">'+rels.join('')+'</Relationships>');
 add('_rels/.rels','<Relationships xmlns="'+P+'/relationships"><Relationship Id="rId1" Type="'+R+'/officeDocument" Target="word/document.xml"/></Relationships>');
 add('[Content_Types].xml','<Types xmlns="'+P+'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+['png','jpg','gif'].map(k=>'<Default Extension="'+k+'" ContentType="image/'+(k==='jpg'?'jpeg':k)+'"/>').join('')+types.join('')+'</Types>');
 return {bytes:zipSync(files,{level:4}),skipped};
}
