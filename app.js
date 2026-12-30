'use strict';
const KEY='stapla-v1', DAYS='日月火水木金土';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parse=s=>new Date(s+'T00:00:00');
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
const today=()=>ymd(new Date());
const hm=m=>m>=60?`${Math.floor(m/60)}時間${m%60?m%60+'分':''}`:`${m}分`;

const initial=()=>({updatedAt:0,
  subjects:[['国語','#ef4444'],['数学','#3b82f6'],['英語','#8b5cf6'],['理科','#10b981'],['社会','#f59e0b']].map(([name,color],i)=>({id:'s'+i,name,color})),
  books:[],plan:[],extra:[],log:{},exams:[]});
let S=initial();
try{S={...S,...JSON.parse(localStorage.getItem(KEY))}}catch(e){}
function save(){S.updatedAt=Date.now();try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast('保存できませんでした')}window.onSaved?.()}

const subj=id=>S.subjects.find(s=>s.id===id)||{name:'その他',color:'#888'};

/* その日の予定 = 曜日の繰り返し + その日だけの追加 */
function tasksOn(date){
  const w=parse(date).getDay();
  return [...S.plan.filter(p=>p.day===w&&p.from<=date&&(!p.to||date<p.to)),...S.extra.filter(e=>e.date===date)]
    .sort((a,b)=>a.start.localeCompare(b.start));
}
const isDone=(date,id)=>!!S.log[date]?.[id];
function dayStat(date){
  const t=tasksOn(date), planned=t.reduce((a,x)=>a+x.min,0);
  const done=Object.values(S.log[date]||{}).reduce((a,x)=>a+x,0);
  return {planned,done,all:t.length>0&&t.every(x=>isDone(date,x.id))};
}
function weekStart(date=today()){return addDays(date,-((parse(date).getDay()+6)%7))}
function weekStat(){
  let planned=0,done=0;const s=weekStart();
  for(let i=0;i<7;i++){const d=dayStat(addDays(s,i));planned+=d.planned;done+=d.done}
  return {planned,done,rate:planned?Math.min(100,Math.round(done/planned*100)):0};
}
const totalMin=()=>Object.values(S.log).reduce((a,d)=>a+Object.values(d).reduce((x,y)=>x+y,0),0);
function streak(){
  let n=0,d=today();
  if(!dayStat(d).done)d=addDays(d,-1);
  for(let i=0;i<1000;i++,d=addDays(d,-1)){
    const s=dayStat(d);
    if(s.done)n++;else if(s.planned)break; // 予定のない日は連続を切らない
    else if(!Object.keys(S.log).some(k=>k<d))break;
  }
  return n;
}
function badges(){
  const t=totalMin(),k=streak(),full=Object.keys(S.log).filter(d=>dayStat(d).all).length;
  return [['🌱','はじめの一歩',t>0],['🔥','3日連続',k>=3],['⚡','7日連続',k>=7],['🏅','全部達成 5日',full>=5],['📚','累計10時間',t>=600],['👑','累計100時間',t>=6000]];
}

let tab='today', weekDay=new Date().getDay();
const TABS=[['today','✅','今日'],['week','🗓','週間'],['exam','📝','テスト'],['record','🏆','記録'],['friend','👥','友達']];
function render(){
  $('#tabs').innerHTML=TABS.map(([k,i,n])=>`<button data-tab="${k}" class="${tab===k?'on':''}"><span>${i}</span>${n}</button>`).join('');
  $('#head').innerHTML=`<h1>${TABS.find(t=>t[0]===tab)[2]}</h1><button class="ghost" data-act="settings">⚙️ 設定</button>`;
  $('#view').innerHTML=VIEWS[tab]();
  if(tab==='friend')window.loadFriends?.();
}

function taskCard(t,date,editable){
  const s=subj(t.subject),done=date&&isDone(date,t.id);
  return `<div class="card task ${done?'done':''}" style="--c:${esc(s.color)}"><div class="row">
  <div class="grow" ${editable?`data-act="editTask" data-id="${t.id}"`:''}><div class="name"><b>${esc(s.name)}</b> ${esc(t.book)}</div>
  <div class="sub">${esc(t.start)}〜 ・ ${hm(t.min)}${t.note?' ・ '+esc(t.note):''}${t.date?' ・ この日だけ':''}</div></div>
  ${date?`<button class="chk" data-act="check" data-id="${t.id}">✓</button>`:'<span class="sub">編集 ›</span>'}</div></div>`;
}

const VIEWS={
today(){
  const d=today(),st=dayStat(d),w=weekStat(),p=st.planned?Math.min(100,Math.round(st.done/st.planned*100)):0;
  const lv=Math.floor(totalMin()/300)+1, xp=totalMin()%300;
  const next=S.exams.filter(e=>e.date>=d).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const now=new Date();
  return `<div class="card row"><div class="ring" style="--p:${p}"><b>${p}%</b></div><div class="grow">
   <b>${now.getMonth()+1}月${now.getDate()}日（${DAYS[now.getDay()]}）</b><div class="sub">今日 ${hm(st.done)} / ${hm(st.planned)}</div>
   <div>🔥 ${streak()}日連続　⭐ Lv.${lv}</div><div class="bar"><i style="width:${xp/3}%"></i></div>
   <div class="sub">次のレベルまで ${hm(300-xp)}・今週 ${w.rate}%</div></div></div>
  ${next?`<div class="card">⏳ <b>${esc(next.name)}</b> まで <b style="font-size:22px">${Math.round((parse(next.date)-parse(d))/864e5)}</b> 日 <span class="tag">${esc(next.type)}</span></div>`:''}
  <h2>今日やること</h2>
  ${tasksOn(d).map(t=>taskCard(t,d)).join('')||'<div class="card sub">予定はまだありません。「週間」で曜日ごとの予定を一度入れると、毎週自動で表示されます。</div>'}
  <button class="wide" data-act="addExtra">＋ 今日だけの予定を追加</button>`;
},
week(){
  const d=addDays(weekStart(),(weekDay+6)%7);
  const list=tasksOn(today()>d?addDays(d,7):d).filter(t=>!t.date);
  return `<div class="days">${[1,2,3,4,5,6,0].map(i=>`<button data-day="${i}" class="${weekDay===i?'on':''}">${DAYS[i]}</button>`).join('')}</div>
  <p class="sub">毎週${DAYS[weekDay]}曜日にくり返す予定です。合計 ${hm(list.reduce((a,x)=>a+x.min,0))}</p>
  ${list.map(t=>taskCard(t,null,true)).join('')}
  <button class="wide pri" data-act="addPlan">＋ ${DAYS[weekDay]}曜日の予定を追加</button>`;
},
exam(){
  const d=today();
  const card=e=>{
    const sc=e.scores||[],sum=sc.reduce((a,x)=>a+x.score,0),max=sc.reduce((a,x)=>a+x.max,0);
    return `<div class="card" data-act="editExam" data-id="${e.id}"><div class="row"><div class="grow"><b>${esc(e.name)}</b>
    <div class="sub">${e.date.replaceAll('-','/')}（${DAYS[parse(e.date).getDay()]}）</div></div><span class="tag">${esc(e.type)}</span></div>
    ${sc.map(x=>`<div class="row sub"><span class="grow">${esc(subj(x.subject).name)}</span><span>${x.score}/${x.max}${x.dev?`　偏差値${x.dev}`:''}</span></div>`).join('')}
    ${sc.length?`<div><b>合計 ${sum}/${max}（${Math.round(sum/max*100)}%）</b>${e.judge?'　判定 '+esc(e.judge):''}</div>`:''}</div>`;
  };
  const up=S.exams.filter(e=>e.date>=d).sort((a,b)=>a.date.localeCompare(b.date));
  const past=S.exams.filter(e=>e.date<d).sort((a,b)=>b.date.localeCompare(a.date));
  return `<button class="wide pri" data-act="addExam">＋ テスト・模試を追加</button>
  <h2>これから</h2>${up.map(card).join('')||'<div class="card sub">予定はありません</div>'}
  <h2>終わったテスト（押すと点数を入力）</h2>${past.map(card).join('')||'<div class="card sub">まだありません</div>'}`;
},
record(){
  const w=weekStat(),s=weekStart();
  const days=[...Array(7)].map((_,i)=>{const d=addDays(s,i),x=dayStat(d),p=x.planned?Math.min(100,x.done/x.planned*100):(x.done?100:0);
    return `<div class="row"><span>${DAYS[parse(d).getDay()]}</span><div class="bar grow"><i style="width:${p}%"></i></div><span class="sub">${hm(x.done)}</span></div>`}).join('');
  const by=S.subjects.map(sub=>{
    const pts=S.exams.filter(e=>e.date<=today()).sort((a,b)=>a.date.localeCompare(b.date))
      .flatMap(e=>(e.scores||[]).filter(x=>x.subject===sub.id).map(x=>({n:e.name,p:Math.round(x.score/x.max*100),dev:x.dev}))).slice(-5);
    return pts.length?`<div class="card"><b>${esc(sub.name)}</b>${pts.map(x=>`<div class="sub">${esc(x.n)}　${x.p}%${x.dev?`（偏差値${x.dev}）`:''}</div><div class="bar"><i style="width:${x.p}%;background:${esc(sub.color)}"></i></div>`).join('')}</div>`:'';
  }).join('');
  return `<div class="card"><b>今週の達成度 ${w.rate}%</b><div class="sub">${hm(w.done)} / ${hm(w.planned)}・累計 ${hm(totalMin())}</div>${days}</div>
  <h2>バッジ</h2><div class="badges">${badges().map(([i,n,on])=>`<div class="card badge ${on?'':'off'}"><span>${i}</span>${n}</div>`).join('')}</div>
  <h2>成績の推移（得点率）</h2>${by||'<div class="card sub">テストの点数を入れると表示されます</div>'}`;
},
friend(){return window.friendView?window.friendView():''}
};

/* ---- 入力画面 ---- */
const dlg=$('#dlg');
function form(title,body,onOk,onDelete){
  dlg.innerHTML=`<form><h2>${title}</h2>${body}<div class="row" style="margin-top:16px">
  ${onDelete?'<button type="button" data-x="del">削除</button>':''}<span class="grow"></span>
  <button type="button" data-x="close">閉じる</button>${onOk?'<button class="pri">保存</button>':''}</div></form>`;
  dlg.querySelector('form').onsubmit=e=>{e.preventDefault();if(onOk(new FormData(e.target),e.target)!==false){dlg.close();save();render()}};
  dlg.querySelector('[data-x=close]').onclick=()=>dlg.close();
  const del=dlg.querySelector('[data-x=del]');
  if(del)del.onclick=()=>{if(confirm('削除しますか？')){onDelete();dlg.close();save();render()}};
  dlg.open||dlg.showModal();
}
const subjectOptions=sel=>S.subjects.map(s=>`<option value="${s.id}" ${s.id===sel?'selected':''}>${esc(s.name)}</option>`).join('');

function taskForm(old,date){
  const t=old||{subject:S.subjects[0]?.id,book:'',start:'19:00',min:30,note:''};
  form(old?'予定を編集':date?'今日だけの予定':`毎週${DAYS[weekDay]}曜日の予定`,
  `<label>教科<select name="subject">${subjectOptions(t.subject)}</select></label>
  <label>参考書・内容<input name="book" list="books" value="${esc(t.book)}" required maxlength="60"></label>
  <datalist id="books">${S.books.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
  <label>開始時刻<input type="time" name="start" value="${esc(t.start)}" required></label>
  <label>時間（分）<input type="number" name="min" value="${t.min}" min="5" max="600" required></label>
  <label>メモ（ページ数など）<input name="note" value="${esc(t.note)}" maxlength="60"></label>`,
  f=>{
    const v={subject:f.get('subject'),book:f.get('book').trim(),start:f.get('start'),min:+f.get('min'),note:f.get('note').trim()};
    if(v.book&&!S.books.includes(v.book))S.books.push(v.book);
    if(!old)date?S.extra.push({id:uid(),date,...v}):S.plan.push({id:uid(),day:weekDay,from:today(),...v});
    else if(old.date||old.from===today())Object.assign(old,v);
    else{old.to=today();const id=uid();S.plan.push({...old,...v,id,from:today(),to:undefined});
      if(S.log[today()]?.[old.id]){S.log[today()][id]=S.log[today()][old.id];delete S.log[today()][old.id]}}
  },
  old&&(()=>{if(old.date){S.extra=S.extra.filter(x=>x!==old);delete S.log[old.date]?.[old.id]}else old.to=today()}));
}

function examForm(old){
  const e=old||{type:'定期試験',name:'',date:today(),scores:[]};
  const row=(x={})=>`<div class="row sc" style="margin-top:6px"><select name="ss">${subjectOptions(x.subject)}</select>
   <input name="sv" type="number" step="any" min="0" placeholder="点" value="${x.score??''}"><input name="sm" type="number" min="1" placeholder="満点" value="${x.max??100}"><input name="sd" type="number" step="any" placeholder="偏差値" value="${x.dev??''}"></div>`;
  form(old?'テストを編集・点数入力':'テストを追加',
  `<label>種類<select name="type">${['定期試験','小テスト','模試'].map(v=>`<option ${v===e.type?'selected':''}>${v}</option>`).join('')}</select></label>
  <label>名前<input name="name" value="${esc(e.name)}" required maxlength="40" placeholder="例：2学期期末"></label>
  <label>日付<input type="date" name="date" value="${e.date}" required></label>
  <label>点数（終わったら入力）</label><div id="scores">${(e.scores||[]).map(row).join('')}</div>
  <button type="button" id="addsc" class="wide">＋ 教科の点数</button>
  <label>模試の判定<input name="judge" value="${esc(e.judge)}" maxlength="10" placeholder="A〜Eなど"></label>`,
  (f,el)=>{
    const scores=[...el.querySelectorAll('.sc')].map(r=>{const q=n=>r.querySelector(`[name=${n}]`).value;
      return q('sv')===''?null:{subject:q('ss'),score:+q('sv'),max:+q('sm')||100,dev:q('sd')===''?null:+q('sd')}}).filter(Boolean);
    const v={type:f.get('type'),name:f.get('name').trim(),date:f.get('date'),judge:f.get('judge').trim(),scores};
    old?Object.assign(old,v):S.exams.push({id:uid(),...v});
  },
  old&&(()=>{S.exams=S.exams.filter(x=>x!==old)}));
  $('#addsc').onclick=()=>$('#scores').insertAdjacentHTML('beforeend',row());
}

function settings(){
  form('設定',`<label>教科</label>${S.subjects.map(s=>`<div class="row" style="margin-top:6px"><input type="color" data-c="${s.id}" value="${s.color}" style="width:52px;height:42px;padding:2px"><input data-n="${s.id}" value="${esc(s.name)}" maxlength="20"></div>`).join('')}
  <label>教科を追加<input name="new" maxlength="20" placeholder="例：情報"></label>`,
  (f)=>{S.subjects.forEach(s=>{s.name=dlg.querySelector(`[data-n=${s.id}]`).value.trim()||s.name;s.color=dlg.querySelector(`[data-c=${s.id}]`).value});
    const n=f.get('new').trim();if(n)S.subjects.push({id:uid(),name:n,color:'#ec4899'})});
}

function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2200)}
function confetti(){for(let i=0;i<30;i++){const e=document.createElement('div');e.className='confetti';e.textContent=['🎉','⭐','✨','🎊'][i%4];e.style.left=Math.random()*95+'vw';e.style.animationDelay=Math.random()*.5+'s';document.body.append(e);setTimeout(()=>e.remove(),2600)}}

document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-tab],[data-day],[data-act]');if(!el)return;
  if(el.dataset.tab){tab=el.dataset.tab;return render()}
  if(el.dataset.day){weekDay=+el.dataset.day;return render()}
  const id=el.dataset.id,d=today();
  switch(el.dataset.act){
    case'check':{const t=tasksOn(d).find(x=>x.id===id);if(!t)return render();const log=S.log[d]||={};
      if(log[id])delete log[id];else{log[id]=t.min;if(dayStat(d).all){confetti();toast('今日の予定を全部達成！🎉')}else toast(`ナイス！ +${hm(t.min)}`)}
      save();render();break}
    case'addPlan':taskForm();break;
    case'addExtra':taskForm(null,d);break;
    case'editTask':taskForm(S.plan.find(x=>x.id===id));break;
    case'addExam':examForm();break;
    case'editExam':examForm(S.exams.find(x=>x.id===id));break;
    case'settings':settings();break;
  }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dlg.open)render()});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
render();
