'use strict';
/* LINEログイン・友達ランキング・メッセージ（config.js を設定すると有効になる） */
(()=>{
const C=window.CONFIG||{};
let db=null,me=null,chatWith=null,timer=null,pushTimer=null,ready=false;
/* ログインから戻ったときのエラーは、URLから消される前に読んでおく */
const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));
let authError=q.get('error_description')||h.get('error_description')||q.get('error')||h.get('error')||'';
const back=h.has('access_token')?'token':q.has('code')?'code':authError?'error':'なし';
if(back!=='なし')tab='friend';else if(q.get('open')==='friend')tab='chat';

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

/* ---- ログイン（LINE / Google） ---- */
let googleOn=false;
const loginButtons=()=>`<button class="line wide" data-login="custom:line">LINEでログイン</button>
  ${googleOn?'<button class="wide google" data-login="google">Googleでログイン</button>':''}
  ${standalone()?'<p class="sub">LINEの次の画面では、LINEに登録したメールアドレスとパスワード、またはQRコードでログインしてください。</p>':''}`;
async function signIn(provider){
  if(!db)return toast('読み込み中です。少し待ってもう一度押してください');
  const options={redirectTo:location.origin+location.pathname};
  if(provider==='google')options.queryParams={prompt:'select_account'};
  else{options.scopes='openid profile';
    /* ホーム画面のアプリでは、LINEアプリに切り替わるとSafariに戻ってログインできないので、自動ログインを切る */
    options.queryParams=standalone()?{disable_auto_login:'true'}:{}}
  welcomed();
  const{error}=await db.auth.signInWithOAuth({provider,options});
  if(error){authError=error.message;closeWelcome();render()}
}
document.addEventListener('click',e=>{const p=e.target.closest('[data-login]')?.dataset.login;if(p)signIn(p)});

/* ---- はじめて開いた人のログイン画面 ---- */
const WKEY='stapla-welcomed';
const welcomed=()=>{try{localStorage.setItem(WKEY,'1')}catch(e){}};
const closeWelcome=()=>$('#welcome')?.remove();
function drawWelcome(){
  const el=$('#welcome');if(!el)return;
  el.innerHTML=`<div class="inner"><img src="icon-192.png" alt=""><h1>Study yoooo!</h1><p>勉強の予定と記録を、友達と一緒に。</p>
    ${invite()?'<div class="card"><b>友達から招待が届いています</b><p class="sub">ログインすると友達になれます。</p></div>':''}
    ${loginButtons()}<p class="sub">友達に見えるのは、名前・アイコン・今週の勉強時間と達成度だけです。名前はあとで変えられます。</p>
    ${standalone()?'':`<details><summary>ホーム画面に追加して使う方法</summary>${installSteps()}<p class="sub">追加したアプリでログインしてください。</p></details>`}
    <button class="wide ghost" id="skip">ログインせずに使う</button></div>`;
  $('#skip').onclick=()=>{welcomed();closeWelcome();askInstall()};
}
function showWelcome(){
  let seenIt=true;
  try{seenIt=!!localStorage.getItem(WKEY)||Object.keys(localStorage).some(k=>/^sb-.*-auth-token/.test(k))}catch(e){}
  if(seenIt||back!=='なし'||!C.SUPABASE_URL)return;
  const el=document.createElement('div');el.id='welcome';document.body.append(el);drawWelcome();
}
/* Googleログインは、Supabaseで有効にされているときだけボタンを出す */
function checkGoogle(){
  fetch(`${C.SUPABASE_URL}/auth/v1/settings`,{headers:{apikey:C.SUPABASE_ANON_KEY}}).then(r=>r.json()).then(s=>{
    if(!s.external?.google)return;googleOn=true;drawWelcome();if(!me&&(tab==='friend'||tab==='chat'))render();
  }).catch(()=>{});
}

/* ---- お知らせ（アプリを作った人だけが書ける） ---- */
const NKEY='stapla-news-seen';
let news=[],isAdmin=false;
const newsSeen=()=>{try{return +localStorage.getItem(NKEY)||0}catch(e){return 0}};
const fmt=t=>{const d=new Date(t);return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`};
async function loadNews(){
  const r=await db.from('announcements').select('*').order('id',{ascending:false}).limit(30);
  if(r.error)return false; /* update4.sql を実行する前 */
  news=r.data||[];
  const unread=!!news.length&&news[0].id>newsSeen();
  if(unread!==!!window.newsUnread){window.newsUnread=unread;$('[data-act=news]')?.classList.toggle('new',unread)}
  return true;
}
function newsSheet(){
  sheet(`<h2>お知らせ</h2>${isAdmin?`<details class="card"><summary>お知らせを書く</summary><label>タイトル<input id="ntitle" maxlength="60" placeholder="例：アップデートしました"></label><label>内容<textarea id="nbody" rows="5" maxlength="1000"></textarea></label><button class="wide pri" id="npost">全員に公開する</button></details>`:''}
  ${news.map(n=>`<div class="card"><b>${esc(n.title)}</b><div class="sub">${fmt(n.created_at)}</div><p class="pre">${esc(n.body)}</p>${isAdmin?`<button class="ghost warn" data-ndel="${n.id}">削除</button>`:''}</div>`).join('')||'<div class="card sub">お知らせはまだありません</div>'}`);
  if(news.length){try{localStorage.setItem(NKEY,news[0].id)}catch(e){}}
  window.newsUnread=false;$('[data-act=news]')?.classList.remove('new');
  $('#npost')?.addEventListener('click',async()=>{
    const title=$('#ntitle').value.trim(),body=$('#nbody').value.trim();
    if(!title||!body)return toast('タイトルと内容を入力してください');
    if(!confirm('全員に公開しますか？'))return;
    const{error}=await db.from('announcements').insert({title,body});if(error)return fail(error);
    toast('公開しました');await loadNews();newsSheet();
  });
  dlg.querySelectorAll('[data-ndel]').forEach(b=>b.onclick=async()=>{if(!confirm('このお知らせを削除しますか？'))return;
    const{error}=await db.from('announcements').delete().eq('id',+b.dataset.ndel);if(error)return fail(error);await loadNews();newsSheet()});
}
window.openNews=async()=>{
  if(!db)return toast('読み込み中です');
  if(!await loadNews().catch(()=>false))return toast('お知らせはまだ準備中です');
  newsSheet();
};

/* ---- 名前の変更 ---- */
function nameForm(current){
  sheet(`<h2>名前を変える</h2><label>名前（30文字まで）<input id="newname" maxlength="30" value="${esc(current)}"></label><button class="wide pri" id="namesave">保存</button>`);
  $('#namesave').onclick=async()=>{const name=$('#newname').value.trim();if(!name)return toast('名前を入力してください');
    const{error}=await db.from('profiles').update({name}).eq('id',me.id);if(error)return fail(error);dlg.close();toast('名前を変えました');loadFriends()};
}

/* ---- 通知 ---- */
let vapid=null;
const canPush=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const urlKey=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function setupPush(box){
  if(!box)return;
  if(!canPush()){box.innerHTML='<p class="sub">通知を受けるには、ホーム画面に追加したアプリから開いてください（iPhone・iPadはiOS 16.4以上）。</p>';return}
  const on=()=>box.innerHTML=`<p class="sub">${ic('bell')}この端末の通知はオンです</p>`;
  const reg=await navigator.serviceWorker.ready, cur=await reg.pushManager.getSubscription();
  if(cur&&Notification.permission==='granted'){check(await db.rpc('save_push',{s:cur.toJSON()}));return on()}
  const r=await db.functions.invoke('notify',{body:{}});
  if(r.error||!r.data?.publicKey){box.innerHTML='<p class="sub">通知はまだ準備中です。</p>';return}
  vapid=r.data.publicKey;
  box.innerHTML=`<button type="button" class="wide pri">${ic('bell')}通知をオンにする</button>`;
  box.querySelector('button').onclick=async()=>{try{
    if(await Notification.requestPermission()!=='granted')return toast('通知が許可されませんでした');
    const s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlKey(vapid)});
    check(await db.rpc('save_push',{s:s.toJSON()}));on();
  }catch(e){fail(e)}};
}
const pushFail=box=>e=>{console.error(e);if(box)box.innerHTML='<p class="sub">通知はまだ準備中です。</p>'};
window.pushSetting=box=>{
  if(!box)return;
  if(!me){box.innerHTML='<p class="sub">アプリを閉じていても通知を受け取るには、「マイページ」タブでログインしてください。</p>';return}
  setupPush(box).catch(pushFail(box));
};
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
  /* update3.sql を実行する前は group_id がないので、空として扱う */
  const g=(await db.from('messages').select('sender,group_id,created_at').not('group_id','is',null).neq('sender',me.id).order('created_at',{ascending:false}).limit(50)).data||[];
  const s=seen(),by={};
  [...list,...g].forEach(x=>{const k=x.group_id||x.sender;if(!s[k]||Date.parse(x.created_at)>Date.parse(s[k]))by[k]=(by[k]||0)+1});
  setUnread(by);
}
function markSeen(id,list){
  const last=list.filter(x=>x.sender!==me.id).at(-1);if(!last)return;
  const s=seen();s[id]=last.created_at;try{localStorage.setItem(seenKey(),JSON.stringify(s))}catch(e){}
  delete unreadBy[id];setUnread(unreadBy);
}

/* ---- アイコン ---- */
const av=p=>p?.avatar&&p.avatar.startsWith('data:image/jpeg;base64,')?`<img class="avatar" src="${esc(p.avatar)}" alt="">`:`<div class="avatar">${esc([...(p?.name||'?')][0])}</div>`;
const square=file=>new Promise((ok,ng)=>{const img=new Image(),src=URL.createObjectURL(file);
  img.onload=()=>{const c=document.createElement('canvas'),n=Math.min(img.width,img.height);c.width=c.height=160;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,160,160);g.drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,160,160);
    URL.revokeObjectURL(src);ok(c.toDataURL('image/jpeg',0.8))};
  img.onerror=()=>ng(new Error('画像を読み込めません'));img.src=src});
async function setAvatar(avatar){
  const{error}=await db.from('profiles').update({avatar}).eq('id',me.id);
  if(error)return fail(error);toast('アイコンを変更しました');loadFriends();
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
  if(!me)return errBox()+(invite()?'<div class="card"><b>友達から招待が届いています</b><p class="sub">ログインすると友達になれます。</p></div>':'')+'<div class="card"><p>ログインすると、友達と今週の達成度を競ったり、勉強の質問を送り合えます。</p>'+loginButtons()+'<p class="sub">友達に見えるのは、名前・アイコン・今週の勉強時間と達成度だけです。テストの点数は見えません。</p></div>';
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
    const admin=isAdmin?await db.rpc('admin_stats'):null;
    const box=$('#social');if(!box||tab!=='friend')return;
    box.className='';
    const studying=rows.filter(p=>p.now&&p.id!==me.id).length;
    const mine=rows.find(p=>p.id===me.id),friends=rows.filter(p=>p.id!==me.id);
    box.innerHTML=`<div class="card profile">
      <label class="face" aria-label="アイコンを変更">${av(mine)}<i>${ICON.camera}</i><input type="file" id="avatar" accept="image/*" hidden></label>
      <b class="pname">${esc(mine.name)}</b><button class="ghost sub" id="rename">名前を変える</button>${mine.avatar?'<button class="ghost sub" id="noavatar">アイコンを戻す</button>':''}
      <div class="stats"><div><b>${hm(mine.s.done_min)}</b><span>今週の勉強</span></div><div><b>${mine.s.rate}%</b><span>達成度</span></div><div><b>${streak()}日</b><span>連続</span></div></div></div>
      <h2>友達 ${friends.length}人${studying?`　<span class="live">${studying}人が勉強中</span>`:''}</h2>
      ${friends.length?rows.map((p,i)=>`<div class="card person ${p.id===me.id?'mine':''}" ${p.id===me.id?'':`data-friend="${p.id}"`}>
        <div class="face">${av(p)}<b class="rank r${i+1}">${i+1}</b></div>
        <div class="grow"><div class="row"><b class="grow clip">${esc(p.name)}${p.id===me.id?'（自分）':''}</b><span class="sub">${hm(p.s.done_min)}</span></div>
        <div class="row"><div class="bar grow"><i style="width:${Math.min(100,p.s.rate)}%"></i></div><span class="sub">${p.s.rate}%</span></div>
        ${p.now?`<span class="live">勉強中・${esc(p.now.subject)}</span>`:''}</div></div>`).join(''):'<div class="card sub">まだ友達がいません。下から招待してみよう。</div>'}
      <h2>友達を追加</h2><div class="card"><button class="wide line" id="share">LINEで招待する</button>
      <div class="row"><div class="grow"><div class="sub">あなたの招待コード</div><b class="pcode">${esc(code)}</b></div><button id="copy">コピー</button></div>
      <div class="row" style="margin-top:12px"><input id="code" class="grow" maxlength="8" placeholder="友達のコードを入力"><button class="pri" id="add">追加</button></div></div>
      ${admin?`<h2>利用者（管理者だけに表示）</h2><div class="card">${admin.data?`<div class="stats"><div><b>${admin.data.total}人</b><span>登録者</span></div><div><b>${admin.data.today}人</b><span>今日使った</span></div><div><b>${admin.data.week}人</b><span>7日以内</span></div></div>
      <p class="sub">30日以内に使った人：${admin.data.month}人　／　この7日の新規：${admin.data.new7}人<br>ログインした人だけを数えています。</p>`:'<p class="sub">update5.sql を実行すると表示されます。</p>'}</div>`:''}
      <button class="wide ghost" id="logout">ログアウト</button>`;
    box.querySelectorAll('[data-friend]').forEach(el=>el.onclick=()=>profile(rows.find(p=>p.id===el.dataset.friend)));
    $('#rename').onclick=()=>nameForm(mine.name);
    $('#copy').onclick=()=>navigator.clipboard.writeText(code).then(()=>toast('コピーしました'),()=>toast('コピーできませんでした'));
    $('#avatar').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(f)await setAvatar(await square(f)).catch(fail)};
    if($('#noavatar'))$('#noavatar').onclick=()=>setAvatar(null);
    $('#share').onclick=()=>{const link=location.origin+location.pathname+'?invite='+code+'&openExternalBrowser=1';
      location.href='https://line.me/R/share?text='+encodeURIComponent('Study yoooo! で一緒に勉強しよう！このリンクからログインすると友達になれるよ\n'+link)};
    $('#add').onclick=async()=>{const{data,error}=await db.rpc('add_friend',{code:$('#code').value.trim().toUpperCase()});
      if(error)return fail(error);toast(data?'友達を追加しました':'コードが見つかりません');if(data)loadFriends()};
    $('#logout').onclick=async()=>{await db.from('study_status').delete().eq('user_id',me.id);await stopPush().catch(console.error);await db.auth.signOut();location.reload()};
    timer=setInterval(()=>{if(tab==='friend'&&!document.hidden&&!dlg.open&&!$('#code')?.value&&document.activeElement?.id!=='code')loadFriends()},30000);
  }catch(e){fail(e)}
};

/* 友達のプロフィール */
function profile(p){
  sheet(`<div class="profile">${av(p)}<b class="pname">${esc(p.name)}</b>${p.now?`<span class="live">勉強中・${esc(p.now.subject)}</span>`:''}
    <div class="stats"><div><b>${hm(p.s.done_min)}</b><span>今週の勉強</span></div><div><b>${p.s.rate}%</b><span>達成度</span></div></div></div>
    <button class="wide pri" id="pchat">${ic('chat')}メッセージを送る</button><button class="wide warn" id="pdel">友達を解除</button>`);
  $('#pchat').onclick=()=>{dlg.close();chatWith=p;tab='chat';render()};
  $('#pdel').onclick=async()=>{if(!confirm('友達を解除しますか？'))return;const{error}=await db.rpc('remove_friend',{other:p.id});if(error)return fail(error);dlg.close();loadFriends()};
}

/* update3.sql を実行する前はグループの表がないので null を返す */
async function myGroups(){
  const g=await db.from('groups').select('id,name');if(g.error)return null;
  return g.data||[];
}
async function loadChats(){
  const{people}=await friendList();
  const friends=people.filter(p=>p.id!==me.id);
  const groups=await myGroups();
  const msgs=check(await db.from('messages').select('*').or(`sender.eq.${me.id},receiver.eq.${me.id}`).order('created_at',{ascending:false}).limit(200));
  const gm=groups?.length?check(await db.from('messages').select('*').in('group_id',groups.map(g=>g.id)).order('created_at',{ascending:false}).limit(200)):[];
  const rows=[...friends.map(p=>({...p,last:msgs.find(m=>!m.group_id&&(m.sender===p.id||m.receiver===p.id))})),
    ...(groups||[]).map(g=>({...g,group:true,last:gm.find(m=>m.group_id===g.id)}))]
    .sort((a,b)=>Date.parse(b.last?.created_at||0)-Date.parse(a.last?.created_at||0));
  const box=$('#social');if(!box||tab!=='chat'||chatWith)return;
  box.className='';
  box.innerHTML=(groups?`<button class="wide pri" id="newgroup">${ic('group')}グループを作る</button>`:'')
    +(rows.map(p=>`<div class="card row" data-open="${p.id}">${p.group?`<div class="avatar">${ICON.group}</div>`:av(p)}<div class="grow"><b>${esc(p.name)}</b><div class="sub clip">${p.last?esc(p.last.body):p.group?'最初のメッセージを送ろう':'わからない問題を聞いてみよう'}</div></div>${unreadBy[p.id]?`<em class="dot in">${unreadBy[p.id]}</em>`:''}</div>`).join('')
    ||'<div class="card sub">「マイページ」タブで招待コードを使って友達を追加すると、ここでチャットできます。</div>')+'<div class="card" id="push"><p class="sub">通知を確認中…</p></div>';
  box.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openChat(rows.find(p=>p.id===el.dataset.open)));
  $('#newgroup')?.addEventListener('click',()=>groupForm(friends));
  setupPush($('#push')).catch(pushFail($('#push')));
  timer=setInterval(()=>{if(tab==='chat'&&!chatWith&&!document.hidden&&!dlg.open)loadChats().catch(console.error)},15000);
}

const checks=list=>list.map(p=>`<label class="row pickrow"><input type="checkbox" name="m" value="${p.id}">${av(p)}<span class="grow">${esc(p.name)}</span></label>`).join('');
const picked=()=>[...dlg.querySelectorAll('[name=m]:checked')].map(x=>x.value);
function sheet(html){dlg.onclick=null;dlg.innerHTML=html+'<button class="wide" data-close>閉じる</button>';dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.open||dlg.showModal()}
function groupForm(friends){
  if(!friends.length)return toast('先に友達を追加してください');
  sheet(`<h2>グループを作る</h2><label>グループ名<input id="gname" maxlength="30" placeholder="例：数学勉強会"></label><label>メンバー</label>${checks(friends)}<button class="wide pri" id="gmake">作成</button>`);
  $('#gmake').onclick=async()=>{
    const gname=$('#gname').value.trim(),members=picked();
    if(!gname||!members.length)return toast('名前とメンバーを選んでください');
    const{data,error}=await db.rpc('create_group',{gname,members});if(error)return fail(error);
    dlg.close();openChat({id:data,name:gname,group:true});
  };
}
async function members(gid){
  const ids=check(await db.from('group_members').select('user_id').eq('group_id',gid)).map(x=>x.user_id);
  return check(await db.from('profiles').select('*').in('id',ids));
}
async function groupInfo(group){
  try{
    const list=await members(group.id),{people}=await friendList();
    const others=people.filter(p=>p.id!==me.id&&!list.some(x=>x.id===p.id));
    /* update4.sql を実行する前や、それより前に作ったグループには作成者がいない */
    const owner=(await db.from('groups').select('owner').eq('id',group.id).maybeSingle()).data?.owner;
    sheet(`<h2>${esc(group.name)}</h2><label>メンバー（${list.length}人）</label>${list.map(p=>`<div class="row pickrow">${av(p)}<span class="grow">${esc(p.name)}${p.id===owner?' <span class="tag">作成者</span>':''}</span>${owner===me.id&&p.id!==me.id?`<button class="ghost warn" data-kick="${p.id}">退会させる</button>`:''}</div>`).join('')}
      ${others.length?`<label>友達を追加</label>${checks(others)}<button class="wide pri" id="gadd">追加</button>`:''}<button class="wide warn" id="gleave">グループを抜ける</button>`);
    $('#gadd')?.addEventListener('click',async()=>{const m=picked();if(!m.length)return;
      const{error}=await db.rpc('add_members',{gid:group.id,members:m});if(error)return fail(error);dlg.close();toast('追加しました')});
    dlg.querySelectorAll('[data-kick]').forEach(b=>b.onclick=async()=>{const p=list.find(x=>x.id===b.dataset.kick);
      if(!confirm(`${p.name}さんをグループから退会させますか？`))return;
      const{error}=await db.rpc('remove_member',{gid:group.id,target:p.id});if(error)return fail(error);toast('退会させました');groupInfo(group)});
    $('#gleave').onclick=async()=>{if(!confirm('グループを抜けますか？'))return;
      const{error}=await db.rpc('leave_group',{gid:group.id});if(error)return fail(error);dlg.close();chatWith=null;render()};
  }catch(e){fail(e)}
}

/* キーボードが出ても入力欄が隠れないように、見えている高さに合わせる */
function fitTalk(){
  const el=document.querySelector('.talk'),v=window.visualViewport;if(!el||!v)return;
  el.style.height=v.height+'px';el.style.top=v.offsetTop+'px';
  const m=$('#msgs');if(m)m.scrollTop=m.scrollHeight;
}
window.visualViewport?.addEventListener('resize',fitTalk);
window.visualViewport?.addEventListener('scroll',fitTalk);

/* 相手（友達またはグループ）とのトーク画面 */
async function openChat(chat){
  clearInterval(timer);chatWith=chat;
  const box=$('#social');if(!box)return;
  box.className='';
  const g=chat.group;
  box.innerHTML=`<div class="talk"><div class="talkhead"><button id="back" class="iconbtn" aria-label="戻る">‹</button>${g?`<div class="avatar">${ICON.group}</div>`:av(chat)}<b class="grow clip">${esc(chat.name)}</b><button class="ghost" id="menu">${g?'メンバー':'友達を解除'}</button></div>
   <div id="msgs"></div><form id="send"><label id="pick" class="iconbtn" aria-label="写真を送る">${ICON.camera}<input type="file" id="photo" accept="image/*" hidden></label><input id="body" maxlength="500" placeholder="メッセージを入力" autocomplete="off" required><button class="pri sendbtn" aria-label="送信">${ICON.send}</button></form></div>`;
  fitTalk();
  let last='',marked=0,who={},asked='';
  const load=async()=>{
    if(tab!=='chat'||!$('#msgs'))return clearInterval(timer);
    try{
      const query=db.from('messages').select('*');
      const list=check(await (g?query.eq('group_id',chat.id):query.or(`and(sender.eq.${me.id},receiver.eq.${chat.id}),and(sender.eq.${chat.id},receiver.eq.${me.id})`))
        .order('created_at',{ascending:false}).limit(100)).reverse();
      const m=$('#msgs');if(!m||chatWith!==chat)return;
      /* 既読：自分がどこまで読んだかを送り、相手がどこまで読んだかを受け取る */
      const top=list.at(-1)?.id||0;
      if(!document.hidden){markSeen(chat.id,list);
        if(top>marked){const r=await db.from('chat_reads').upsert({user_id:me.id,chat_id:chat.id,last_id:top});if(!r.error)marked=top}}
      let rq=db.from('chat_reads').select('user_id,last_id');
      rq=g?rq.eq('chat_id',chat.id).neq('user_id',me.id):rq.eq('user_id',chat.id).eq('chat_id',me.id);
      const reads=(await rq).data||[];
      if(g){const unknown=[...new Set(list.map(x=>x.sender))].filter(id=>!who[id]).join();
        if(unknown&&unknown!==asked){asked=unknown;(await members(chat.id)).forEach(p=>who[p.id]=p)}}
      const key=JSON.stringify([list.map(x=>[x.id,x.deleted]),reads,Object.keys(who)]);
      if(key===last)return;last=key;
      const need=list.filter(x=>x.image&&!urls[x.image]).map(x=>x.image);
      if(need.length){const r=check(await db.storage.from('chat').createSignedUrls(need,86400));r.forEach(u=>{if(u.signedUrl)urls[u.path]=u.signedUrl})}
      let day='';
      const atBottom=!m.firstChild||m.scrollHeight-m.scrollTop-m.clientHeight<80;
      m.innerHTML=list.map(x=>{
        const t=new Date(x.created_at),d=ymd(t),mine=x.sender===me.id;
        const sep=d===day?'':`<div class="daysep"><span>${d===today()?'今日':d===addDays(today(),-1)?'昨日':`${t.getMonth()+1}月${t.getDate()}日（${DAYS[t.getDay()]}）`}</span></div>`;day=d;
        if(x.deleted)return `${sep}<div class="daysep"><span>${mine?'':esc((g?who[x.sender]?.name:chat.name)||'相手')+'が'}送信を取り消しました</span></div>`;
        const photo=x.image?`<img src="${esc(urls[x.image]||'')}" alt="写真">`:'';
        const text=x.image&&/^(📷 )?写真$/.test(x.body)?'':esc(x.body);
        const n=mine?reads.filter(r=>r.last_id>=x.id).length:0;
        const meta=`<time>${n?`既読${g?' '+n:''}<br>`:''}${t.getHours()}:${String(t.getMinutes()).padStart(2,'0')}</time>`;
        const bubble=`<div class="msg ${mine?'me':''} ${photo&&!text?'photo':''}" data-id="${x.id}">${photo}${text}</div>`;
        const p=who[x.sender];
        return sep+(g&&!mine?`<div class="line-row">${av(p)}<div class="said"><div class="sub">${esc(p?.name||'退会した人')}</div><div class="line-row">${bubble}${meta}</div></div></div>`
          :`<div class="line-row ${mine?'me':''}">${bubble}${meta}</div>`);
      }).join('')||'<p class="sub" style="text-align:center;margin-top:40px">わからない問題を聞いてみよう</p>';
      const bottom=()=>{if(atBottom)m.scrollTop=m.scrollHeight};bottom();
      m.querySelectorAll('.msg img').forEach(i=>i.onload=bottom);
      m.querySelectorAll('.msg').forEach(el=>el.onclick=()=>{
        const x=list.find(v=>String(v.id)===el.dataset.id),mine=x.sender===me.id;
        if(!x.image&&!mine)return;
        sheet((x.image?`<img src="${esc(urls[x.image]||'')}" alt="写真" style="width:100%">`:`<p style="white-space:pre-wrap;word-break:break-word">${esc(x.body)}</p>`)
          +(mine?'<button class="wide warn" id="unsend">送信を取り消す</button>':''));
        $('#unsend')?.addEventListener('click',async()=>{
          const{error}=await db.rpc('unsend',{mid:x.id});if(error)return fail(error);
          if(x.image)await db.storage.from('chat').remove([x.image]).catch(console.error);
          dlg.close();toast('送信を取り消しました');load();
        });
      });
    }catch(e){fail(e)}
  };
  const to=g?{group_id:chat.id}:{receiver:chat.id};
  const notify=()=>db.functions.invoke('notify',{body:g?{group:chat.id}:{receiver:chat.id}}).catch(console.error);
  $('#back').onclick=()=>{chatWith=null;render()};
  $('#menu').onclick=async()=>{if(g)return groupInfo(chat);if(!confirm('友達を解除しますか？'))return;const{error}=await db.rpc('remove_friend',{other:chat.id});if(error)return fail(error);chatWith=null;render()};
  $('#send').onsubmit=async e=>{e.preventDefault();const body=$('#body').value.trim();if(!body)return;
    const{error}=await db.from('messages').insert({sender:me.id,...to,body});if(error)return fail(error);$('#body').value='';notify();await load();$('#msgs')&&($('#msgs').scrollTop=1e9)};
  $('#photo').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||!confirm('この写真を送りますか？'))return;
    try{
      toast('送信中…');
      const path=`${me.id}/${chat.id}/${uid()}.jpg`;
      check(await db.storage.from('chat').upload(path,await shrink(file),{contentType:'image/jpeg'}));
      check(await db.from('messages').insert({sender:me.id,...to,body:'写真',image:path}));
      toast('写真を送りました');notify();load();
    }catch(err){fail(err)}
  };
  await load();timer=setInterval(load,5000);
}

/* ログイン直後：端末とクラウドの新しい方を使う */
async function onLogin(user){
  me=user;
  const m=user.user_metadata||{};
  /* 名前は最初の1回だけ登録する（自分で変えた名前を上書きしない） */
  check(await db.from('profiles').upsert({id:me.id,name:(m.name||m.full_name||'ななし').slice(0,30)},{onConflict:'id',ignoreDuplicates:true}));
  welcomed();closeWelcome();
  isAdmin=(await db.rpc('is_admin')).data===true;
  /* 最終利用日を記録（update5.sql を実行する前は何もしない） */
  db.rpc('ping').then(()=>{});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me)db.rpc('ping').then(()=>{})});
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
  showWelcome();checkGoogle();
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
    if(await loadNews().catch(()=>false)&&window.newsUnread&&!$('#welcome')&&!dlg.open)newsSheet();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadNews().catch(console.error)});
  };
  s.onerror=()=>{authError='ログイン用の部品を読み込めませんでした。通信を確認して再読み込みしてください。';render()};
  document.head.append(s);
  if(authError)render();
}
})();
