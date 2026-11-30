// View-only state: choosing a category never edits saved appearance settings.
export function setupAppearance({onChange=()=>{}}={}){
 const $=s=>document.querySelector(s),buttons=[...document.querySelectorAll('[data-appearance]')];
 let category='layout',gameOnly=false;
 function draw(){
  for(const button of buttons){const active=button.dataset.appearance===category;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;$('#'+button.getAttribute('aria-controls')).hidden=!active;}

 }
 function select(value){category=value;draw();onChange();}
 for(const button of buttons){
  button.onclick=()=>select(button.dataset.appearance);
  button.onkeydown=event=>{
   const enabled=buttons.filter(b=>!b.disabled),index=enabled.indexOf(button);let next;
   if(event.key==='ArrowRight')next=(index+1)%enabled.length;
   if(event.key==='ArrowLeft')next=(index+enabled.length-1)%enabled.length;
   if(event.key==='Home')next=0;if(event.key==='End')next=enabled.length-1;
   if(next!==undefined){event.preventDefault();enabled[next].focus();select(enabled[next].dataset.appearance);}
  };
 }
 const tabs=document.querySelector('.tabs');new ResizeObserver(()=>document.querySelector('.shell').style.setProperty('--work-tabs-height',tabs.offsetHeight+'px')).observe(tabs);
 return {
  sync(value){gameOnly=value;$('#appearance-speaking').disabled=value;if(value&&category==='speaking')category='layout';draw();}
 };
}
