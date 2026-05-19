# DXチーム スケジューラ

**Node.js 不要** — GitHub Pages で画面を公開し、Googleカレンダー連携は Google Apps Script で行います。

## できること

- **トップページ**: 5名全員が同時に空いている時間を一覧表示
- **個別予約ページ**: メンバーごとの空き時間から選び、Googleカレンダーで打ち合わせ予定を作成

| 名前 | 予約ページ |
|------|-----------|
| 笠原英樹 | `#/book/kasahara` |
| 後藤智哉 | `#/book/goto` |
| 初谷和帆 | `#/book/hatsugai` |
| 渡邊将樹 | `#/book/watanabe` |
| 日下竜太 | `#/book/kusaka` |

---

## ① GitHub Pages で公開（Node.js 不要）

1. このリポジトリを GitHub に push
2. リポジトリの **Settings → Pages**
3. **Source**: `Deploy from a branch`
4. **Branch**: `main`、フォルダ: **`/docs`**
5. 保存後、数分で公開されます  
   URL 例: `https://（ユーザー名）.github.io/DXteam-task/`

最初は **デモモード**（仮の空き時間）で動きます。

---

## ② Googleカレンダー連携（Google Apps Script）

社内 PC に Node.js がなくても、ブラウザだけで設定できます。

### 手順

1. [script.google.com](https://script.google.com) を開く（会社の Google アカウントでログイン）
2. **新しいプロジェクト** を作成
3. `gas/Code.gs` の内容をすべて貼り付け
4. 左メニュー **サービス** の「＋」→ **Google Calendar API** を追加
5. **デプロイ** → **新しいデプロイ**
   - 種類: **ウェブアプリ**
   - 実行ユーザー: **自分**
   - アクセスできるユーザー: **全員**（社内のみなら組織内全員でも可）
6. 表示された **ウェブアプリ URL** をコピー

### カレンダーの共有

スクリプトを実行する人（例: 日下さん）のアカウントから、**5名それぞれ**が自分の Google カレンダー設定で、その人に **「予定の表示（すべての予定の詳細）」** 権限で共有する必要があります。

### フロントエンドの設定

`docs/config.js` を編集して GitHub に push:

```javascript
MOCK_MODE: false,
GAS_API_URL: 'https://script.google.com/macros/s/xxxxxxxx/exec',
```

---

## ファイル構成

```
docs/           ← GitHub Pages で公開される静的サイト
  index.html
  app.js
  styles.css
  config.js     ← メンバー情報・GAS URL
gas/
  Code.gs       ← Google Apps Script にコピーするコード
```

---

## ローカルで確認する場合

`docs/index.html` をブラウザで直接開いてもデモ表示は確認できます（ファイルをダブルクリックで OK）。

本番のカレンダー連携は GitHub Pages + GAS の組み合わせで動きます。
