// --- 日付・スロット計算 ---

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

function unionBusy(busyByEmail, emails) {
  const all = [];
  for (const email of emails) {
    for (const p of busyByEmail[email] || []) {
      all.push({ start: new Date(p.start), end: new Date(p.end) });
    }
  }
  return mergeIntervals(all);
}

function findAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd) {
  const { businessHours, slotDurationMinutes, timezone } = CONFIG;
  const weekdays = businessHours.weekdays || [1, 2, 3, 4, 5];
  const busyUnion = unionBusy(busyByEmail, emails);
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

// --- GAS API（JSONP） ---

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

async function fetchAvailability(emails) {
  const { rangeStart, rangeEnd } = getDateRange();

  if (CONFIG.MOCK_MODE) {
    const busyByEmail = generateMockBusy(emails, rangeStart);
    return {
      slots: findAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd),
      mockMode: true,
    };
  }

  const data = await callGas({
    action: 'availability',
    emails: emails.join(','),
    rangeStart: rangeStart.toISOString(),
    rangeEnd: rangeEnd.toISOString(),
  });
  return { slots: data.slots, mockMode: false };
}

function buildCalendarUrl({ title, start, end, memberEmail, guestEmail, details }) {
  const fmt = (iso) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: details || '',
    add: [memberEmail, guestEmail].filter(Boolean).join(','),
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

// --- 画面描画 ---

const app = document.getElementById('app');

function renderHome() {
  app.innerHTML = '<div class="loading">読み込み中…</div>';

  fetchAvailability(CONFIG.members.map((m) => m.email))
    .then(({ slots, mockMode }) => {
      const grouped = groupSlotsByDate(slots);
      const memberCards = CONFIG.members
        .map(
          (m) => `
          <a href="#/book/${m.slug}" class="member-card">
            <div class="name">${esc(m.name)}</div>
            <div class="role">${esc(m.role)}</div>
          </a>`
        )
        .join('');

      const slotsHtml =
        slots.length === 0
          ? '<div class="empty">該当する空き時間がありません</div>'
          : grouped
              .map(
                ([, daySlots]) => `
            <div>
              <div class="date-group-title">${formatSlotDate(daySlots[0].start)}</div>
              <table class="slot-table">
                <thead><tr><th>開始</th><th>終了</th></tr></thead>
                <tbody>
                  ${daySlots
                    .map(
                      (s) =>
                        `<tr><td>${formatSlotTime(s.start)}</td><td>${formatSlotTime(s.end)}</td></tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
              )
              .join('');

      const setupNotice =
        CONFIG.MOCK_MODE && !CONFIG.GAS_API_URL
          ? `<div class="setup-notice">現在デモモードです。Googleカレンダー連携は README の手順で Google Apps Script を設定してください。</div>`
          : '';

      app.innerHTML = `
        ${setupNotice}
        <div class="card">
          <h2>チームメンバー${mockMode ? '<span class="badge">デモ</span>' : ''}</h2>
          <p class="sub-text">打ち合わせを希望するメンバーを選んでください</p>
          <div class="member-grid">${memberCards}</div>
        </div>
        <div class="card">
          <h2>全員が空いている時間</h2>
          <p class="sub-text">今後${CONFIG.lookaheadDays}日間・平日 ${CONFIG.businessHours.start}〜${CONFIG.businessHours.end}・${CONFIG.slotDurationMinutes}分枠</p>
          ${slotsHtml}
        </div>`;
    })
    .catch((e) => {
      app.innerHTML = `<div class="error">${esc(e.message)}</div>`;
    });
}

function renderBooking(slug) {
  const member = CONFIG.members.find((m) => m.slug === slug);
  if (!member) {
    app.innerHTML = `<div class="error">メンバーが見つかりません</div>`;
    return;
  }

  app.innerHTML = '<div class="loading">読み込み中…</div>';
  let selectedSlot = null;

  fetchAvailability([member.email])
    .then(({ slots, mockMode }) => {
      draw(slots, mockMode);

      function draw(slots, mockMode) {
        const grouped = groupSlotsByDate(slots);
        const slotsHtml =
          slots.length === 0
            ? '<div class="empty">該当する空き時間がありません</div>'
            : grouped
                .map(
                  ([, daySlots]) => `
              <div>
                <div class="date-group-title">${formatSlotDate(daySlots[0].start)}</div>
                <table class="slot-table">
                  <thead><tr><th>開始</th><th>終了</th><th></th></tr></thead>
                  <tbody>
                    ${daySlots
                      .map((s) => {
                        const sel = selectedSlot?.start === s.start;
                        return `<tr>
                          <td>${formatSlotTime(s.start)}</td>
                          <td>${formatSlotTime(s.end)}</td>
                          <td><button type="button" class="btn ${sel ? 'btn-primary' : 'btn-outline'}" data-start="${s.start}" data-end="${s.end}">${sel ? '選択中' : '選択'}</button></td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
                )
                .join('');

        const formHtml = selectedSlot
          ? `
          <div class="card">
            <h2>予約情報の入力</h2>
            <p class="sub-text">${formatSlotDate(selectedSlot.start)} ${formatSlotTime(selectedSlot.start)} 〜 ${formatSlotTime(selectedSlot.end)}</p>
            <form id="book-form">
              <div class="form-group">
                <label>お名前 *</label>
                <input name="guestName" required placeholder="山田 太郎" />
              </div>
              <div class="form-group">
                <label>メールアドレス *</label>
                <input name="guestEmail" type="email" required placeholder="taro@example.com" />
              </div>
              <div class="form-group">
                <label>件名</label>
                <input name="subject" placeholder="打ち合わせの目的" />
              </div>
              <div class="form-group">
                <label>メッセージ</label>
                <textarea name="message" placeholder="ご用件をご記入ください"></textarea>
              </div>
              <button type="submit" class="btn btn-primary">Googleカレンダーで予約する</button>
            </form>
          </div>`
          : '';

        app.innerHTML = `
          <a href="#/" class="back-link">← トップに戻る</a>
          <div class="card">
            <h2>${esc(member.name)} との打ち合わせ${mockMode ? '<span class="badge">デモ</span>' : ''}</h2>
            <p class="sub-text">${esc(member.role)} · ${esc(member.email)}</p>
          </div>
          <div class="card">
            <h2>空き時間を選択</h2>
            ${slotsHtml}
          </div>
          ${formHtml}`;

        app.querySelectorAll('button[data-start]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedSlot = { start: btn.dataset.start, end: btn.dataset.end };
            draw(slots, mockMode);
          });
        });

        const form = document.getElementById('book-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const guestName = fd.get('guestName');
            const guestEmail = fd.get('guestEmail');
            const subject = fd.get('subject');
            const message = fd.get('message');
            const title = subject
              ? `【打ち合わせ】${subject}（${guestName}様）`
              : `【打ち合わせ】${guestName}様`;
            const details = [
              `依頼者: ${guestName}`,
              `メール: ${guestEmail}`,
              message ? `\nメッセージ:\n${message}` : '',
              `\n担当: ${member.name}（${member.email}）`,
            ].join('\n');
            const url = buildCalendarUrl({
              title,
              start: selectedSlot.start,
              end: selectedSlot.end,
              memberEmail: member.email,
              guestEmail,
              details,
            });
            window.open(url, '_blank');
          });
        }
      }
    })
    .catch((e) => {
      app.innerHTML = `<a href="#/" class="back-link">← トップに戻る</a><div class="error">${esc(e.message)}</div>`;
    });
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function route() {
  const hash = location.hash.slice(1) || '/';
  const bookMatch = hash.match(/^\/book\/([^/]+)$/);
  if (bookMatch) renderBooking(bookMatch[1]);
  else renderHome();
}

window.addEventListener('hashchange', route);
route();
