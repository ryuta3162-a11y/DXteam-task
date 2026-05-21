/**
 * DX??? ?????? ? Google Apps Script
 * ????: script.google.com ???????????????
 */

var TEAM = {
  timezone: 'Asia/Tokyo',
  tzOffset: '+09:00',
  businessHours: { start: '09:00', end: '18:00', weekdays: [1, 2, 3, 4, 5] },
  slotDurationMinutes: 30,
  lookaheadDays: 14,
  members: [
    { name: '????', email: 'h-kasahara@okamoto-group.co.jp' },
    { name: '????', email: 't-goto@okamoto-group.co.jp' },
    { name: '????', email: 'k-hatsugai@okamoto-group.co.jp' },
    { name: '????', email: 'masaki-watanabe@okamoto-group.co.jp' },
    { name: '????', email: 'r-kusaka@okamoto-group.co.jp' },
  ],
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('DX??? ??????')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getTeamAvailability() {
  var rangeStart = new Date();
  rangeStart.setHours(0, 0, 0, 0);
  var rangeEnd = new Date(rangeStart);
  rangeEnd.setDate(rangeEnd.getDate() + TEAM.lookaheadDays);
  rangeEnd.setHours(23, 59, 59, 999);

  var emails = TEAM.members.map(function (m) { return m.email; });
  var freebusyResult = fetchFreeBusy(emails, rangeStart, rangeEnd);
  var busyByEmail = freebusyResult.busyByEmail;
  var accessWarnings = freebusyResult.accessWarnings;

  var slots = findTeamAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd);
  var memberSchedules = TEAM.members.map(function (m) {
    return fetchMemberSchedule(m, rangeStart, rangeEnd);
  });

  return {
    members: TEAM.members,
    slots: slots,
    slotCount: slots.length,
    memberSchedules: memberSchedules,
    accessWarnings: accessWarnings,
    config: {
      lookaheadDays: TEAM.lookaheadDays,
      businessHours: TEAM.businessHours,
      slotDurationMinutes: TEAM.slotDurationMinutes,
    },
  };
}

function fetchFreeBusy(emails, rangeStart, rangeEnd) {
  var response = Calendar.Freebusy.query({
    timeMin: rangeStart.toISOString(),
    timeMax: rangeEnd.toISOString(),
    timeZone: TEAM.timezone,
    items: emails.map(function (email) { return { id: email }; }),
  });

  var busyByEmail = {};
  var accessWarnings = [];

  emails.forEach(function (email) {
    var cal = response.calendars[email];
    if (!cal) {
      accessWarnings.push({ email: email, reason: '??????????????????' });
      busyByEmail[email] = [];
      return;
    }
    if (cal.errors && cal.errors.length) {
      accessWarnings.push({
        email: email,
        reason: cal.errors.map(function (e) { return e.reason || e.domain; }).join(', '),
      });
    }
    busyByEmail[email] = cal.busy || [];
  });

  return { busyByEmail: busyByEmail, accessWarnings: accessWarnings };
}

function fetchMemberSchedule(member, rangeStart, rangeEnd) {
  var out = {
    name: member.name,
    email: member.email,
    events: [],
    eventCount: 0,
    error: null,
    note: null,
  };

  try {
    var res = Calendar.Events.list(member.email, {
      timeMin: rangeStart.toISOString(),
      timeMax: rangeEnd.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      timeZone: TEAM.timezone,
      maxResults: 250,
    });

    var items = res.items || [];
    out.events = items.map(function (ev) {
      return {
        start: ev.start.dateTime || ev.start.date,
        end: ev.end.dateTime || ev.end.date,
        title: ev.summary || '(??????)',
        allDay: !ev.start.dateTime,
      };
    });
    out.eventCount = out.events.length;

    if (out.eventCount === 0) {
      out.note = '???0???????????????????????????';
    }
  } catch (e) {
    out.error = String(e.message || e);
    out.note = '??????????????' + member.name + ' ???????????????????????????';
  }

  return out;
}

function parseLocalDateTime(dateKey, timeStr) {
  return new Date(dateKey + 'T' + timeStr + ':00' + TEAM.tzOffset);
}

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

function findTeamAvailableSlots(busyByEmail, emails, rangeStart, rangeEnd) {
  var bh = TEAM.businessHours;
  var weekdays = bh.weekdays || [1, 2, 3, 4, 5];
  var slotMin = TEAM.slotDurationMinutes;
  var tz = TEAM.timezone;
  var busyUnion = unionBusy(busyByEmail, emails);
  var slots = [];
  var cursor = new Date(rangeStart);
  cursor.setHours(0, 0, 0, 0);

  while (cursor <= rangeEnd) {
    var isoWeekday = parseInt(Utilities.formatDate(cursor, tz, 'u'), 10);
    var jsDay = isoWeekday === 7 ? 0 : isoWeekday;

    if (weekdays.indexOf(jsDay) !== -1) {
      var dateKey = Utilities.formatDate(cursor, tz, 'yyyy-MM-dd');
      var winStart = parseLocalDateTime(dateKey, bh.start);
      var winEnd = parseLocalDateTime(dateKey, bh.end);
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
