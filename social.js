'use strict';
/* LINEログイン・友達ランキング・メッセージ（config.js を設定すると有効になる） */
(()=>{
const C=window.CONFIG||{};
let db=null,me=null,chatWith=null,timer=null,pushTimer=null,ready=false;
/* ログインから戻ったときのエラーは、URLから消される前に読んでおく */
const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));
let authError=q.get('error_description')||h.get('error_description')||q.get('error')||h.get('error')||'';
const back=h.has('access_token')?'token':q.has('code')?'code':authError?'error':'なし';
if(back!=='なし')tab='friend';
const diag=()=>`<p class="sub">診断 v4 ／ 戻り値: ${back} ／ 部品: ${db?'OK':'読込中'}</p>`;
const errBox=()=>authError?`<div class="card" style="border:2px solid #ef4444"><b>ログインエラー</b><p class="sub" style="word-break:break-all">${esc(authError)}</p></div>`:'';

window.friendView=()=>{
  if(!C.SUPABASE_URL)return '<div class="card"><b>友達機能は準備中です</b><p class="sub">LINEログインを使うには、README の手順で設定してください。予定や成績の機能は今のまま使えます。</p></div>';
  if(!db)return errBox()+'<div class="card sub">読み込み中…（オフラインでは使えません）</div>';
  if(!me)return errBox()+'<div class="card"><p>LINEでログインすると、友達と今週の達成度を競ったり、勉強の質問を送り合えます。</p><button class="line wide" id="login">LINEでログイン</button><p class="sub">友達に見えるのは、名前・アイコン・今週の勉強時間と達成度だけです。テストの点数は見えません。</p></div>'+diag();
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

window.loadFriends=async()=>{
  clearInterval(timer);
  if(!db)return;
  const login=$('#login');
  if(login){login.onclick=async()=>{const{error}=await db.auth.signInWithOAuth({provider:'custom:line',options:{redirectTo:location.origin+location.pathname,scopes:'openid profile'}});if(error){authError=error.message;render()}};return}
  if(!me||!ready)return;
  if(chatWith)return openChat(chatWith);
  try{
    await pushStats();
    const code=check(await db.rpc('my_invite_code'));
    const links=check(await db.from('friendships').select('friend_id').eq('user_id',me.id));
    const ids=[me.id,...links.map(x=>x.friend_id)];
    const people=check(await db.from('profiles').select('*').in('id',ids));
    const stats=check(await db.from('weekly_stats').select('*').in('user_id',ids).eq('week_start',weekStart()));
    const rows=people.map(p=>({...p,s:stats.find(s=>s.user_id===p.id)||{done_min:0,rate:0}})).sort((a,b)=>b.s.done_min-a.s.done_min);
    const box=$('#social');if(!box)return;
    box.className='';
    box.innerHTML=`<h2>今週のランキング</h2>${rows.map((p,i)=>`<div class="card row"><b>${['🥇','🥈','🥉'][i]||i+1}</b>
      <div class="grow"><b>${esc(p.name)}</b>${p.id===me.id?'（自分）':''}<div class="sub">${hm(p.s.done_min)}・達成度 ${p.s.rate}%</div></div>
      ${p.id===me.id?'':`<button data-chat="${p.id}">💬</button>`}</div>`).join('')}
      <div class="card"><div class="sub">あなたの招待コード（友達にだけ教えてね）</div><b style="font-size:22px">${esc(code)}</b>
      <label>友達の招待コード<input id="code" maxlength="8"></label><button class="wide pri" id="add">友達を追加</button></div>
      <button class="wide" id="logout">ログアウト</button>`;
    box.querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>openChat(rows.find(p=>p.id===b.dataset.chat)));
    $('#add').onclick=async()=>{const{data,error}=await db.rpc('add_friend',{code:$('#code').value.trim().toUpperCase()});
      if(error)return fail(error);toast(data?'友達を追加しました':'コードが見つかりません');if(data)loadFriends()};
    $('#logout').onclick=async()=>{await db.auth.signOut();location.reload()};
  }catch(e){fail(e)}
};

async function openChat(friend){
  clearInterval(timer);chatWith=friend;
  const box=$('#social');if(!box)return;
  box.className='';
  box.innerHTML=`<div class="row"><button id="back">‹ 戻る</button><b class="grow">${esc(friend.name)}</b><button class="ghost" id="remove">友達を解除</button></div>
   <div class="card chat" id="msgs"></div><form class="row" id="send"><input id="body" maxlength="500" placeholder="この問題どう解く？" required><button class="pri" style="white-space:nowrap">送信</button></form>`;
  let last='';
  const load=async()=>{
    if(tab!=='friend'||!$('#msgs'))return clearInterval(timer);
    try{
      const list=check(await db.from('messages').select('*')
        .or(`and(sender.eq.${me.id},receiver.eq.${friend.id}),and(sender.eq.${friend.id},receiver.eq.${me.id})`)
        .order('created_at',{ascending:false}).limit(100)).reverse();
      const key=list.at(-1)?.id+':'+list.length,m=$('#msgs');
      if(!m||key===last)return;last=key;
      m.innerHTML=list.map(x=>`<div class="msg ${x.sender===me.id?'me':''}">${esc(x.body)}</div>`).join('')||'<p class="sub">わからない問題を聞いてみよう</p>';
      m.scrollTop=m.scrollHeight;
    }catch(e){fail(e)}
  };
  $('#back').onclick=()=>{chatWith=null;render()};
  $('#remove').onclick=async()=>{if(!confirm('友達を解除しますか？'))return;const{error}=await db.rpc('remove_friend',{other:friend.id});if(error)return fail(error);chatWith=null;render()};
  $('#send').onsubmit=async e=>{e.preventDefault();const body=$('#body').value.trim();if(!body)return;
    const{error}=await db.from('messages').insert({sender:me.id,receiver:friend.id,body});if(error)return fail(error);$('#body').value='';load()};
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
  await pushStats();render();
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
