// 5名の Google カレンダーの予定を合算し、
// 誰か1人でも予定が入っている時間は除外 → 全員が空いている時間だけを表示

function formatSlotDate(isoString) {
  return new Date(isoString).toLocaleDateString('ja-JP', {
    timeZone: CONFIG.timezone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
}

function formatSlotTime(isoString) {
  return new Date(isoString).toLocaleTimeString('ja-JP', {
    timeZone: CONFIG.timezone,
    hour: '2-digit',
    minute: '2-digit',
  });
}

function groupSlotsByDate(slots) {
  const groups = {};
  for (const slot of slots) {
    const key = new Date(slot.start).toLocaleDateString('en-CA', { timeZone: CONFIG.timezone });
    if (!groups[key]) groups[key] = [];
    groups[key].push(slot);
  }
  return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
}

function getDateRange() {
  const rangeStart = new Date();
  rangeStart.setHours(0, 0, 0, 0);
  const rangeEnd = new Date(rangeStart);
  rangeEnd.setDate(rangeEnd.getDate() + CONFIG.lookaheadDays);
  rangeEnd.setHours(23, 59, 59, 999);
  return { rangeStart, rangeEnd };
}

function mergeIntervals(intervals) {
  if (!intervals.length) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged = [{ start: sorted[0].start, end: sorted[0].end }];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      last.end = new Date(Math.max(last.end.getTime(), cur.end.getTime()));
    } else {
      merged.push({ start: cur.start, end: cur.end });
    }
  }
  return merged;
}

/** 5名分の「予定あり」時間をすべて合算（OR）。この範囲外が全員空き */
function unionAllBusy(busyByEmail, emails) {
  const all = [];
  for (const email of emails) {
    for (const p of busyByEmail[email] || []) {
      all.push({ start: new Date(p.start), end: new Date(p.end) });
    }
  }
  return mergeIntervals(all);
}

function findTeamAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd) {
  const { businessHours, slotDurationMinutes, timezone } = CONFIG;
  const weekdays = businessHours.weekdays || [1, 2, 3, 4, 5];
  const busyUnion = unionAllBusy(busyByEmail, emails);
  const slots = [];
  const cursor = new Date(rangeStart);
  cursor.setHours(0, 0, 0, 0);

  while (cursor <= rangeEnd) {
    const weekday = new Date(cursor.toLocaleString('en-US', { timeZone: timezone })).getDay();
    if (weekdays.includes(weekday)) {
      const dateKey = cursor.toLocaleDateString('en-CA', { timeZone: timezone });
      const winStart = new Date(`${dateKey}T${businessHours.start}:00`);
      const winEnd = new Date(`${dateKey}T${businessHours.end}:00`);
      const effStart = winStart < rangeStart ? rangeStart : winStart;
      const effEnd = winEnd > rangeEnd ? rangeEnd : winEnd;

      if (effEnd > effStart) {
        const dayBusy = busyUnion.filter((b) => b.end > effStart && b.start < effEnd);
        let ptr = effStart;
        for (const busy of dayBusy) {
          const bs = busy.start < effStart ? effStart : busy.start;
          const be = busy.end > effEnd ? effEnd : busy.end;
          if (bs > ptr) appendSlots(slots, ptr, bs, slotDurationMinutes);
          if (be > ptr) ptr = be;
        }
        if (ptr < effEnd) appendSlots(slots, ptr, effEnd, slotDurationMinutes);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return slots;
}

function appendSlots(slots, start, end, durationMin) {
  const ms = durationMin * 60 * 1000;
  let s = new Date(start);
  while (s.getTime() + ms <= end.getTime()) {
    const e = new Date(s.getTime() + ms);
    slots.push({ start: s.toISOString(), end: e.toISOString() });
    s = e;
  }
}

function generateMockBusy(emails, rangeStart) {
  const busyByEmail = {};
  for (const email of emails) {
    busyByEmail[email] = [];
    for (let day = 0; day < CONFIG.lookaheadDays; day++) {
      const d = new Date(rangeStart);
      d.setDate(d.getDate() + day);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      if (Math.random() > 0.35) {
        const s = new Date(d); s.setHours(10, 0, 0, 0);
        const e = new Date(d); e.setHours(11, 0, 0, 0);
        busyByEmail[email].push({ start: s.toISOString(), end: e.toISOString() });
      }
      if (Math.random() > 0.4) {
        const s = new Date(d); s.setHours(14, 0, 0, 0);
        const e = new Date(d); e.setHours(15, 30, 0, 0);
        busyByEmail[email].push({ start: s.toISOString(), end: e.toISOString() });
      }
    }
  }
  return busyByEmail;
}

function callGas(params) {
  return new Promise((resolve, reject) => {
    if (!CONFIG.GAS_API_URL) {
      reject(new Error('GAS_API_URL が未設定です'));
      return;
    }
    const cb = `jsonp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('API タイムアウト'));
    }, 30000);

    function cleanup() {
      clearTimeout(timeout);
      delete window[cb];
      script.remove();
    }

    window[cb] = (data) => {
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error('API 接続エラー'));
    };

    const qs = new URLSearchParams({ ...params, callback: cb });
    script.src = `${CONFIG.GAS_API_URL}?${qs}`;
    document.body.appendChild(script);
  });
}

async function fetchTeamAvailability() {
  const emails = CONFIG.members.map((m) => m.email);
  const { rangeStart, rangeEnd } = getDateRange();

  if (CONFIG.MOCK_MODE) {
    const busyByEmail = generateMockBusy(emails, rangeStart);
    return {
      slots: findTeamAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd),
      mockMode: true,
    };
  }

  const data = await callGas({
    action: 'team-availability',
    rangeStart: rangeStart.toISOString(),
    rangeEnd: rangeEnd.toISOString(),
  });
  return { slots: data.slots, mockMode: false };
}

function buildTeamMeetingUrl(slot) {
  const fmt = (iso) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const attendees = CONFIG.members.map((m) => m.email).join(',');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: '【DXチーム】打ち合わせ',
    dates: `${fmt(slot.start)}/${fmt(slot.end)}`,
    add: attendees,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

const app = document.getElementById('app');

function render() {
  app.innerHTML = '<div class="loading">5名のカレンダーを照合しています…</div>';

  fetchTeamAvailability()
    .then(({ slots, mockMode }) => {
      const grouped = groupSlotsByDate(slots);
      const memberList = CONFIG.members
        .map((m) => `<li>${esc(m.name)} <span class="email">${esc(m.email)}</span></li>`)
        .join('');

      const slotsHtml =
        slots.length === 0
          ? '<div class="empty">今後2週間で、5名全員が同時に空いている時間はありません</div>'
          : `<p class="slot-count">全員空き: <strong>${slots.length}</strong> 枠</p>` +
            grouped
              .map(
                ([, daySlots]) => `
            <div>
              <div class="date-group-title">${formatSlotDate(daySlots[0].start)}</div>
              <table class="slot-table">
                <thead>
                  <tr><th>開始</th><th>終了</th><th></th></tr>
                </thead>
                <tbody>
                  ${daySlots
                    .map(
                      (s) => `
                    <tr>
                      <td>${formatSlotTime(s.start)}</td>
                      <td>${formatSlotTime(s.end)}</td>
                      <td>
                        <a href="${buildTeamMeetingUrl(s)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
                          会議を作成
                        </a>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
              )
              .join('');

      const setupNotice =
        CONFIG.MOCK_MODE && !CONFIG.GAS_API_URL
          ? `<div class="setup-notice">デモ表示中です。実際のカレンダー連携は README の Google Apps Script 手順を行ってください。</div>`
          : '';

      app.innerHTML = `
        ${setupNotice}
        <div class="card">
          <h2>対象メンバー（5名）${mockMode ? '<span class="badge">デモ</span>' : ''}</h2>
          <p class="sub-text">以下5名の Google カレンダーを突き合わせ、<strong>全員が同時に空いている時間だけ</strong>を抽出します。</p>
          <ul class="member-list">${memberList}</ul>
        </div>
        <div class="card card-main">
          <h2>全員が空いている時間一覧</h2>
          <p class="sub-text">
            今後 ${CONFIG.lookaheadDays} 日間 ／ 平日 ${CONFIG.businessHours.start}〜${CONFIG.businessHours.end} ／ ${CONFIG.slotDurationMinutes} 分枠<br>
            ※ 1人でも予定が入っている時間は表示されません
          </p>
          ${slotsHtml}
        </div>`;
    })
    .catch((e) => {
      app.innerHTML = `<div class="error">${esc(e.message)}</div>`;
    });
}

render();
