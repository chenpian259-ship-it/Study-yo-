// Supabase の Edge Function「notify」に貼るコード（メッセージの通知を送る）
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
    const secret = (keys && JSON.parse(keys).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const db = createClient(Deno.env.get("SUPABASE_URL"), secret);

    // ログインしている本人か確認
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: auth } = await db.auth.getUser(token);
    if (!auth?.user) return json({ error: "login required" }, 401);
    const me = auth.user.id;

    // 通知の鍵は最初の1回だけ自動で作る
    let { data: k } = await db.from("push_keys").select("*").maybeSingle();
    if (!k) {
      const v = webpush.generateVAPIDKeys();
      await db.from("push_keys").insert({ id: 1, public_key: v.publicKey, private_key: v.privateKey });
      const r = await db.from("push_keys").select("*").single();
      if (r.error) throw r.error;
      k = r.data;
    }

    const { receiver } = await req.json();
    if (!receiver) return json({ publicKey: k.public_key });

    // 直前に本当にメッセージを送った相手にだけ通知する
    const since = new Date(Date.now() - 30000).toISOString();
    const { data: msg } = await db.from("messages").select("body").eq("sender", me).eq("receiver", receiver)
      .gt("created_at", since).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!msg) return json({ sent: 0 });

    const { data: profile } = await db.from("profiles").select("name").eq("id", me).maybeSingle();
    const { data: subs } = await db.from("push_subs").select("*").eq("user_id", receiver);
    webpush.setVapidDetails("https://chenpian259-ship-it.github.io/Study-yo-/", k.public_key, k.private_key);
    const payload = JSON.stringify({ title: profile?.name || "Study yoooo!", body: msg.body.slice(0, 80) });
    let sent = 0;
    for (const s of subs || []) {
      if (!allowed(s.endpoint)) continue;
      try { await webpush.sendNotification(s.sub, payload); sent++; }
      catch (e) {
        console.error(e.statusCode, e.body || e.message);
        if (e.statusCode === 404 || e.statusCode === 410) await db.from("push_subs").delete().eq("endpoint", s.endpoint);
      }
    }
    return json({ sent });
  } catch (e) {
    console.error(e);
    return json({ error: String(e.message || e) }, 500);
  }
});
