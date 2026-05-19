const CONFIG = {
  // true: デモ用の仮データ（GAS 未設定でも動作）
  // false: 下の GAS_API_URL から本番データを取得
  MOCK_MODE: true,

  // Google Apps Script をデプロイしたら URL を貼り付け
  // 例: https://script.google.com/macros/s/xxxxxxxx/exec
  GAS_API_URL: '',

  teamName: 'DXチーム',
  timezone: 'Asia/Tokyo',
  businessHours: { start: '09:00', end: '18:00', weekdays: [1, 2, 3, 4, 5] },
  slotDurationMinutes: 30,
  lookaheadDays: 14,

  members: [
    { name: '笠原英樹', email: 'h-kasahara@okamoto-group.co.jp', slug: 'kasahara', role: 'オーナー' },
    { name: '後藤智哉', email: 't-goto@okamoto-group.co.jp', slug: 'goto', role: 'メンバー' },
    { name: '初谷和帆', email: 'k-hatsugai@okamoto-group.co.jp', slug: 'hatsugai', role: 'メンバー' },
    { name: '渡邊将樹', email: 'masaki-watanabe@okamoto-group.co.jp', slug: 'watanabe', role: 'メンバー' },
    { name: '日下竜太', email: 'r-kusaka@okamoto-group.co.jp', slug: 'kusaka', role: 'メンバー' },
  ],
};
