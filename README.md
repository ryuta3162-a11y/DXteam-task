# DXteam-task

このリポジトリで管理する GAS は **2つだけ** です。ほかのフォルダのプロジェクトとは別軸です。

```
DXteam-task/
├── gas-dxteam/          … ① DXチーム「全員空き時間」Webアプリ
├── gas-kyodo/           … ② 経堂・ひばりが丘（店舗シフト・レイバー・カレンダー）
│   ├── CalendarAndAttendance.gs
│   ├── LaborSchedule.gs
│   └── source/          … 受領した原文テキスト（バックアップ）
└── docs/                … 未使用（旧 GitHub Pages）
```

## ① gas-dxteam（DXチーム）

| 項目 | 内容 |
|------|------|
| 目的 | 5名の Google カレンダーから **全員が空いている時間** を表示 |
| GAS | script.google.com で **専用プロジェクト** を新規作成 |
| ファイル | `Code.gs` + `index.html` |
| デプロイ | **ウェブアプリ** |

→ [gas-dxteam/README.md](./gas-dxteam/README.md)

## ② gas-kyodo（共同店・店舗）

| 項目 | 内容 |
|------|------|
| 目的 | シフト表 → レイバー作成、勤怠貼り付け、カレンダー同期 |
| GAS | **店舗用スプレッドシートに紐づく既存プロジェクト** |
| ファイル | `CalendarAndAttendance.gs` + `LaborSchedule.gs` |
| デプロイ | スプレッドシート拡張（メニューから実行） |

→ [gas-kyodo/README.md](./gas-kyodo/README.md)

## 送っていただいた2ファイルの紐付け

| テキスト | 配置先 |
|----------|--------|
| GS ファイル　データ | `gas-kyodo/CalendarAndAttendance.gs` |
| レイバー作成 | `gas-kyodo/LaborSchedule.gs` |

どちらも **店舗用** です。DXチーム用ではありません。

## GitHub

ソースのバックアップ用。公開は各 GAS の URL（dxteam）またはスプレッドシート（kyodo）です。
