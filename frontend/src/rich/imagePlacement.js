// x is the fraction of the free paper width. y is a vertical shift in paper widths.
export function placement(x,y){
  const limit=(v,min,max)=>Math.min(max,Math.max(min,Number(v)||0));
  return {x:+limit(x,0,1).toFixed(5),y:+limit(y,-20,20).toFixed(5)};
}
export const positionAttribute={
  default:null,
  parseHTML:el=>{
    const raw=el.getAttribute('data-placement');
    return raw?placement(...raw.split(',').slice(0,2)):null;
  },
  renderHTML:attrs=>{
    if(!attrs.placement)return {};
    const {x,y}=placement(attrs.placement.x,attrs.placement.y);
    return {'data-placement':x+','+y,style:[
      'display:block','float:none','margin:0','position:relative','z-index:1',
      'left:calc(var(--sheet-width,100%) * '+x+' - var(--page-edge-left,0px) - var(--sheet-border,0px))',
      'translate:'+(-100*x)+'% calc(var(--sheet-width,100vw) * '+y+')'
    ].join(';')};
  }
};
