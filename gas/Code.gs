/**
 * DXチーム スケジューラ - Google Apps Script
 *
 * セットアップ:
 * 1. script.google.com で新規プロジェクト作成
 * 2. この Code.gs の内容を貼り付け
 * 3. 拡張機能 > Apps Script のサービス > Google Calendar API を追加
 * 4. デプロイ > 新しいデプロイ > 種類: ウェブアプリ
 *    - 実行ユーザー: 自分
 *    - アクセス: 全員
 * 5. 表示された URL を docs/config.js の GAS_API_URL に貼り付け
 *
 * 注意: スクリプト実行者の Google アカウントから、
 * 各メンバーのカレンダーが「予定の表示」以上で共有されている必要があります。
 */

const TEAM = {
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

function doGet(e) {
  try {
    const result = handleRequest(e.parameter);
    const json = JSON.stringify(result);

    if (e.parameter.callback) {
      return ContentService
        .createTextOutput(e.parameter.callback + '(' + json + ')')
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }

    return ContentService
      .createTextOutput(json)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    const error = JSON.stringify({ error: err.message });
    if (e.parameter.callback) {
      return ContentService
        .createTextOutput(e.parameter.callback + '(' + error + ')')
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    return ContentService.createTextOutput(error).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleRequest(params) {
  const action = params.action;

  if (action === 'members') {
    return {
      teamName: 'DXチーム',
      members: TEAM.members.map(function (m) {
        return { name: m.name, email: m.email, slug: m.slug, role: m.role };
      }),
    };
  }

  if (action === 'availability') {
    const emails = params.emails.split(',').filter(Boolean);
    const rangeStart = new Date(params.rangeStart);
    const rangeEnd = new Date(params.rangeEnd);
    const busyByEmail = fetchFreeBusy(emails, rangeStart, rangeEnd);
    const slots = findAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd);
    return { slots: slots, slotCount: slots.length };
  }

  throw new Error('不明な action: ' + action);
}

function fetchFreeBusy(emails, rangeStart, rangeEnd) {
  const response = Calendar.Freebusy.query({
    timeMin: rangeStart.toISOString(),
    timeMax: rangeEnd.toISOString(),
    timeZone: TEAM.timezone,
    items: emails.map(function (email) {
      return { id: email };
    }),
  });

  const busyByEmail = {};
  emails.forEach(function (email) {
    const cal = response.calendars[email];
    busyByEmail[email] = (cal && cal.busy) ? cal.busy : [];
  });
  return busyByEmail;
}

// --- 空き枠計算（docs/app.js と同じロジック） ---

function mergeIntervals(intervals) {
  if (!intervals.length) return [];
  var sorted = intervals.slice().sort(function (a, b) {
    return new Date(a.start) - new Date(b.start);
  });
  var merged = [{ start: new Date(sorted[0].start), end: new Date(sorted[0].end) }];
  for (var i = 1; i < sorted.length; i++) {
    var cur = { start: new Date(sorted[i].start), end: new Date(sorted[i].end) };
    var last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      last.end = new Date(Math.max(last.end.getTime(), cur.end.getTime()));
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

function unionBusy(busyByEmail, emails) {
  var all = [];
  emails.forEach(function (email) {
    (busyByEmail[email] || []).forEach(function (p) {
      all.push({ start: new Date(p.start), end: new Date(p.end) });
    });
  });
  return mergeIntervals(all);
}

function findAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd) {
  var bh = TEAM.businessHours;
  var weekdays = bh.weekdays || [1, 2, 3, 4, 5];
  var slotMin = TEAM.slotDurationMinutes;
  var tz = TEAM.timezone;
  var busyUnion = unionBusy(busyByEmail, emails);
  var slots = [];
  var cursor = new Date(rangeStart);
  cursor.setHours(0, 0, 0, 0);

  while (cursor <= rangeEnd) {
    var weekday = parseInt(
      Utilities.formatDate(cursor, tz, 'u'),
      10
    );
    // Apps Script format 'u': 1=Mon ... 7=Sun → convert to JS 0=Sun
    var jsDay = weekday === 7 ? 0 : weekday;

    if (weekdays.indexOf(jsDay) !== -1) {
      var dateKey = Utilities.formatDate(cursor, tz, 'yyyy-MM-dd');
      var winStart = new Date(dateKey + 'T' + bh.start + ':00');
      var winEnd = new Date(dateKey + 'T' + bh.end + ':00');
      var effStart = winStart < rangeStart ? rangeStart : winStart;
      var effEnd = winEnd > rangeEnd ? rangeEnd : winEnd;

      if (effEnd > effStart) {
        var dayBusy = busyUnion.filter(function (b) {
          return b.end > effStart && b.start < effEnd;
        });
        var ptr = effStart;
        dayBusy.forEach(function (busy) {
          var bs = busy.start < effStart ? effStart : busy.start;
          var be = busy.end > effEnd ? effEnd : busy.end;
          if (bs > ptr) appendSlots(slots, ptr, bs, slotMin);
          if (be > ptr) ptr = be;
        });
        if (ptr < effEnd) appendSlots(slots, ptr, effEnd, slotMin);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return slots;
}

function appendSlots(slots, start, end, durationMin) {
  var ms = durationMin * 60 * 1000;
  var s = new Date(start);
  while (s.getTime() + ms <= end.getTime()) {
    var e = new Date(s.getTime() + ms);
    slots.push({ start: s.toISOString(), end: e.toISOString() });
    s = e;
  }
}
