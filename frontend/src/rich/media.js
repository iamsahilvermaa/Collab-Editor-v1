// Only direct media sources, never a remote frame or arbitrary markup.
export function mediaSource(kind,value){
  if(!['audio','video'].includes(kind)||typeof value!=='string')return '';
  if(value.startsWith('data:'+kind+'/')){
    return value.length<=810000 && /^data:(video\/(mp4|webm|ogg)|audio\/(mpeg|mp4|wav|ogg|webm));base64,[A-Za-z0-9+/]+=*$/.test(value)?value:'';
  }
  if(!/^https:\/\//i.test(value)||value.length>4096)return '';
  try{
    const url=new URL(value);
    return url.hostname && !url.username && !url.password ? url.href : '';
  }catch{return '';}
}
