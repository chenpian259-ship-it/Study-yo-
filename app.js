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
  books:[],plan:[],extra:[],log:{},exams:[],todos:[],decks:[],theme:'',shareStudy:true,remind:true});
let S=initial();
try{S={...S,...JSON.parse(localStorage.getItem(KEY))}}catch(e){}
function save(){S.updatedAt=Date.now();try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast('保存できませんでした')}window.onSaved?.()}

const subj=id=>S.subjects.find(s=>s.id===id)||{name:'その他',color:'#888'};

/* その日の予定 = 曜日の繰り返し + その日だけの追加 */
function tasksOn(date){
  const w=parse(date).getDay();
  return [...S.plan.filter(p=>(p.day===w||p.day===-1)&&p.from<=date&&(!p.to||date<p.to)),...S.extra.filter(e=>e.date===date)]
    .sort((a,b)=>a.start.localeCompare(b.start));
}
const isDone=(date,id)=>S.log[date]?.[id]!==undefined;
/* ログのキー: 予定ID（完了） / p:予定ID:乱数（途中まで） / p:@教科ID:乱数（自由タイマー） */
const partialMin=(date,id)=>Object.entries(S.log[date]||{}).filter(([k])=>k.startsWith(`p:${id}:`)).reduce((a,[,v])=>a+v,0);
function subjectMinutes(from){
  const map=new Map([...S.plan,...S.extra].map(t=>[t.id,t.subject])),out={};
  for(const[date,day]of Object.entries(S.log)){if(date<from)continue;
    for(const[k,v]of Object.entries(day)){const ref=k.startsWith('p:')?k.split(':')[1]:k,sid=ref[0]==='@'?ref.slice(1):map.get(ref);
      const name=subj(sid).name;out[name]=out[name]||{min:0,color:subj(sid).color};out[name].min+=v}}
  return Object.entries(out).filter(([,x])=>x.min).sort((a,b)=>b[1].min-a[1].min);
}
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
  return [['sprout','はじめの一歩',t>0],['flame','3日連続',k>=3],['bolt','7日連続',k>=7],['medal','全部達成 5日',full>=5],['book','累計10時間',t>=600],['crown','累計100時間',t>=6000]];
}

let tab='today', weekDay=new Date().getDay();
const svg=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ic=n=>`<i class="ic">${ICON[n]}</i>`;
const ICON={
  plus:svg('<path d="M12 5v14M5 12h14"/>'),check:svg('<path d="M5 12.5l4.500 4.500L19 7.500"/>'),play:svg('<path d="M8 5.500l11 6.500-11 6.500z"/>'),
  clock:svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.500 2M9 2h6"/>'),flame:svg('<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.500-6 1.500 1 2 2 2 3 1.500-2 2-5 1.500-8z"/>'),
  star:svg('<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.800L12 16.800l-5.300 2.800 1.100-5.800-4.300-4.100 5.900-.8z"/>'),
  hourglass:svg('<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>'),
  sprout:svg('<path d="M12 21v-9"/><path d="M12 13C12 9 9 7 4 7c0 4 3 6 8 6zM12 11c0-4 3-7 8-7 0 4-3 7-8 7z"/>'),
  bolt:svg('<path d="M13 3L5 13.500h6L10.500 21l8.500-11h-6z"/>'),medal:svg('<circle cx="12" cy="15" r="6"/><path d="M8.500 10L6 3h4l2 5 2-5h4l-2.500 7"/>'),
  book:svg('<path d="M12 6c-2-1.500-5-2-9-1.500v14c4-.5 7 0 9 1.500 2-1.500 5-2 9-1.500v-14c-4-.5-7 0-9 1.500zM12 6v14"/>'),
  crown:svg('<path d="M4 18L3 7l5 4 4-6 4 6 5-4-1 11zM4 21h16"/>'),
  camera:svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),chat:svg('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  send:svg('<path d="M4 12l16-8-6 17-3-7z"/><path d="M11 14l9-10"/>'),
  news:svg('<path d="M3 10v4h4l9 5V5l-9 5zM19 9a4 4 0 0 1 0 6"/>'),
  help:svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>'),
  group:svg('<circle cx="12" cy="8" r="3"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/><path d="M7 19c0-3 2.2-5 5-5s5 2 5 5M2 18c0-2 1.3-3.5 3.5-3.5M22 18c0-2-1.3-3.5-3.5-3.5"/>'),
  bell:svg('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'),
  today:svg('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M9.5 14.5l2 2 3.5-3.5"/>'),
  week:svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M8 14h2M14 14h2"/>'),
  exam:svg('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>'),
  record:svg('<path d="M4 20h16"/><path d="M7 16v-5M12 16V5M17 16v-8"/>'),
  friend:svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.500 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M17 14c2.400 0 4 2 4 4.500"/>'),
  gear:svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>')};
ICON.chat2=ICON.chat;
const TABS=[['today','今日'],['week','週間'],['exam','テスト'],['record','記録'],['friend','マイページ'],['chat','チャット']];
function applyTheme(){
  const r=document.documentElement.style;S.theme?r.setProperty('--accent',S.theme):r.removeProperty('--accent');
  document.querySelector('meta[name=theme-color]').content=S.theme||'#4f46e5';
}
function render(){
  applyTheme();
  $('#tabs').innerHTML=TABS.map(([k,n])=>`<button data-tab="${k}" class="${tab===k?'on':''}"><span>${ICON[k]}${k==='chat'&&window.unreadCount?`<em class="dot">${window.unreadCount}</em>`:''}</span>${n}</button>`).join('');
  $('#head').innerHTML=`<h1>${TABS.find(t=>t[0]===tab)[1]}</h1><div class="row"><button class="iconbtn ${window.newsUnread?'new':''}" data-act="news" aria-label="お知らせ">${ICON.news}</button><button class="iconbtn" data-act="guide" aria-label="使い方">${ICON.help}</button><button class="iconbtn" data-act="settings" aria-label="設定">${ICON.gear}</button></div>`;
  $('#view').innerHTML=VIEWS[tab]();
  if(tab==='friend'||tab==='chat')window.loadFriends?.();
  if(tab==='week')setupGrid();
}

function taskCard(t,date,editable){
  const s=subj(t.subject),done=date&&isDone(date,t.id);
  const got=date&&!done?partialMin(date,t.id):0,pct=got?Math.min(99,Math.round(got/t.min*100)):0;
  return `<div class="card task ${done?'done':''}" style="--c:${esc(s.color)}"><div class="row">
  <div class="grow" ${editable?`data-act="editTask" data-id="${t.id}"`:''}><div class="name"><b>${esc(s.name)}</b> ${esc(t.book)}</div>
  <div class="sub">${esc(t.start)}〜 ・ ${hm(t.min)}${t.note?' ・ '+esc(t.note):''}${t.date?' ・ この日だけ':t.day===-1?' ・ 毎日':''}</div></div>
  ${date&&!done&&!got?`<button class="play" data-act="timer" data-id="${t.id}" aria-label="タイマー開始">${ICON.play}</button>`:''}
  ${got?`<button class="chk part" data-act="partial" data-id="${t.id}" style="--p:${pct}" aria-label="${pct}%">${ICON.check}</button>`
    :date?`<button class="chk" data-act="check" data-id="${t.id}" aria-label="完了">${ICON.check}</button>`:'<span class="sub">編集 ›</span>'}</div>
  ${got?`<div class="row prog"><div class="bar grow"><i style="width:${pct}%"></i></div><b>${pct}%</b></div>
   <button class="wide rest" data-act="timer" data-id="${t.id}">${ICON.play}残りをやる（あと${hm(t.min-got)}）</button>`:''}</div>`;
}

const VIEWS={
today(){
  const d=today(),st=dayStat(d),w=weekStat(),p=st.planned?Math.min(100,Math.round(st.done/st.planned*100)):0;
  const lv=Math.floor(totalMin()/300)+1, xp=totalMin()%300;
  const next=S.exams.filter(e=>e.date>=d).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const now=new Date();
  return `<div class="card row hero"><div class="ring" style="--p:${p}"><b>${p}%</b></div><div class="grow">
   <b>${now.getMonth()+1}月${now.getDate()}日（${DAYS[now.getDay()]}）</b><div class="sub">今日 ${hm(st.done)} / ${hm(st.planned)}</div>
   <div>${ic('flame')}${streak()}日連続　${ic('star')}Lv.${lv}</div><div class="bar"><i style="width:${xp/3}%"></i></div>
   <div class="sub">次のレベルまで ${hm(300-xp)}・今週 ${w.rate}%</div></div></div>
  ${next?`<div class="card">${ic('hourglass')}<b>${esc(next.name)}</b> まで <b style="font-size:22px">${Math.round((parse(next.date)-parse(d))/864e5)}</b> 日 <span class="tag">${esc(next.type)}</span></div>`:''}
  <h2>今日やること</h2>
  ${tasksOn(d).map(t=>taskCard(t,d)).join('')||'<div class="card sub">予定はまだありません。「週間」で曜日ごとの予定を一度入れると、毎週自動で表示されます。</div>'}
  <div class="row"><button class="wide" data-act="addExtra">${ic('plus')}今日だけの予定</button><button class="wide pri" data-act="freeTimer">${ic('clock')}タイマー勉強</button></div>
  <h2>提出物・宿題</h2>
  ${[...S.todos].filter(t=>!t.done).sort((a,b)=>a.due.localeCompare(b.due)).map(t=>{const n=Math.round((parse(t.due)-parse(d))/864e5),s=subj(t.subject);
    return `<div class="card task row" style="--c:${esc(s.color)}"><div class="grow" data-act="editTodo" data-id="${t.id}"><b>${esc(t.title)}</b><div class="sub">${esc(s.name)} ・ <span class="${n<=2?'warn':''}">${n<0?`${-n}日過ぎています`:n===0?'今日まで':`あと${n}日`}</span></div></div><button class="chk" data-act="doneTodo" data-id="${t.id}" aria-label="完了">${ICON.check}</button></div>`}).join('')||'<div class="card sub">未提出のものはありません</div>'}
  <button class="wide" data-act="addTodo">${ic('plus')}提出物を追加</button>`;
},
week(){
  const seg=`<div class="days"><button data-act="weekGrid" class="${weekMode==='grid'?'on':''}">表</button><button data-act="weekList" class="${weekMode==='list'?'on':''}">リスト</button></div>`;
  if(weekMode==='grid')return seg+gridView();
  const d=addDays(weekStart(),(weekDay+6)%7);
  const list=weekDay<0?S.plan.filter(p=>p.day===-1&&!p.to).sort((a,b)=>a.start.localeCompare(b.start)):tasksOn(today()>d?addDays(d,7):d).filter(t=>!t.date);
  const name=weekDay<0?'毎日':`${DAYS[weekDay]}曜日`;
  return seg+`<div class="days">${[-1,1,2,3,4,5,6,0].map(i=>`<button data-day="${i}" class="${weekDay===i?'on':''}">${i<0?'毎日':DAYS[i]}</button>`).join('')}</div>
  <p class="sub">${weekDay<0?'毎日':'毎週'+name+'に'}くり返す予定です。合計 ${hm(list.reduce((a,x)=>a+x.min,0))}</p>
  ${list.map(t=>taskCard(t,null,true)).join('')}
  <button class="wide pri" data-act="addPlan">${ic('plus')}${name}の予定を追加</button>`;
},
exam(){
  const seg=`<div class="days"><button data-act="segExam" class="${examSeg==='exam'?'on':''}">テスト</button><button data-act="segCard" class="${examSeg==='card'?'on':''}">暗記カード</button></div>`;
  if(examSeg==='card')return seg+deckView();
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
  return seg+`<button class="wide pri" data-act="addExam">${ic('plus')}テスト・模試を追加</button>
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
  ${[['今週の教科バランス',weekStart()],['これまでの教科バランス','0']].map(([title,from])=>{const l=subjectMinutes(from),max=l[0]?.[1].min;
    return `<h2>${title}</h2><div class="card">${l.map(([n,x])=>`<div class="row"><span style="width:56px">${esc(n)}</span><div class="bar grow"><i style="width:${x.min/max*100}%;background:${esc(x.color)}"></i></div><span class="sub">${hm(x.min)}</span></div>`).join('')||'<span class="sub">勉強を記録すると表示されます</span>'}</div>`}).join('')}
  <h2>バッジ</h2><div class="badges">${badges().map(([i,n,on])=>`<div class="card badge ${on?'':'off'}"><span>${ICON[i]}</span>${n}</div>`).join('')}</div>
  <h2>成績の推移（得点率）</h2>${by||'<div class="card sub">テストの点数を入れると表示されます</div>'}`;
},
friend(){return window.friendView?window.friendView():''},
chat(){return window.friendView?window.friendView():''}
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

function taskForm(old,date,init){
  const t=old||{subject:S.subjects[0]?.id,book:'',start:'19:00',min:30,note:'',...init};
  form(old?'予定を編集':date?'今日だけの予定':weekDay<0?'毎日の予定':`毎週${DAYS[weekDay]}曜日の予定`,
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
    else if(old.date)Object.assign(old,v);
    else changePlan(old,v);
  },
  old&&(()=>{if(old.date){S.extra=S.extra.filter(x=>x!==old);delete S.log[old.date]?.[old.id]}else old.to=today()}));
}
/* くり返しの予定を変える。過去の記録が変わらないように、前の予定は今日で終わらせて新しく作る */
function changePlan(old,v){
  if(old.from===today())return Object.assign(old,v);
  old.to=today();const id=uid();S.plan.push({...old,...v,id,from:today(),to:undefined});
  const log=S.log[today()];if(!log)return;
  for(const k of Object.keys(log)){
    if(k===old.id){log[id]=log[k];delete log[k]}
    else if(k.startsWith(`p:${old.id}:`)){log[k.replace(old.id,id)]=log[k];delete log[k]}
  }
}

/* ---- 週間の表（ブロックをドラッグで動かす） ---- */
let weekMode='grid',gridPos=null,dragged=0;
const HOUR=72,ORDER=[-1,1,2,3,4,5,6,0];
const toMin=s=>{const[h,m]=s.split(':').map(Number);return h*60+m};
const toTime=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
const activePlans=()=>S.plan.filter(p=>!p.to);
/* 時間が重なるブロックは横に並べる */
function lanes(list){
  const out=[];let group=[],ends=[],until=0;
  const flush=()=>{group.forEach(g=>g.n=ends.length);group=[];ends=[]};
  for(const t of [...list].sort((a,b)=>a.start.localeCompare(b.start))){
    const s=toMin(t.start),e=s+Math.max(t.min,30);
    if(s>=until)flush();
    let i=ends.findIndex(x=>x<=s);if(i<0)i=ends.length;ends[i]=e;until=Math.max(until,e);
    const g={t,i};group.push(g);out.push(g);
  }
  flush();return out;
}
function gridView(){
  const plans=activePlans();
  const first=Math.min(6,...plans.map(p=>Math.floor(toMin(p.start)/60)));
  const y=m=>(m/60-first)*HOUR,height=(24-first)*HOUR;
  const block=({t,i,n})=>{const s=subj(t.subject);
    return `<div class="block ${t.day===-1?'daily':''}" data-block="${t.id}" style="--c:${esc(s.color)};top:${y(toMin(t.start))}px;height:${Math.max(26,Math.min(t.min,1440-toMin(t.start))/60*HOUR-2)}px;left:${i/n*100}%;width:calc(${100/n}% - 2px)"><b>${esc(s.name)}</b><span>${esc(t.book)}</span><small ${t.min<45?'hidden':''}>${esc(t.start)}・${hm(t.min)}</small></div>`};
  return `<p class="sub">ブロックはドラッグで移動、押すと複製・削除。空いている所を押すと追加できます。</p>
  <div class="grid" data-first="${first}"><div class="ghead"><span></span>${ORDER.map(d=>`<b class="${d===new Date().getDay()?'now':''}">${d<0?'毎日':DAYS[d]}</b>`).join('')}</div>
  <div class="gbody" style="height:${height}px"><div class="times">${[...Array(24-first)].map((_,i)=>`<span style="top:${i*HOUR}px">${first+i}時</span>`).join('')}</div>
  ${ORDER.map(d=>`<div class="col" data-col="${d}">${lanes(plans.filter(p=>p.day===d)).map(block).join('')}</div>`).join('')}</div></div>
  <div class="row"><button class="wide pri" data-act="addToday">${ic('plus')}予定を追加</button><button class="wide" data-act="addDaily">${ic('plus')}毎日の予定</button></div>`;
}
/* 表のスクロール位置は、描き直しても変えない */
function setupGrid(){
  const g=$('.grid');if(!g)return;
  if(gridPos){g.scrollTop=gridPos[0];g.scrollLeft=gridPos[1]}
  else{const starts=activePlans().map(p=>toMin(p.start)),first=+g.dataset.first;
    g.scrollTop=((starts.length?Math.min(...starts):16*60)/60-first-.5)*HOUR}
  g.onscroll=()=>gridPos=[g.scrollTop,g.scrollLeft];
}
function blockMenu(t){
  dlg.onclick=null;
  dlg.innerHTML=`<h2>${esc(subj(t.subject).name)} ${esc(t.book)}</h2><p class="sub">${t.day===-1?'毎日':DAYS[t.day]+'曜日'} ${esc(t.start)}〜・${hm(t.min)}</p>
  <button class="wide pri" data-m="edit">編集</button><button class="wide" data-m="copy">複製</button><button class="wide warn" data-m="del">削除</button><button class="wide ghost" data-m="close">閉じる</button>`;
  dlg.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{const m=b.dataset.m;
    if(m==='edit'){weekDay=t.day;return taskForm(t)}
    if(m==='copy'){const end=toMin(t.start)+t.min;
      S.plan.push({...t,id:uid(),from:today(),to:undefined,start:end<=1425?toTime(end):t.start});save();render();toast('複製しました。ドラッグで移動できます')}
    if(m==='del'){if(!confirm(t.day===-1?'毎日の予定を削除しますか？（全部の曜日から消えます）':'この予定を削除しますか？'))return;t.to=today();save();render()}
    dlg.close();
  });
  dlg.showModal();
}
document.addEventListener('pointerdown',e=>{
  const el=e.target.closest?.('[data-block]');if(!el||e.button>0)return;
  const t=S.plan.find(p=>p.id===el.dataset.block),g=el.closest('.grid');if(!t||!g)return;
  e.preventDefault();
  const body=g.querySelector('.gbody'),cols=[...g.querySelectorAll('.col')],first=+g.dataset.first;
  const grabY=e.clientY-el.getBoundingClientRect().top,x0=e.clientX,y0=e.clientY;
  let x=x0,y=y0,moving=false,ghost=null,col=null,start=0,auto=0;
  const place=()=>{
    const br=body.getBoundingClientRect();
    col=cols.find(c=>{const r=c.getBoundingClientRect();return x>=r.left&&x<r.right})||col||el.parentElement;
    start=Math.max(first*60,Math.min(1425,Math.round(((y-grabY-br.top)/HOUR+first)*4)*15));
    if(ghost.parentElement!==col)col.append(ghost);
    ghost.style.top=(start/60-first)*HOUR+'px';ghost.querySelector('small').textContent=`${toTime(start)}・${hm(t.min)}`;
  };
  const move=ev=>{
    if(ev.pointerId!==e.pointerId)return;
    x=ev.clientX;y=ev.clientY;
    if(!moving){if(Math.hypot(x-x0,y-y0)<7)return;moving=true;
      ghost=el.cloneNode(true);ghost.classList.add('ghostblock');ghost.style.left='0';ghost.style.width='calc(100% - 2px)';el.style.opacity=.3;
      el.parentElement.append(ghost);
      /* 端まで持っていくと表がスクロールする */
      auto=setInterval(()=>{const r=g.getBoundingClientRect();
        const dx=x>r.right-28?9:x<r.left+56?-9:0,dy=y>r.bottom-36?9:y<r.top+66?-9:0;
        if(dx||dy){g.scrollBy(dx,dy);place()}},30);
    }
    place();
  };
  const end=ev=>{
    if(ev.pointerId!==e.pointerId)return;
    removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('pointercancel',end);clearInterval(auto);
    if(!moving){if(ev.type==='pointerup'){dragged=Date.now();setTimeout(()=>blockMenu(t),50)}return}
    dragged=Date.now();
    const day=+col.dataset.col,time=toTime(start);
    /* 毎日と曜日の間で動かすと、出る日が変わるので確かめる */
    const ok=day===t.day||(day!==-1&&t.day!==-1)||confirm(day===-1?'この予定を毎日の予定にしますか？':`この予定を${DAYS[day]}曜日だけにしますか？（ほかの曜日からは消えます）`);
    if(ev.type==='pointerup'&&ok&&(day!==t.day||time!==t.start)){changePlan(t,{day,start:time});save()}
    render();
  };
  addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('pointercancel',end);
});
document.addEventListener('click',e=>{
  const col=e.target.closest?.('.col');if(!col||e.target.closest('[data-block]')||Date.now()-dragged<400)return;
  const first=+col.closest('.grid').dataset.first;
  const n=Math.max(0,Math.min(1410,Math.floor(((e.clientY-col.getBoundingClientRect().top)/HOUR+first)*2)*30));
  weekDay=+col.dataset.col;taskForm(null,null,{start:toTime(n)});
});

function examForm(old){
  const e=old||{type:'定期試験',name:'',date:today(),scores:[]};
  const row=(x={})=>`<div class="row sc" style="margin-top:6px"><select name="ss">${subjectOptions(x.subject)}</select>
   <input name="sv" type="number" step="any" min="0" placeholder="点" value="${x.score??''}"><input name="sm" type="number" min="1" placeholder="満点" value="${x.max??100}"><input name="sd" type="number" step="any" placeholder="偏差値" value="${x.dev??''}"></div>`;
  form(old?'テストを編集・点数入力':'テストを追加',
  `<label>種類<select name="type">${['定期試験','小テスト','模試'].map(v=>`<option ${v===e.type?'selected':''}>${v}</option>`).join('')}</select></label>
  <label>名前<input name="name" value="${esc(e.name)}" required maxlength="40" placeholder="例：2学期期末"></label>
  <label>日付<input type="date" name="date" value="${e.date}" required></label>
  <label>点数（終わったら入力）</label><div id="scores">${(e.scores||[]).map(row).join('')}</div>
  <button type="button" id="addsc" class="wide">${ic('plus')}教科の点数</button>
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
  <label>教科を追加<input name="new" maxlength="20" placeholder="例：情報"></label>
  <label>テーマカラー</label><div class="swatches">${THEMES.map(([c,n])=>`<input type="radio" name="theme" value="${c}" aria-label="${n}" style="--s:${c||'#4f46e5'}" ${(S.theme||'')===c?'checked':''}>`).join('')}</div>
  <label class="row" style="color:inherit"><input type="checkbox" name="share" style="width:22px;height:22px" ${S.shareStudy!==false?'checked':''}> タイマー中は友達に「勉強中」と表示</label>
  <label class="row" style="color:inherit"><input type="checkbox" name="remind" style="width:22px;height:22px" ${S.remind!==false?'checked':''}> 予定の開始時刻に通知する</label>
  <div id="pushSet"></div>`,
  (f)=>{S.subjects.forEach(s=>{s.name=dlg.querySelector(`[data-n=${s.id}]`).value.trim()||s.name;s.color=dlg.querySelector(`[data-c=${s.id}]`).value});
    S.theme=f.get('theme')||'';S.shareStudy=!!f.get('share');S.remind=!!f.get('remind');window.onTimer?.();
    const n=f.get('new').trim();if(n)S.subjects.push({id:uid(),name:n,color:'#ec4899'})});
  window.pushSetting?.($('#pushSet'));
}

const THEMES=[['','インディゴ'],['#2563eb','青'],['#0f766e','青緑'],['#15803d','緑'],['#db2777','ピンク'],['#dc2626','赤'],['#c2410c','オレンジ'],['#7c3aed','紫'],['#64748b','グレー']];

/* ---- 暗記カード ---- */
let examSeg='exam',openDeck=null;
function deckView(){
  const k=S.decks.find(x=>x.id===openDeck);
  if(!k)return `<button class="wide pri" data-act="addDeck">${ic('plus')}カードの束を作る</button>`+(S.decks.map(x=>{const s=subj(x.subject);
    return `<div class="card task row" style="--c:${esc(s.color)}" data-act="openDeck" data-id="${x.id}"><div class="grow"><b>${esc(x.name)}</b><div class="sub">${esc(s.name)} ・ ${x.cards.length}枚 ・ 覚えた ${x.cards.filter(c=>c.ok).length}枚</div></div><span class="sub">開く ›</span></div>`}).join('')||'<div class="card sub">英単語や用語の束を作って覚えよう</div>');
  const left=k.cards.filter(c=>!c.ok).length;
  return `<div class="row"><button data-act="closeDeck">‹ 一覧</button><b class="grow">${esc(k.name)}</b><button class="ghost" data-act="editDeck">編集</button></div>
  <div class="row"><button class="wide pri" data-act="studyLeft" ${left?'':'disabled'}>まだの${left}枚を学習</button><button class="wide" data-act="studyAll" ${k.cards.length?'':'disabled'}>全部</button></div>
  <button class="wide" data-act="addCard">${ic('plus')}カードを追加</button>
  ${k.cards.map(c=>`<div class="card row" data-act="editCard" data-id="${c.id}"><div class="grow"><b>${esc(c.q)}</b><div class="sub">${esc(c.a)}</div></div>${c.ok?`<span class="tag">覚えた</span>`:''}</div>`).join('')}`;
}
function deckForm(old){
  const k=old||{name:'',subject:S.subjects[0]?.id};
  form(old?'束を編集':'カードの束を作る',`<label>名前<input name="name" value="${esc(k.name)}" required maxlength="40" placeholder="例：英単語 Unit1"></label><label>教科<select name="subject">${subjectOptions(k.subject)}</select></label>`,
  f=>{const v={name:f.get('name').trim(),subject:f.get('subject')};if(old)Object.assign(old,v);else{const id=uid();S.decks.push({id,cards:[],...v});openDeck=id}},
  old&&(()=>{S.decks=S.decks.filter(x=>x!==old);openDeck=null}));
}
function cardForm(old){
  const k=S.decks.find(x=>x.id===openDeck);if(!k)return;
  const c=old||{q:'',a:''};
  form(old?'カードを編集':'カードを追加',`<label>表（問題）<textarea name="q" rows="2" required maxlength="200">${esc(c.q)}</textarea></label><label>裏（答え）<textarea name="a" rows="2" required maxlength="300">${esc(c.a)}</textarea></label>
  ${old?'':'<label class="row"><input type="checkbox" name="more" style="width:22px;height:22px" checked> 保存して続けて追加</label>'}`,
  f=>{const v={q:f.get('q').trim(),a:f.get('a').trim()};if(old)Object.assign(old,v);else{k.cards.push({id:uid(),ok:false,...v});if(f.get('more'))setTimeout(()=>cardForm(),50)}},
  old&&(()=>{k.cards=k.cards.filter(x=>x!==old)}));
}
function study(all){
  const k=S.decks.find(x=>x.id===openDeck);if(!k)return;
  const list=k.cards.filter(c=>all||!c.ok).sort(()=>Math.random()-.5);if(!list.length)return;
  let i=0,back=false,good=0;
  const el=document.createElement('div');el.id='study';el.className='overlay';document.body.append(el);
  const draw=()=>{const c=list[i];
    el.innerHTML=c?`<div class="sub">${i+1} / ${list.length}</div><button class="flash ${back?'back':''}" data-s="flip">${esc(back?c.a:c.q)}</button>
      <div class="sub">${back?'答え':'タップで答えを見る'}</div><div class="row">${back?'<button data-s="ng">まだ</button><button class="pri" data-s="ok">覚えた</button>':''}<button class="ghost" data-s="end">やめる</button></div>`
      :`<h2>おつかれさま！</h2><p>${list.length}枚中 ${good}枚 覚えた</p><button class="pri" data-s="end">閉じる</button>`};
  el.onclick=e=>{const a=e.target.closest('[data-s]')?.dataset.s;if(!a)return;
    if(a==='flip')back=!back;
    if(a==='ok'||a==='ng'){list[i].ok=a==='ok';if(a==='ok')good++;i++;back=false;save();if(i===list.length&&good===list.length)confetti()}
    if(a==='end'){el.remove();return render()}
    draw()};
  draw();
}

function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2200)}
function confetti(){for(let i=0;i<30;i++){const e=document.createElement('div');e.className='confetti';e.style.background=['#4f46e5','#10b981','#fde047','#ef4444'][i%4];e.style.left=Math.random()*95+'vw';e.style.animationDelay=Math.random()*.5+'s';document.body.append(e);setTimeout(()=>e.remove(),2600)}}

document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-tab],[data-day],[data-act]');if(!el)return;
  if(el.dataset.tab){tab=el.dataset.tab;return render()}
  if(el.dataset.day){weekDay=+el.dataset.day;return render()}
  const id=el.dataset.id,d=today();
  switch(el.dataset.act){
    case'check':{const t=tasksOn(d).find(x=>x.id===id);if(!t)return render();const log=S.log[d]||={};
      if(id in log)delete log[id];else{log[id]=Math.max(0,t.min-partialMin(d,id));if(dayStat(d).all){confetti();toast('今日の予定を全部達成！')}else toast(`ナイス！ +${hm(t.min)}`)}
      save();render();break}
    case'addPlan':taskForm();break;
    case'weekGrid':weekMode='grid';render();break;
    case'weekList':weekMode='list';render();break;
    case'addToday':weekDay=new Date().getDay();taskForm();break;
    case'addDaily':weekDay=-1;taskForm();break;
    case'timer':{const t=tasksOn(d).find(x=>x.id===id);if(t)startTimer({taskId:t.id,subject:t.subject,label:t.book,min:Math.max(1,t.min-partialMin(d,id))});break}
    case'partial':{const t=tasksOn(d).find(x=>x.id===id);if(t)partialMenu(t,d);break}
    case'freeTimer':form('タイマー勉強',`<label>教科<select name="subject">${subjectOptions()}</select></label><label>目標時間（分）<input type="number" name="min" value="25" min="1" max="600" required></label>`,
      f=>{startTimer({subject:f.get('subject'),label:'自由学習',min:+f.get('min')})});break;
    case'addTodo':todoForm();break;
    case'editTodo':todoForm(S.todos.find(x=>x.id===id));break;
    case'doneTodo':{const t=S.todos.find(x=>x.id===id);if(t){t.done=true;toast('提出物を終わらせた！');save();render()}break}
    case'addExtra':taskForm(null,d);break;
    case'editTask':taskForm(S.plan.find(x=>x.id===id));break;
    case'addExam':examForm();break;
    case'editExam':examForm(S.exams.find(x=>x.id===id));break;
    case'settings':settings();break;
    case'guide':guide();break;
    case'news':window.openNews?.();break;
    case'segExam':examSeg='exam';render();break;
    case'segCard':examSeg='card';render();break;
    case'addDeck':deckForm();break;
    case'openDeck':openDeck=id;render();break;
    case'closeDeck':openDeck=null;render();break;
    case'editDeck':deckForm(S.decks.find(x=>x.id===openDeck));break;
    case'addCard':cardForm();break;
    case'editCard':cardForm(S.decks.find(x=>x.id===openDeck)?.cards.find(c=>c.id===id));break;
    case'studyLeft':study(false);break;
    case'studyAll':study(true);break;
  }
});
/* 途中まで進んだ予定 */
function partialMenu(t,d){
  const got=partialMin(d,t.id);
  dlg.onclick=null;
  dlg.innerHTML=`<h2>${esc(subj(t.subject).name)} ${esc(t.book)}</h2><p class="sub">${hm(got)} / ${hm(t.min)}</p>
  <button class="wide pri" data-m="rest">残りをやる（あと${hm(t.min-got)}）</button><button class="wide" data-m="all">100%にする</button><button class="wide warn" data-m="reset">記録を消す</button><button class="wide ghost" data-m="close">閉じる</button>`;
  dlg.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{const m=b.dataset.m,log=S.log[d];
    if(m==='reset'){if(!confirm('この予定の今日の記録を消しますか？'))return;Object.keys(log).filter(k=>k.startsWith(`p:${t.id}:`)).forEach(k=>delete log[k]);save();render()}
    dlg.close();
    if(m==='rest')startTimer({taskId:t.id,subject:t.subject,label:t.book,min:Math.max(1,t.min-got)});
    if(m==='all'){log[t.id]=Math.max(0,t.min-got);if(dayStat(d).all){confetti();toast('今日の予定を全部達成！')}save();render()}
  });
  dlg.showModal();
}
function todoForm(old){
  const t=old||{title:'',subject:S.subjects[0]?.id,due:addDays(today(),1)};
  form(old?'提出物を編集':'提出物を追加',`<label>内容<input name="title" value="${esc(t.title)}" required maxlength="60" placeholder="例：数学ワーク p.20-35"></label>
  <label>教科<select name="subject">${subjectOptions(t.subject)}</select></label><label>期限<input type="date" name="due" value="${t.due}" required></label>`,
  f=>{const v={title:f.get('title').trim(),subject:f.get('subject'),due:f.get('due')};old?Object.assign(old,v):S.todos.push({id:uid(),done:false,...v})},
  old&&(()=>{S.todos=S.todos.filter(x=>x!==old)}));
}

/* ---- 勉強タイマー（時刻の差で数えるので、閉じても進む） ---- */
const TKEY='stapla-timer';
let T=null;try{T=JSON.parse(localStorage.getItem(TKEY))}catch(e){}
const saveT=()=>{try{T?localStorage.setItem(TKEY,JSON.stringify(T)):localStorage.removeItem(TKEY)}catch(e){}};
const elapsed=()=>Math.floor((T.acc+(T.since?Date.now()-T.since:0))/1000);
function startTimer(o){if(T)return toast('タイマーはすでに動いています');T={...o,date:today(),acc:0,since:Date.now()};saveT();drawTimer();window.onTimer?.()}
function drawTimer(){
  let el=$('#timer');
  if(!T){el?.remove();return}
  if(!el){el=document.createElement('div');el.id='timer';document.body.append(el)}
  const sec=elapsed(),left=T.min*60-sec,a=Math.abs(left),s=subj(T.subject);
  if(left<=0&&!T.rang){T.rang=true;saveT();confetti();navigator.vibrate?.(300)}
  /* ボタンは作り直さない（押している最中に消えるとタップが効かないため） */
  if(!el.firstChild)el.innerHTML=`<div><b>${esc(s.name)}</b> ${esc(T.label)}</div>
   <div class="ring big"><b></b></div><p></p>
   <div class="row"><button data-t="pause"></button><button class="pri" data-t="end">終了して記録</button><button data-t="quit">やめる</button></div>`;
  el.querySelector('.ring').style.setProperty('--p',Math.min(100,sec/(T.min*60)*100));
  el.querySelector('.ring b').textContent=`${left<0?'+':''}${String(Math.floor(a/60)).padStart(2,'0')}:${String(a%60).padStart(2,'0')}`;
  el.querySelector('p').textContent=left<=0?'目標達成！':T.since?'集中してる...':'一時停止中';
  el.querySelector('[data-t=pause]').textContent=T.since?'一時停止':'再開';
}
function endTimer(){
  const m=Math.min(600,Math.floor(elapsed()/60));
  if(m<1)return toast('1分たつと記録できます');
  const log=S.log[T.date]||={},task=T.taskId&&tasksOn(T.date).find(x=>x.id===T.taskId);
  if(task&&!(task.id in log)&&partialMin(T.date,task.id)+m>=task.min)log[task.id]=m;
  else log[`p:${T.taskId||'@'+T.subject}:${uid()}`]=m;
  let msg=`${hm(m)}を記録しました！`;
  if(task){if(task.id in log){msg=`100%達成！ +${hm(m)}`;if(dayStat(T.date).all){confetti();msg='今日の予定を全部達成！'}}
    else msg=`${Math.min(99,Math.round(partialMin(T.date,task.id)/task.min*100))}%まで進みました`}
  T=null;saveT();save();drawTimer();render();window.onTimer?.();toast(msg);
}
document.addEventListener('click',e=>{
  const k=e.target.closest('[data-t]')?.dataset.t;if(!k||!T)return;
  if(k==='pause'){if(T.since){T.acc+=Date.now()-T.since;T.since=null}else T.since=Date.now();saveT();drawTimer();window.onTimer?.()}
  if(k==='end')endTimer();
  if(k==='quit'&&confirm('記録せずにやめますか？')){T=null;saveT();drawTimer();window.onTimer?.()}
});
let shown=-1;setInterval(()=>{if(T&&T.since&&elapsed()!==shown){shown=elapsed();drawTimer()}},250);

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dlg.open&&!$('#msgs'))render()});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data==='open-friend'){tab='chat';render()}if(e.data==='open-today'){tab='today';render()}});

/* ---- アプリを開いている間の開始時刻のお知らせ ---- */
const reminded=new Set();
setInterval(()=>{
  if(document.hidden||S.remind===false)return;
  const d=today(),n=new Date(),now=`${String(n.getHours()).padStart(2,'0')}:${String(n.getMinutes()).padStart(2,'0')}`;
  for(const t of tasksOn(d)){const k=d+t.id;if(t.start!==now||isDone(d,t.id)||reminded.has(k))continue;
    reminded.add(k);toast(`勉強の時間：${subj(t.subject).name} ${t.book}`);navigator.vibrate?.(300)}
},10000);

/* ---- ホーム画面に追加 ---- */
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let installEvent=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e});
function installSteps(){
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  return ios?'<ol><li>Safariの<b>共有ボタン</b>（四角と上向き矢印）を押す</li><li><b>ホーム画面に追加</b>を選ぶ</li><li>右上の<b>追加</b>を押す</li></ol>'
    :'<ol><li>ブラウザの<b>メニュー</b>（︙）を開く</li><li><b>ホーム画面に追加</b>または<b>アプリをインストール</b>を選ぶ</li></ol>';
}
function askInstall(){
  if(standalone()||dlg.open||$('#welcome'))return;
  dlg.innerHTML=`<h2>ホーム画面にアプリを追加しますか？</h2><p class="sub">アイコンから開けるようになり、通知も受け取れます。追加したアプリでは、もう一度ログインしてください。</p>
   <div id="steps"></div><div class="row"><button class="wide" data-i="no">あとで</button><button class="wide pri" data-i="yes">追加する</button></div>`;
  dlg.onclick=async e=>{const a=e.target.closest('[data-i]')?.dataset.i;if(!a)return;
    if(a==='yes'){
      if(installEvent){installEvent.prompt();installEvent=null}
      else{$('#steps').innerHTML=installSteps();e.target.remove();dlg.querySelector('[data-i=no]').textContent='閉じる';return}
    }
    dlg.onclick=null;dlg.close()};
  dlg.showModal();
}

/* ---- 使い方 ---- */
function guide(){
  const sec=[
   ['予定を入れる','「週間」タブの表で空いている所を押すと予定を追加できます。ブロックはドラッグで曜日や時間を移動、押すと編集・複製・削除。一度入れると毎週自動で出ます。左端の「毎日」の列に置くと、全部の曜日の予定になります。今日だけの予定は「今日」タブから。'],
   ['勉強する・記録する','「今日」タブで、終わった予定は丸いチェックを押します。三角ボタンでタイマーが始まり、時間が記録されます。途中で記録すると%が表示され、「残りをやる」で続きができます。'],
   ['テスト・暗記カード','「テスト」タブで定期試験・小テスト・模試の日を登録します。終わったら押して点数を入力。「暗記カード」で問題と答えを作って覚えられます。'],
   ['記録を見る','「記録」タブで達成度、教科のバランス、成績の推移、バッジを確認できます。'],
   ['マイページ','「マイページ」タブでログインし、「LINEで招待する」か招待コードで友達を追加します。名前とアイコンもここで変えられます。'],
   ['チャットとグループ','「チャット」タブで友達とやり取りします。「グループを作る」で複数人のチャットも。自分のメッセージを押すと送信を取り消せます。相手が読むと「既読」が付きます。グループを作った人は、メンバーを退会させることもできます。'],
   ['通知','ホーム画面に追加したアプリで、歯車（設定）から通知をオンにします。予定の開始時刻とメッセージが届きます。通知にはログインが必要です。'],
   ['ホーム画面に追加',installSteps()]];
  dlg.onclick=null;
  dlg.innerHTML=`<h2>使い方</h2>${sec.map(([t,b])=>`<details><summary>${t}</summary><div>${b}</div></details>`).join('')}<button class="wide" id="gclose">閉じる</button>`;
  dlg.querySelector('#gclose').onclick=()=>dlg.close();
  dlg.open||dlg.showModal();
}

render();drawTimer();
/* LINEの中で開いたときは、ホーム画面に追加できる外のブラウザに切り替える */
if(/ Line\//.test(navigator.userAgent)&&!location.search.includes('openExternalBrowser')){
  const u=new URL(location.href);u.searchParams.set('openExternalBrowser','1');location.replace(u);
}else if(!standalone()&&!location.hash.includes('access_token'))setTimeout(askInstall,800);
