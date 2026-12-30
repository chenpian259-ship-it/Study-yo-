// Supabase の Edge Function「notify」に貼るコード（メッセージと勉強時間の通知を送る）
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// 通知サービス以外のURLには送らない
const allowed = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ["web.push.apple.com", "fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com"]
      .some((h) => u.hostname === h || u.hostname.endsWith("." + h));
  } catch { return false; }
};

// 通知の鍵は最初の1回だけ自動で作る
async function vapidKeys(db) {
  const { data: k } = await db.from("push_keys").select("*").maybeSingle();
  if (k) return k;
  const v = webpush.generateVAPIDKeys();
  await db.from("push_keys").insert({ id: 1, public_key: v.publicKey, private_key: v.privateKey });
  const r = await db.from("push_keys").select("*").single();
  if (r.error) throw r.error;
  return r.data;
}

async function send(db, k, subs, message) {
  webpush.setVapidDetails("https://chenpian259-ship-it.github.io/Study-yo-/", k.public_key, k.private_key);
  const payload = JSON.stringify(message);
  let sent = 0;
  for (const s of subs) {
    if (!allowed(s.endpoint)) continue;
    try { await webpush.sendNotification(s.sub, payload); sent++; }
    catch (e) {
      console.error(e.statusCode, e.body || e.message);
      if (e.statusCode === 404 || e.statusCode === 410) await db.from("push_subs").delete().eq("endpoint", s.endpoint);
    }
  }
  return sent;
}

// 日本時間で、開始時刻になった予定を本人に知らせる（少し遅れて実行されても届くよう直近3分ぶん）
async function remind(db) {
  const jst = new Date(Date.now() + 9 * 3600000);
  const date = jst.toISOString().slice(0, 10);
  const day = jst.getUTCDay();
  const now = jst.getUTCHours() * 60 + jst.getUTCMinutes();
  const { data: subs, error } = await db.from("push_subs").select("*");
  if (error) throw error;
  const users = [...new Set((subs || []).map((s) => s.user_id))];
  if (!users.length) return 0;
  const { data: rows } = await db.from("user_data").select("user_id,data").in("user_id", users);
  let k = null, sent = 0;
  for (const row of rows || []) {
    const S = row.data || {};
    if (S.remind === false) continue;
    const tasks = [
      ...(S.plan || []).filter((p) => (p.day === day || p.day === -1) && p.from <= date && (!p.to || date < p.to)),
      ...(S.extra || []).filter((e) => e.date === date),
    ];
    for (const t of tasks) {
      const [h, m] = String(t.start).split(":").map(Number);
      const late = now - (h * 60 + m);
      if (!(late >= 0 && late < 3) || S.log?.[date]?.[t.id] !== undefined) continue;
      // 同じ予定は1日1回だけ（開始時刻を変えたらもう一度）
      const dup = await db.from("reminder_log").insert({ user_id: row.user_id, task_id: `${t.id}@${t.start}`, day: date });
      if (dup.error) continue;
      k = k || (await vapidKeys(db));
      const name = (S.subjects || []).find((s) => s.id === t.subject)?.name || "勉強";
      sent += await send(db, k, subs.filter((s) => s.user_id === row.user_id),
        { title: `勉強の時間です：${name}`, body: `${t.start}〜 ${t.book}（${t.min}分）`.slice(0, 120), tab: "today" });
    }
  }
  await db.from("reminder_log").delete().lt("day", new Date(jst.getTime() - 2 * 86400000).toISOString().slice(0, 10));
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
    const secret = (keys && JSON.parse(keys).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const db = createClient(Deno.env.get("SUPABASE_URL"), secret);

    // 毎分の自動実行（update3.sql の設定）：予定の開始時刻の通知を送る
    const cron = req.headers.get("x-cron-key");
    if (cron) {
      const { data: c } = await db.from("cron_key").select("key").maybeSingle();
      if (!c || c.key !== cron) return json({ error: "forbidden" }, 403);
      return json({ sent: await remind(db) });
    }

    // ログインしている本人か確認
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: auth } = await db.auth.getUser(token);
    if (!auth?.user) return json({ error: "login required" }, 401);
    const me = auth.user.id;

    const k = await vapidKeys(db);
    const { receiver, group } = await req.json();
    if (!receiver && !group) return json({ publicKey: k.public_key });

    // 直前に本当にメッセージを送った相手にだけ通知する
    const since = new Date(Date.now() - 30000).toISOString();
    let q = db.from("messages").select("body").eq("sender", me).gt("created_at", since);
    q = group ? q.eq("group_id", group) : q.eq("receiver", receiver);
    const { data: msg } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!msg) return json({ sent: 0 });

    const { data: profile } = await db.from("profiles").select("name").eq("id", me).maybeSingle();
    let title = profile?.name || "Study yoooo!";
    let to = [receiver];
    if (group) {
      const { data: g } = await db.from("groups").select("name").eq("id", group).maybeSingle();
      const { data: m } = await db.from("group_members").select("user_id").eq("group_id", group);
      title = `${title}（${g?.name || "グループ"}）`;
      to = (m || []).map((x) => x.user_id).filter((id) => id !== me);
    }
    const { data: subs } = await db.from("push_subs").select("*").in("user_id", to);
    return json({ sent: await send(db, k, subs || [], { title, body: msg.body.slice(0, 80), tab: "chat" }) });
  } catch (e) {
    console.error(e);
    return json({ error: String(e.message || e) }, 500);
  }
});
