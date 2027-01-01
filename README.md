# Study yoooo!（勉強スケジュール管理アプリ）

## 1. 公開する（GitHub Pages）
1. このフォルダの中のファイルを全部、リポジトリの一番上に置く
2. Settings → Pages → Branch を `main` / `(root)` にして Save
3. 数分後に出る `https://ユーザー名.github.io/リポジトリ名/` を開く

## 2. アプリとして入れる（アイコン付き）
- iPhone: SafariでURLを開く → 共有 → 「ホーム画面に追加」
- Android: ブラウザのメニュー → 「アプリをインストール」または「ホーム画面に追加」

ここまでで、予定・テスト・成績・達成度は使えます（データはその端末に保存）。

## 3. LINEログイン・友達・メッセージ
1. [LINE Developers](https://developers.line.biz/) で「LINEログイン」チャネル（ウェブアプリ）を作る
2. [Supabase](https://supabase.com/) でプロジェクトを作り、SQL Editor で `supabase.sql` を実行
3. Supabase の Authentication で Custom Provider を追加
   - 種類は **OAuth2（手動設定）**。OIDC自動設定は、LINEのWebログインの署名方式(HS256)のため失敗します
   - Identifier: `custom:line`
   - Client ID / Secret: LINEのチャネルID / チャネルシークレット
   - Authorization URL: `https://access.line.me/oauth2/v2.1/authorize`
   - Token URL: `https://api.line.me/oauth2/v2.1/token`
   - Userinfo URL: `https://api.line.me/oauth2/v2.1/userinfo`
   - Scopes: `openid profile`、「メールなしを許可」をオン
4. LINE側の「コールバックURL」に Supabase の画面に出る Callback URL を登録し、チャネルを「公開」にする
5. Supabase の URL Configuration で、Site URL と Redirect URLs にアプリのURLを登録
6. `config.js` に Project URL と anon(publishable) キーを入れる

※チャネルシークレットと Supabase の secret キーは、GitHubに書かないこと。

## 4. 写真と通知の追加
1. SQL Editor で `update.sql` を実行
2. Edge Functions → Deploy a new function → Via Editor で、名前を `notify` にして `notify-function.js` を貼って Deploy
3. その関数の設定で「Verify JWT with legacy secret」をオフにする（本人確認はコード内でしています）
4. アプリをホーム画面に追加して開き、「マイページ」→「通知をオンにする」

## 5. 「勉強中」表示
SQL Editor で `update2.sql` を実行

## 6. アイコン・グループ・送信取り消し・既読・勉強時間の通知
1. SQL Editor で `update3.sql` を実行
2. Edge Function `notify` の中身を新しい `notify-function.js` に差し替えて Deploy
3. 同じ関数の「Verify JWT with legacy secret」がオフになっていることを確認（オンだと時間の通知が届きません）

## 7. グループの作成者・お知らせ
1. SQL Editor で `update4.sql` を実行
2. 自分をお知らせの投稿者にする（招待コードはアプリの「マイページ」に表示）:
   `insert into admins select user_id from invite_codes where code = '自分の招待コード' on conflict do nothing;`

## 8. Googleログイン
1. Google Cloud で OAuth クライアント（ウェブアプリケーション）を作成。承認済みのリダイレクトURI: `https://wwrgiguquhktjnusfhee.supabase.co/auth/v1/callback`
2. Supabase の Authentication → Providers → Google に Client ID と Client Secret を入力して有効化（Secret は GitHub に書かない）

## 9. 利用者の人数（管理者）
SQL Editor で `update5.sql` を実行すると、管理者の「マイページ」に人数が表示されます。
