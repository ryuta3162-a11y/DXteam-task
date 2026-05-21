/**
 * DX??? MT?????????
 * - DX???5?: TEAM.dxTeam??????
 * - ????: ????????????????????
 * ????: ?????? = ????????????
 */

var TEAM = {
  timezone: 'Asia/Tokyo',
  tzOffset: '+09:00',
  businessHours: { start: '09:00', end: '18:00', weekdays: [1, 2, 3, 4, 5] },
  minFreeMinutes: 60,
  meetingMinutes: 60,
  dxTeam: [
    { name: '\u7b20\u539f\u82f1\u6a39', email: 'h-kasahara@okamoto-group.co.jp' },
    { name: '\u5f8c\u85e4\u667a\u54c9', email: 't-goto@okamoto-group.co.jp' },
    { name: '\u521d\u8c37\u548c\u5e06', email: 'k-hatsugai@okamoto-group.co.jp' },
    { name: '\u6e21\u8fba\u5c06\u6a39', email: 'masaki-watanabe@okamoto-group.co.jp' },
    { name: '\u65e5\u4e0b\u7adc\u592a', email: 'r-kusaka@okamoto-group.co.jp' },
  ],
  patterns: [
    {
      id: 'dxall',
      label: 'DX\u30c1\u30fc\u30e0\u5168\u54e1',
      memberEmails: [
        'h-kasahara@okamoto-group.co.jp',
        't-goto@okamoto-group.co.jp',
        'k-hatsugai@okamoto-group.co.jp',
        'masaki-watanabe@okamoto-group.co.jp',
        'r-kusaka@okamoto-group.co.jp',
      ],
      extraEmails: [],
    },
    {
      id: 'tf3',
      label: '3\u540d\uff08\u7b20\u539f\u30fb\u5f8c\u85e4\u30fb\u65e5\u4e0b\uff09',
      memberEmails: [
        'h-kasahara@okamoto-group.co.jp',
        't-goto@okamoto-group.co.jp',
        'r-kusaka@okamoto-group.co.jp',
      ],
      extraEmails: [],
    },
    {
      id: 'tf2',
      label: '2\u540d\uff08\u7b20\u539f\u30fb\u65e5\u4e0b\uff09',
      memberEmails: [
        'h-kasahara@okamoto-group.co.jp',
        'r-kusaka@okamoto-group.co.jp',
      ],
      extraEmails: [],
    },
  ],
};

/** ????????????????ID */
var MEMBER_SHEET_ID = '11t29ItUPnHTYu2FW1LLFvfDcJn_D77jCygbYLPb4eeM';
/** ?????????????? Unicode ??? */
var MEMBER_SHEET_NAME = '\u30e1\u30f3\u30d0\u30fc';
var FREEBUSY_CHUNK_SIZE = 50;
var STAFF_UNDECIDED_CHECK_MAX = 30;

/**
 * ??????: GAS????????????????? ?? ? ????????????
 */
function authorizeScopes() {
  SpreadsheetApp.openById(MEMBER_SHEET_ID).getSheetByName(MEMBER_SHEET_NAME);
  Calendar.Freebusy.query({
    timeMin: new Date().toISOString(),
    timeMax: new Date(Date.now() + 3600000).toISOString(),
    timeZone: TEAM.timezone,
    items: [{ id: 'primary' }],
  });
  return 'OK: \u30ab\u30ec\u30f3\u30c0\u30fc\u3068\u30b9\u30d7\u30ec\u30c3\u30c9\u30b7\u30fc\u30c8\u306e\u6a29\u9650\u3092\u78ba\u8a8d\u3057\u307e\u3057\u305f';
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('DX\u30c1\u30fc\u30e0\u3000\u30b9\u30b1\u30b8\u30e5\u30fc\u30eb\u753b\u9762')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function dedupeEmails_(emails) {
  var seen = {};
  var out = [];
  (emails || []).forEach(function (e) {
    var n = normalizeEmail_(e);
    if (!n || seen[n]) return;
    seen[n] = true;
    out.push(n);
  });
  return out;
}

function sortMembersJa_(members) {
  return members.slice().sort(function (a, b) {
    return String(a.name).localeCompare(String(b.name), 'ja');
  });
}

function getDxTeam_() {
  return sortMembersJa_(TEAM.dxTeam);
}

function formatStaffError_(e) {
  var msg = String((e && e.message) || e);
  if (msg.indexOf('spreadsheets') >= 0 || msg.indexOf('SpreadsheetApp') >= 0) {
    return '\u30b9\u30d7\u30ec\u30c3\u30c9\u30b7\u30fc\u30c8\u306e\u95b2\u89a7\u6a29\u9650\u304c\u3042\u308a\u307e\u305b\u3093\u3002GAS\u30a8\u30c7\u30a3\u30bf\u3067 authorizeScopes \u30921\u56de\u5b9f\u884c\u3057\u3001' +
      '\u627f\u8a8d\u753b\u9762\u3067\u300c\u30b9\u30d7\u30ec\u30c3\u30c9\u30b7\u30fc\u30c8\u300d\u3092\u8a31\u53ef\u3057\u3066\u304f\u3060\u3055\u3044\u3002\u305d\u306e\u5f8c\u30a6\u30a7\u30d6\u30a2\u30d7\u30ea\u3092\u958b\u304d\u76f4\u3057\u3066\u304f\u3060\u3055\u3044\u3002';
  }
  return '\u30e1\u30f3\u30d0\u30fc\u30b7\u30fc\u30c8\u306e\u8aad\u307f\u8fbc\u307f\u306b\u5931\u6557: ' + msg;
}

function loadStaffFromSpreadsheet_(spreadsheetId, sheetName) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var sheet = ss.getSheetByName(sheetName) || ss.getSheets()[0];
  if (!sheet) throw new Error('\u30b7\u30fc\u30c8\u304c\u898b\u3064\u304b\u308a\u307e\u305b\u3093: ' + sheetName);
  var values = sheet.getDataRange().getValues();
  var staff = [];
  var dxEmails = {};
  getDxTeam_().forEach(function (m) {
    dxEmails[normalizeEmail_(m.email)] = true;
  });
  for (var r = 1; r < values.length; r++) {
    var name = String(values[r][0] || '').trim();
    var email = normalizeEmail_(values[r][1]);
    if (!email || email.indexOf('@') < 0) continue;
    if (dxEmails[email]) continue;
    if (!name) name = email;
    staff.push({ name: name, email: email });
  }
  return sortMembersJa_(staff);
}

function getStaff_() {
  if (!MEMBER_SHEET_ID) return [];
  try {
    return loadStaffFromSpreadsheet_(MEMBER_SHEET_ID, MEMBER_SHEET_NAME);
  } catch (e) {
    Logger.log('getStaff_: ' + e);
    throw new Error(formatStaffError_(e));
  }
}

function parseRequest_(payload) {
  if (!payload) return { extraEmails: [] };
  try {
    var obj = typeof payload === 'string' ? JSON.parse(payload) : payload;
    return { extraEmails: dedupeEmails_(obj.extraEmails || []) };
  } catch (e) {
    return { extraEmails: [] };
  }
}

function getViewerEmail_() {
  try {
    var email = Session.getActiveUser().getEmail();
    if (email) return normalizeEmail_(email);
    email = Session.getEffectiveUser().getEmail();
    return email ? normalizeEmail_(email) : '';
  } catch (e) {
    return '';
  }
}

function getAvailabilityRange_() {
  var rangeStart = new Date();
  rangeStart.setHours(0, 0, 0, 0);
  var y = rangeStart.getFullYear();
  var m = rangeStart.getMonth();
  var rangeEnd = new Date(y, m + 2, 0, 23, 59, 59, 999);
  var tz = TEAM.timezone;
  var label = Utilities.formatDate(rangeStart, tz, 'yyyy/M/d') + ' \u301c ' +
    Utilities.formatDate(rangeEnd, tz, 'yyyy/M/d') + '\uff08\u7fcc\u6708\u672b\u307e\u3067\uff09';
  return { start: rangeStart, end: rangeEnd, label: label };
}

function findPerson_(email, dxTeam, staff) {
  var n = normalizeEmail_(email);
  var i;
  for (i = 0; i < dxTeam.length; i++) {
    if (normalizeEmail_(dxTeam[i].email) === n) return dxTeam[i];
  }
  for (i = 0; i < staff.length; i++) {
    if (normalizeEmail_(staff[i].email) === n) return staff[i];
  }
  return null;
}

function isDxEmail_(email, dxTeam) {
  var n = normalizeEmail_(email);
  return dxTeam.some(function (m) {
    return normalizeEmail_(m.email) === n;
  });
}

function fetchMemberMeta_(member, rangeStart, rangeEnd) {
  var out = { name: member.name, email: normalizeEmail_(member.email), status: 'ok', error: null };
  try {
    var res = Calendar.Events.list(out.email, {
      timeMin: rangeStart.toISOString(),
      timeMax: rangeEnd.toISOString(),
      singleEvents: true,
      maxResults: 1,
    });
    if ((res.items || []).length === 0) {
      var res2 = Calendar.Events.list(out.email, {
        timeMin: rangeStart.toISOString(),
        timeMax: rangeEnd.toISOString(),
        singleEvents: true,
        maxResults: 250,
      });
      if ((res2.items || []).length === 0) out.status = 'undecided';
    }
  } catch (e) {
    out.error = String(e.message || e);
    out.status = 'undecided';
  }
  return out;
}

function buildMetaByEmail_(dxTeam, staff, rangeStart, rangeEnd) {
  var metaByEmail = {};
  dxTeam.forEach(function (m) {
    var email = normalizeEmail_(m.email);
    metaByEmail[email] = fetchMemberMeta_(m, rangeStart, rangeEnd);
  });
  var heavyStaff = staff.length > STAFF_UNDECIDED_CHECK_MAX;
  staff.forEach(function (m) {
    var email = normalizeEmail_(m.email);
    metaByEmail[email] = heavyStaff
      ? { name: m.name, email: email, status: 'ok', error: null }
      : fetchMemberMeta_(m, rangeStart, rangeEnd);
  });
  return metaByEmail;
}

function applyUndecidedBusy_(busyByEmail, metaByEmail, dxTeam, staff) {
  var undecided = [];
  var block = {
    start: busyByEmail._rangeStart || '',
    end: busyByEmail._rangeEnd || '',
  };
  function checkList(list) {
    list.forEach(function (m) {
      var email = normalizeEmail_(m.email);
      var meta = metaByEmail[email];
      if (meta && meta.status === 'undecided') {
        undecided.push({ name: meta.name, email: email });
        busyByEmail[email] = (busyByEmail[email] || []).concat([{
          start: block.start,
          end: block.end,
        }]);
      }
    });
  }
  checkList(dxTeam);
  checkList(staff);
  return undecided;
}

function fetchFreeBusyChunk_(emails, rangeStart, rangeEnd) {
  var response = Calendar.Freebusy.query({
    timeMin: rangeStart.toISOString(),
    timeMax: rangeEnd.toISOString(),
    timeZone: TEAM.timezone,
    items: emails.map(function (email) { return { id: email }; }),
  });
  var busyByEmail = {};
  var accessWarnings = [];
  var blockAll = {
    start: rangeStart.toISOString(),
    end: rangeEnd.toISOString(),
  };
  emails.forEach(function (email) {
    var cal = response.calendars[email];
    if (!cal) {
      accessWarnings.push({
        email: email,
        name: email,
        reason: '\u30ab\u30ec\u30f3\u30c0\u30fc\u306b\u30a2\u30af\u30bb\u30b9\u3067\u304d\u307e\u305b\u3093',
      });
      busyByEmail[email] = [blockAll];
      return;
    }
    if (cal.errors && cal.errors.length) {
      accessWarnings.push({
        email: email,
        name: email,
        reason: cal.errors.map(function (err) { return err.reason || err.domain; }).join(', '),
      });
      busyByEmail[email] = [blockAll];
      return;
    }
    busyByEmail[email] = cal.busy || [];
  });
  return { busyByEmail: busyByEmail, accessWarnings: accessWarnings };
}

function fetchFreeBusy_(emails, rangeStart, rangeEnd) {
  if (!emails.length) return { busyByEmail: {}, accessWarnings: [] };
  var busyByEmail = {};
  var accessWarnings = [];
  for (var i = 0; i < emails.length; i += FREEBUSY_CHUNK_SIZE) {
    var chunk = emails.slice(i, i + FREEBUSY_CHUNK_SIZE);
    var part = fetchFreeBusyChunk_(chunk, rangeStart, rangeEnd);
    Object.keys(part.busyByEmail).forEach(function (k) {
      busyByEmail[k] = part.busyByEmail[k];
    });
    accessWarnings = accessWarnings.concat(part.accessWarnings);
  }
  busyByEmail._rangeStart = rangeStart.toISOString();
  busyByEmail._rangeEnd = rangeEnd.toISOString();
  return { busyByEmail: busyByEmail, accessWarnings: accessWarnings };
}

function parseLocalDateTime_(dateKey, timeStr) {
  return new Date(dateKey + 'T' + timeStr + ':00' + TEAM.tzOffset);
}

function mergeIntervals_(intervals) {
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

function unionBusy_(busyByEmail, emails) {
  var all = [];
  emails.forEach(function (email) {
    (busyByEmail[email] || []).forEach(function (p) {
      all.push({ start: new Date(p.start), end: new Date(p.end) });
    });
  });
  return mergeIntervals_(all);
}

function pushFreeRange_(ranges, start, end, minMin, dateKey) {
  var durMin = Math.round((end.getTime() - start.getTime()) / 60000);
  if (durMin < minMin) return;
  ranges.push({
    start: start.toISOString(),
    end: end.toISOString(),
    durationMinutes: durMin,
    dateKey: dateKey,
  });
}

function findFreeRanges_(busyByEmail, emails, rangeStart, rangeEnd) {
  var bh = TEAM.businessHours;
  var weekdays = bh.weekdays || [1, 2, 3, 4, 5];
  var minMin = TEAM.minFreeMinutes || 60;
  var tz = TEAM.timezone;
  var busyUnion = unionBusy_(busyByEmail, emails);
  var ranges = [];
  var cursor = new Date(rangeStart);
  cursor.setHours(0, 0, 0, 0);
  while (cursor <= rangeEnd) {
    var isoWeekday = parseInt(Utilities.formatDate(cursor, tz, 'u'), 10);
    var jsDay = isoWeekday === 7 ? 0 : isoWeekday;
    if (weekdays.indexOf(jsDay) !== -1) {
      var dateKey = Utilities.formatDate(cursor, tz, 'yyyy-MM-dd');
      var winStart = parseLocalDateTime_(dateKey, bh.start);
      var winEnd = parseLocalDateTime_(dateKey, bh.end);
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
          if (bs > ptr) pushFreeRange_(ranges, ptr, bs, minMin, dateKey);
          if (be > ptr) ptr = be;
        });
        if (ptr < effEnd) pushFreeRange_(ranges, ptr, effEnd, minMin, dateKey);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return ranges;
}

function buildHourStartOptions_(rangeStartIso, rangeEndIso, meetingMin) {
  var meetingMs = meetingMin * 60000;
  var rangeStart = new Date(rangeStartIso);
  var rangeEnd = new Date(rangeEndIso);
  var options = [];
  var s = new Date(rangeStart);
  if (s.getMinutes() !== 0 || s.getSeconds() !== 0 || s.getMilliseconds() !== 0) {
    s.setMinutes(0, 0, 0);
    s.setHours(s.getHours() + 1);
  } else {
    s.setSeconds(0, 0);
  }
  while (s.getTime() + meetingMs <= rangeEnd.getTime()) {
    var e = new Date(s.getTime() + meetingMs);
    options.push({
      label: Utilities.formatDate(s, TEAM.timezone, 'HH:mm'),
      start: s.toISOString(),
      end: e.toISOString(),
    });
    s.setHours(s.getHours() + 1);
  }
  return options;
}

function buildWindowsFromRanges_(ranges, meetingMin) {
  return ranges.map(function (r) {
    return {
      dateKey: r.dateKey,
      start: r.start,
      end: r.end,
      durationMinutes: r.durationMinutes,
      hourStarts: buildHourStartOptions_(r.start, r.end, meetingMin),
    };
  });
}

function buildPersonAvailability_(email, busyByEmail, metaByEmail, rangeStart, rangeEnd, dxTeam, staff) {
  var n = normalizeEmail_(email);
  var meta = metaByEmail[n];
  var person = findPerson_(n, dxTeam, staff);
  var singleBusy = {};
  singleBusy[n] = busyByEmail[n] || [];
  if (meta && meta.status === 'undecided') {
    singleBusy[n] = singleBusy[n].concat([{
      start: rangeStart.toISOString(),
      end: rangeEnd.toISOString(),
    }]);
  }
  return {
    email: n,
    name: person ? person.name : n,
    status: meta ? meta.status : 'guest',
    role: isDxEmail_(n, dxTeam) ? 'dx' : 'staff',
    windows: buildWindowsFromRanges_(
      findFreeRanges_(singleBusy, [n], rangeStart, rangeEnd),
      TEAM.meetingMinutes
    ),
  };
}

/**
 * @param {string|Object} [payload] JSON: { extraEmails: [] }
 */
function getTeamAvailability(payload) {
  var req = parseRequest_(payload);
  var extraEmails = req.extraEmails;
  var range = getAvailabilityRange_();
  var rangeStart = range.start;
  var rangeEnd = range.end;

  var dxTeam = getDxTeam_();
  var staff = getStaff_();
  var dxEmails = dxTeam.map(function (m) { return m.email; });

  var viewerEmail = getViewerEmail_();
  var queryEmails = dedupeEmails_(
    dxEmails
      .concat(staff.map(function (m) { return m.email; }))
      .concat(extraEmails)
  );
  if (viewerEmail && queryEmails.indexOf(viewerEmail) === -1) {
    queryEmails.push(viewerEmail);
  }

  var metaByEmail = buildMetaByEmail_(dxTeam, staff, rangeStart, rangeEnd);
  var freebusyResult = fetchFreeBusy_(queryEmails, rangeStart, rangeEnd);
  var busyByEmail = freebusyResult.busyByEmail;
  var accessWarnings = freebusyResult.accessWarnings;
  var undecidedMembers = applyUndecidedBusy_(busyByEmail, metaByEmail, dxTeam, staff);

  var teamWindows = buildWindowsFromRanges_(
    findFreeRanges_(busyByEmail, dxEmails, rangeStart, rangeEnd),
    TEAM.meetingMinutes
  );

  var dxAvailability = dxTeam.map(function (m) {
    return buildPersonAvailability_(m.email, busyByEmail, metaByEmail, rangeStart, rangeEnd, dxTeam, staff);
  });

  var staffAvailability = staff.map(function (m) {
    return buildPersonAvailability_(m.email, busyByEmail, metaByEmail, rangeStart, rangeEnd, dxTeam, staff);
  });

  var guestEmails = dedupeEmails_(
    extraEmails.concat(viewerEmail ? [viewerEmail] : [])
  ).filter(function (e) {
    return !isDxEmail_(e, dxTeam) && !staff.some(function (s) {
      return normalizeEmail_(s.email) === e;
    });
  });

  var guestAvailability = guestEmails.map(function (email) {
    return buildPersonAvailability_(email, busyByEmail, metaByEmail, rangeStart, rangeEnd, dxTeam, staff);
  });

  var viewerPerson = viewerEmail ? findPerson_(viewerEmail, dxTeam, staff) : null;
  var viewerWindows = [];
  if (viewerEmail) {
    viewerWindows = buildPersonAvailability_(
      viewerEmail, busyByEmail, metaByEmail, rangeStart, rangeEnd, dxTeam, staff
    ).windows;
  }

  var viewerWithTeamWindows = [];
  if (viewerEmail && dxEmails.length) {
    viewerWithTeamWindows = buildWindowsFromRanges_(
      findFreeRanges_(busyByEmail, dedupeEmails_(dxEmails.concat([viewerEmail])), rangeStart, rangeEnd),
      TEAM.meetingMinutes
    );
  }

  return {
    dxTeam: dxTeam,
    staff: staff,
    staffCount: staff.length,
    teamWindows: teamWindows,
    dxAvailability: dxAvailability,
    staffAvailability: staffAvailability,
    guestAvailability: guestAvailability,
    undecidedMembers: undecidedMembers,
    accessWarnings: accessWarnings,
    patterns: TEAM.patterns,
    viewer: {
      email: viewerEmail || null,
      name: viewerPerson ? viewerPerson.name : (viewerEmail || ''),
      inDxTeam: viewerEmail ? isDxEmail_(viewerEmail, dxTeam) : false,
      windows: viewerWindows,
      withTeamWindows: viewerWithTeamWindows,
      active: !!viewerEmail,
    },
    config: {
      rangeLabel: range.label,
      businessHours: TEAM.businessHours,
      meetingMinutes: TEAM.meetingMinutes,
    },
  };
}
