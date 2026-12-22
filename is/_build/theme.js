(function(){var K='is-theme',r=document.documentElement,mem=null;r.classList.add('js');
function night(){var h=new Date().getHours();return h>=20||h<7}
function until(){var d=new Date(),h=d.getHours();if(h>=20){d.setDate(d.getDate()+1);d.setHours(7,0,0,0)}else if(h<7)d.setHours(7,0,0,0);else d.setHours(20,0,0,0);return d.getTime()}
function chosen(){if(mem&&mem.u>Date.now())return mem.t;try{var c=JSON.parse(localStorage.getItem(K)||'null');if(c&&(c.t==='dark'||c.t==='light')&&c.u>Date.now())return c.t}catch(e){}return null}
window.isTheme={paint:function(){r.dataset.mode=chosen()||(night()?'dark':'light')},flip:function(){var c={t:r.dataset.mode==='dark'?'light':'dark',u:until()};mem=c;try{localStorage.setItem(K,JSON.stringify(c))}catch(e){}this.paint()}};
window.isTheme.paint()})();
