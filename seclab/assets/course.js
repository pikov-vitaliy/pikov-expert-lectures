// Only the dated session gets a live marker. Reusing the material never starts a countdown.
const parts = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
function markSession(){
  const date = Object.fromEntries(parts.formatToParts(new Date()).map(p=>[p.type,p.value]));
  const now = document.querySelector('#now');
  now.hidden = true;
  document.querySelectorAll('.slot.active').forEach(item=>item.classList.remove('active'));
  if (date.year + date.month + date.day !== '20261207') return;
  const time = date.hour + ':' + date.minute;
  for (const item of document.querySelectorAll('.slot')){
    if (time >= item.dataset.start && time < item.dataset.end){
      item.classList.add('active');
      now.href = '#' + item.id;
      now.textContent = 'Сейчас идёт ' + item.querySelector('small').textContent.toLowerCase();
      now.hidden = false;
      return;
    }
  }
}
markSession();
setInterval(markSession,30000);

// Deep links can be shared with a single group, including from the offline copy.
function openExtraTask(){
  const id = location.hash.slice(1);
  if (!/^d[1-6]$/.test(id)) return;
  const task = document.getElementById(id);
  if (task && task.matches('#extra details')){
    task.open = true;
    task.scrollIntoView({block:'start'});
  }
}
window.addEventListener('hashchange', openExtraTask);
openExtraTask();
