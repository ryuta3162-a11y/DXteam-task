# DXチーム 全員空き時間

**5名の Google カレンダーを突き合わせ、全員が同時に空いている時間だけ**を一覧表示するツールです。

- Node.js 不要
- GitHub Pages で画面を公開
- カレンダー取得は Google Apps Script

## 仕組み

1. 5名それぞれの Google カレンダーから「予定あり」の時間を取得
2. 5名分を合算（**1人でも予定が入っていればその時間は除外**）
3. 残った時間＝**全員が空いている時間**を表で表示

| 名前 | メール |
|------|--------|
| 笠原英樹 | h-kasahara@okamoto-group.co.jp |
| 後藤智哉 | t-goto@okamoto-group.co.jp |
| 初谷和帆 | k-hatsugai@okamoto-group.co.jp |
| 渡邊将樹 | masaki-watanabe@okamoto-group.co.jp |
| 日下竜太 | r-kusaka@okamoto-group.co.jp |

---

## GitHub Pages で公開

1. リポジトリを GitHub に push
2. **Settings → Pages** → Branch: `main`、フォルダ: **`/docs`**
3. 公開 URL 例: `https://（ユーザー名）.github.io/DXteam-task/`

最初はデモモード（仮データ）で動作します。

---

## Google カレンダー連携（Google Apps Script）

1. [script.google.com](https://script.google.com) で新規プロジェクト
2. `gas/Code.gs` を貼り付け
3. **サービス** → **Google Calendar API** を追加
4. **デプロイ** → ウェブアプリ（実行ユーザー: 自分、アクセス: 全員）
5. 5名全員が、スクリプト実行者にカレンダーを **「予定の表示」** で共有
6. `docs/config.js` を編集して push:

```javascript
MOCK_MODE: false,
GAS_API_URL: 'https://script.google.com/macros/s/xxxxxxxx/exec',
```

---

## ファイル構成

```
docs/       … GitHub Pages（画面）
gas/Code.gs … Google Apps Script にコピー
```
