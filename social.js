'use strict';
/* LINEログイン・友達ランキング・メッセージ（config.js を設定すると有効になる） */
(()=>{
const C=window.CONFIG||{};
let db=null,me=null,chatWith=null,timer=null,pushTimer=null,ready=false;
/* ログインから戻ったときのエラーは、URLから消される前に読んでおく */
const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));
let authError=q.get('error_description')||h.get('error_description')||q.get('error')||h.get('error')||'';
const back=h.has('access_token')?'token':q.has('code')?'code':authError?'error':'なし';
if(back!=='なし'||q.get('open')==='friend')tab=back!=='なし'?'friend':'chat';

/* ---- 招待リンク: ログインの行き来をはさんでも残るように保存しておく ---- */
const IKEY='stapla-invite';
const invite=()=>{try{return localStorage.getItem(IKEY)||''}catch(e){return ''}};
const code0=(q.get('invite')||'').toUpperCase();
if(/^[0-9A-F]{8}$/.test(code0)){try{localStorage.setItem(IKEY,code0)}catch(e){}tab='friend';history.replaceState(null,'',location.pathname+location.hash)}
async function useInvite(){
  const code=invite();if(!code)return;
  if(code!==check(await db.rpc('my_invite_code'))&&confirm('招待リンクの相手を友達に追加しますか？')){
    const ok=check(await db.rpc('add_friend',{code}));toast(ok?'友達になりました！':'招待コードが見つかりません');tab='friend';
  }
  try{localStorage.removeItem(IKEY)}catch(e){}
}

/* ---- 通知 ---- */
let vapid=null;
const canPush=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const urlKey=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function setupPush(){
  const box=$('#push');if(!box)return;
  if(!canPush()){box.innerHTML='<p class="sub">通知を受けるには、ホーム画面に追加したアプリから開いてください（iPhone・iPadはiOS 16.4以上）。</p>';return}
  const reg=await navigator.serviceWorker.ready, cur=await reg.pushManager.getSubscription();
  if(cur&&Notification.permission==='granted'){check(await db.rpc('save_push',{s:cur.toJSON()}));box.innerHTML=`<p class="sub">${ic('bell')}メッセージの通知はオンです</p>`;return}
  const r=await db.functions.invoke('notify',{body:{}});
  if(r.error||!r.data?.publicKey){box.innerHTML='<p class="sub">通知はまだ準備中です。</p>';return}
  vapid=r.data.publicKey;
  box.innerHTML=`<button class="wide pri" id="pushOn">${ic('bell')}通知をオンにする</button>`;
  $('#pushOn').onclick=async()=>{try{
    if(await Notification.requestPermission()!=='granted')return toast('通知が許可されませんでした');
    const s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlKey(vapid)});
    check(await db.rpc('save_push',{s:s.toJSON()}));box.innerHTML=`<p class="sub">${ic('bell')}メッセージの通知はオンです</p>`;
  }catch(e){fail(e)}};
}
async function stopPush(){
  if(!canPush())return;
  const s=await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if(s){await db.from('push_subs').delete().eq('endpoint',s.endpoint);await s.unsubscribe()}
}

/* ---- 未読（アプリを開いている間のお知らせ） ---- */
const seenKey=()=>'stapla-seen-'+me.id;
const seen=()=>{try{return JSON.parse(localStorage.getItem(seenKey()))||{}}catch(e){return {}}};
let unreadBy={};
function setUnread(by){
  unreadBy=by;const n=Object.values(by).reduce((a,b)=>a+b,0),up=n>(window.unreadCount||0);
  window.unreadCount=n;
  const span=$('[data-tab=chat] span');
  if(span){span.querySelector('.dot')?.remove();if(n)span.insertAdjacentHTML('beforeend',`<em class="dot">${n}</em>`)}
  (n?navigator.setAppBadge?.(n):navigator.clearAppBadge?.())?.catch(()=>{});
  if(up&&!$('#msgs'))toast('新しいメッセージがあります');
}
async function checkUnread(){
  if(!me||document.hidden)return;
  const list=check(await db.from('messages').select('sender,created_at').eq('receiver',me.id).order('created_at',{ascending:false}).limit(50));
  const s=seen(),by={};
  list.forEach(x=>{if(!s[x.sender]||Date.parse(x.created_at)>Date.parse(s[x.sender]))by[x.sender]=(by[x.sender]||0)+1});
  setUnread(by);
}
function markSeen(id,list){
  const last=list.filter(x=>x.sender===id).at(-1);if(!last)return;
  const s=seen();s[id]=last.created_at;try{localStorage.setItem(seenKey(),JSON.stringify(s))}catch(e){}
  delete unreadBy[id];setUnread(unreadBy);
}

/* ---- 写真（小さくしてから送る） ---- */
const urls={};
function shrink(file){
  return new Promise((ok,ng)=>{const img=new Image(),src=URL.createObjectURL(file);
    img.onload=()=>{const k=Math.min(1,1280/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
      const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(src);c.toBlob(b=>b?ok(b):ng(new Error('変換に失敗')),'image/jpeg',0.8)};
    img.onerror=()=>ng(new Error('画像を読み込めません'));img.src=src});
}
const errBox=()=>authError?`<div class="card" style="border:2px solid #ef4444"><b>ログインエラー</b><p class="sub" style="word-break:break-all">${esc(authError)}</p></div>`:'';

window.friendView=()=>{
  if(!C.SUPABASE_URL)return '<div class="card"><b>友達機能は準備中です</b><p class="sub">LINEログインを使うには、README の手順で設定してください。予定や成績の機能は今のまま使えます。</p></div>';
  if(!db)return errBox()+'<div class="card sub">読み込み中…（オフラインでは使えません）</div>';
  if(!me)return errBox()+(invite()?'<div class="card"><b>友達から招待が届いています</b><p class="sub">LINEでログインすると友達になれます。</p></div>':'')+'<div class="card"><p>LINEでログインすると、友達と今週の達成度を競ったり、勉強の質問を送り合えます。</p><button class="line wide" id="login">LINEでログイン</button><p class="sub">友達に見えるのは、名前・アイコン・今週の勉強時間と達成度だけです。テストの点数は見えません。</p></div>';
  return '<div id="social" class="card sub">読み込み中…</div>';
};

const check=r=>{if(r.error)throw r.error;return r.data};
const fail=e=>{console.error(e);toast('通信に失敗しました')};

async function pushStats(){
  if(!me||!ready)return;
  const w=weekStat();
  check(await db.from('weekly_stats').upsert({user_id:me.id,week_start:weekStart(),done_min:w.done,rate:w.rate}));
  check(await db.from('user_data').upsert({user_id:me.id,data:S,updated_at:new Date(S.updatedAt||0).toISOString()}));
}
window.onSaved=()=>{clearTimeout(pushTimer);pushTimer=setTimeout(()=>pushStats().catch(fail),1500)};

/* ---- 勉強中の表示（タイマーが動いている間だけ） ---- */
window.onTimer=async()=>{
  if(!me)return;
  try{
    if(T&&T.since&&S.shareStudy!==false){
      const left=Math.max(0,T.min*60-elapsed());
      check(await db.from('study_status').upsert({user_id:me.id,subject:subj(T.subject).name,until:new Date(Date.now()+(left+300)*1000).toISOString()}));
    }else check(await db.from('study_status').delete().eq('user_id',me.id));
  }catch(e){console.error(e)}
};
setInterval(()=>{if(T&&T.since)window.onTimer()},60000);

async function friendList(){
  const links=check(await db.from('friendships').select('friend_id').eq('user_id',me.id));
  const ids=[me.id,...links.map(x=>x.friend_id)];
  const people=check(await db.from('profiles').select('*').in('id',ids));
  return {ids,people};
}

window.loadFriends=async()=>{
  clearInterval(timer);
  if(!db)return;
  const login=$('#login');
  if(login){login.onclick=async()=>{const{error}=await db.auth.signInWithOAuth({provider:'custom:line',options:{redirectTo:location.origin+location.pathname,scopes:'openid profile'}});if(error){authError=error.message;render()}};return}
  if(!me||!ready)return;
  try{
    if(tab==='chat')return await(chatWith?openChat(chatWith):loadChats());
    await pushStats();
    const code=check(await db.rpc('my_invite_code'));
    const{ids,people}=await friendList();
    const stats=check(await db.from('weekly_stats').select('*').in('user_id',ids).eq('week_start',weekStart()));
    /* update2.sql を実行する前はこの表がないので、空として扱う */
    const now=(await db.from('study_status').select('*').in('user_id',ids).gt('until',new Date().toISOString())).data||[];
    const rows=people.map(p=>({...p,s:stats.find(s=>s.user_id===p.id)||{done_min:0,rate:0},now:now.find(n=>n.user_id===p.id)})).sort((a,b)=>b.s.done_min-a.s.done_min);
    const box=$('#social');if(!box||tab!=='friend')return;
    box.className='';
    const studying=rows.filter(p=>p.now&&p.id!==me.id).length;
    box.innerHTML=`<div class="card">${studying?`<b class="live">いま${studying}人が勉強中</b>`:'<span class="sub">いま勉強中の友達はいません</span>'}</div>
      <h2>今週のランキング</h2>${rows.map((p,i)=>`<div class="card row"><b class="rank r${i+1}">${i+1}</b>
      <div class="grow"><b>${esc(p.name)}</b>${p.id===me.id?'（自分）':''}<div class="sub">${hm(p.s.done_min)}・達成度 ${p.s.rate}%</div>${p.now?`<span class="live">勉強中・${esc(p.now.subject)}</span>`:''}</div>
      ${p.id===me.id?'':`<button data-chat="${p.id}" aria-label="メッセージ">${ICON.chat}</button>`}</div>`).join('')}
      <div class="card"><div class="sub">あなたの招待コード（友達にだけ教えてね）</div><b style="font-size:22px">${esc(code)}</b>
      <button class="wide line" id="share">LINEで招待する</button><label>友達の招待コード<input id="code" maxlength="8"></label><button class="wide pri" id="add">友達を追加</button></div>
      <button class="wide" id="logout">ログアウト</button>`;
    box.querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>{chatWith=rows.find(p=>p.id===b.dataset.chat);tab='chat';render()});
    $('#share').onclick=()=>{const link=location.origin+location.pathname+'?invite='+code+'&openExternalBrowser=1';
      location.href='https://line.me/R/share?text='+encodeURIComponent('Study yoooo! で一緒に勉強しよう！このリンクからLINEでログインすると友達になれるよ\n'+link)};
    $('#add').onclick=async()=>{const{data,error}=await db.rpc('add_friend',{code:$('#code').value.trim().toUpperCase()});
      if(error)return fail(error);toast(data?'友達を追加しました':'コードが見つかりません');if(data)loadFriends()};
    $('#logout').onclick=async()=>{await db.from('study_status').delete().eq('user_id',me.id);await stopPush().catch(console.error);await db.auth.signOut();location.reload()};
    timer=setInterval(()=>{if(tab==='friend'&&!document.hidden&&!$('#code')?.value&&document.activeElement?.id!=='code')loadFriends()},30000);
  }catch(e){fail(e)}
};

async function loadChats(){
  const{people}=await friendList();
  const msgs=check(await db.from('messages').select('*').or(`sender.eq.${me.id},receiver.eq.${me.id}`).order('created_at',{ascending:false}).limit(200));
  const rows=people.filter(p=>p.id!==me.id).map(p=>({...p,last:msgs.find(m=>m.sender===p.id||m.receiver===p.id)}))
    .sort((a,b)=>Date.parse(b.last?.created_at||0)-Date.parse(a.last?.created_at||0));
  const box=$('#social');if(!box||tab!=='chat'||chatWith)return;
  box.className='';
  box.innerHTML=(rows.map(p=>`<div class="card row" data-open="${p.id}"><div class="avatar">${esc([...p.name][0]||'?')}</div><div class="grow"><b>${esc(p.name)}</b><div class="sub clip">${p.last?esc(p.last.body):'わからない問題を聞いてみよう'}</div></div>${unreadBy[p.id]?`<em class="dot in">${unreadBy[p.id]}</em>`:''}</div>`).join('')
    ||'<div class="card sub">「友達」タブで招待コードを使って友達を追加すると、ここでチャットできます。</div>')+'<div class="card" id="push"><p class="sub">通知を確認中…</p></div>';
  box.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openChat(rows.find(p=>p.id===el.dataset.open)));
  setupPush().catch(e=>{console.error(e);const p=$('#push');if(p)p.innerHTML='<p class="sub">通知はまだ準備中です。</p>'});
  timer=setInterval(()=>{if(tab==='chat'&&!chatWith&&!document.hidden)loadChats().catch(console.error)},15000);
}

/* キーボードが出ても入力欄が隠れないように、見えている高さに合わせる */
function fitTalk(){
  const el=document.querySelector('.talk'),v=window.visualViewport;if(!el||!v)return;
  el.style.height=v.height+'px';el.style.top=v.offsetTop+'px';
  const m=$('#msgs');if(m)m.scrollTop=m.scrollHeight;
}
window.visualViewport?.addEventListener('resize',fitTalk);
window.visualViewport?.addEventListener('scroll',fitTalk);

async function openChat(friend){
  clearInterval(timer);chatWith=friend;
  const box=$('#social');if(!box)return;
  box.className='';
  box.innerHTML=`<div class="talk"><div class="talkhead"><button id="back" class="iconbtn" aria-label="戻る">‹</button><div class="avatar">${esc([...friend.name][0]||'?')}</div><b class="grow clip">${esc(friend.name)}</b><button class="ghost" id="remove">友達を解除</button></div>
   <div id="msgs"></div><form id="send"><label id="pick" class="iconbtn" aria-label="写真を送る">${ICON.camera}<input type="file" id="photo" accept="image/*" hidden></label><input id="body" maxlength="500" placeholder="メッセージを入力" autocomplete="off" required><button class="pri sendbtn" aria-label="送信">${ICON.send}</button></form></div>`;
  fitTalk();
  let last='';
  const load=async()=>{
    if(tab!=='chat'||!$('#msgs'))return clearInterval(timer);
    try{
      const list=check(await db.from('messages').select('*')
        .or(`and(sender.eq.${me.id},receiver.eq.${friend.id}),and(sender.eq.${friend.id},receiver.eq.${me.id})`)
        .order('created_at',{ascending:false}).limit(100)).reverse();
      const key=list.at(-1)?.id+':'+list.length,m=$('#msgs');
      if(!m)return;if(!document.hidden)markSeen(friend.id,list);
      if(key===last)return;last=key;
      const need=list.filter(x=>x.image&&!urls[x.image]).map(x=>x.image);
      if(need.length){const r=check(await db.storage.from('chat').createSignedUrls(need,86400));r.forEach(u=>{if(u.signedUrl)urls[u.path]=u.signedUrl})}
      let day='';
      m.innerHTML=list.map(x=>{
        const t=new Date(x.created_at),d=ymd(t),mine=x.sender===me.id;
        const sep=d===day?'':`<div class="daysep"><span>${d===today()?'今日':d===addDays(today(),-1)?'昨日':`${t.getMonth()+1}月${t.getDate()}日（${DAYS[t.getDay()]}）`}</span></div>`;day=d;
        const photo=x.image?`<img src="${esc(urls[x.image]||'')}" alt="写真">`:'';
        const text=x.image&&/^(📷 )?写真$/.test(x.body)?'':esc(x.body);
        return `${sep}<div class="line-row ${mine?'me':''}"><div class="msg ${mine?'me':''} ${photo&&!text?'photo':''}">${photo}${text}</div><time>${t.getHours()}:${String(t.getMinutes()).padStart(2,'0')}</time></div>`;
      }).join('')||'<p class="sub" style="text-align:center;margin-top:40px">わからない問題を聞いてみよう</p>';
      const bottom=()=>m.scrollTop=m.scrollHeight;bottom();
      m.querySelectorAll('img').forEach(i=>{i.onload=bottom;i.onclick=()=>{dlg.innerHTML=`<img src="${esc(i.src)}" style="width:100%"><button class="wide">閉じる</button>`;dlg.querySelector('button').onclick=()=>dlg.close();dlg.showModal()}});
    }catch(e){fail(e)}
  };
  $('#back').onclick=()=>{chatWith=null;render()};
  $('#remove').onclick=async()=>{if(!confirm('友達を解除しますか？'))return;const{error}=await db.rpc('remove_friend',{other:friend.id});if(error)return fail(error);chatWith=null;render()};
  $('#send').onsubmit=async e=>{e.preventDefault();const body=$('#body').value.trim();if(!body)return;
    const{error}=await db.from('messages').insert({sender:me.id,receiver:friend.id,body});if(error)return fail(error);$('#body').value='';notify();load()};
  const notify=()=>db.functions.invoke('notify',{body:{receiver:friend.id}}).catch(console.error);
  $('#photo').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||!confirm('この写真を送りますか？'))return;
    try{
      toast('送信中…');
      const path=`${me.id}/${friend.id}/${uid()}.jpg`;
      check(await db.storage.from('chat').upload(path,await shrink(file),{contentType:'image/jpeg'}));
      check(await db.from('messages').insert({sender:me.id,receiver:friend.id,body:'写真',image:path}));
      toast('写真を送りました');notify();load();
    }catch(err){fail(err)}
  };
  await load();timer=setInterval(load,5000);
}

/* ログイン直後：端末とクラウドの新しい方を使う */
async function onLogin(user){
  me=user;
  const m=user.user_metadata||{};
  check(await db.from('profiles').upsert({id:me.id,name:(m.name||m.full_name||'ななし').slice(0,30)}));
  const row=check(await db.from('user_data').select('*').eq('user_id',me.id).maybeSingle());
  const other=S.owner&&S.owner!==me.id;
  if(row&&(other||Date.parse(row.updated_at)>S.updatedAt))S={...initial(),...row.data};
  else if(other)S=initial();
  S.owner=me.id;ready=true;
  localStorage.setItem(KEY,JSON.stringify(S));
  await useInvite().catch(fail);
  await pushStats();render();window.onTimer();
  checkUnread().catch(console.error);setInterval(()=>checkUnread().catch(console.error),20000);
}

if(C.SUPABASE_URL){
  const s=document.createElement('script');
  s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  s.onload=async()=>{
    db=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
    const init=await db.auth.initialize();
    const{data,error}=await db.auth.getSession();
    if(init.error||error)authError=(init.error||error).message;
    if(data.session){authError='';await onLogin(data.session.user).catch(e=>{me=null;authError='データの読み込みに失敗: '+e.message})}
    else if(!authError&&q.get('code'))authError='ログインを完了できませんでした。同じブラウザ（またはアプリ）で、もう一度押してください。';
    render();
  };
  s.onerror=()=>{authError='ログイン用の部品を読み込めませんでした。通信を確認して再読み込みしてください。';render()};
  document.head.append(s);
  if(authError)render();
}
})();
