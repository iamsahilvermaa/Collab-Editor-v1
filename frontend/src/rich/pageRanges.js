// Keep the next section's opening break when deleting a middle sheet.
export function manualSheets(doc){
  const sheets=[];
  let from=0, label='';
  doc.forEach((node,pos)=>{
    if(node.type.name==='pageBreak'){
      sheets.push({from,to:pos,label});
      from=pos+node.nodeSize;
      label='';
    }else if(label.length<90){
      const text=node.textContent.trim()||({image:'Picture',mediaClip:'Media',table:'Table',horizontalRule:'Divider'}[node.type.name]||'');
      label=(label+' '+text).trim().slice(0,90);
    }
  });
  sheets.push({from,to:doc.content.size,label});
  return sheets;
}

export function removeSheet(tr,index){
  const sheets=manualSheets(tr.doc);
  if(sheets.length<2||!sheets[index])return null;
  const from=index?sheets[index-1].to:0;
  const to=index?sheets[index].to:sheets[1].from;
  tr.delete(from,to);
  if(tr.doc.lastChild?.type.name==='pageBreak')tr.insert(tr.doc.content.size,tr.doc.type.schema.nodes.paragraph.create());
  return tr.scrollIntoView();
}
