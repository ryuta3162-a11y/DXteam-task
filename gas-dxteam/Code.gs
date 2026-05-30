/**
 * DXチーム 週次MT予約（毎週木曜 17:00〜18:00）
 * - 枠の空き判定は予約台帳のみ（他メンバーのカレンダーは照合しない）
 * - 予約時に予約者カレンダーへイベント作成＋台帳記録
 * デプロイ: 実行ユーザー = アクセスしているユーザー
 */

var TEAM = {
  timezone: 'Asia/Tokyo',
  tzOffset: '+09:00',
  businessHours: { start: '17:00', end: '18:00', weekdays: [4] },
  meetingMinutes: 60,
  defaultTitle: '\u3010DX\u30c1\u30fc\u30e0\u3011\u6253\u5408\u305b',
  dxTeam: [
    { name: '\u521d\u8c37\u548c\u5e06', email: 'k-hatsugai@okamoto-group.co.jp', role: 'leader' },
    { name: '\u7b20\u539f\u82f1\u6a39', email: 'h-kasahara@okamoto-group.co.jp', role: 'subleader' },
    { name: '\u5f8c\u85e4\u667a\u54c9', email: 't-goto@okamoto-group.co.jp', role: 'member' },
    { name: '\u65e5\u4e0b\u7adc\u592a', email: 'r-kusaka@okamoto-group.co.jp', role: 'member' },
    { name: '\u6e21\u908a\u5c06\u6a39', email: 'masaki-watanabe@okamoto-group.co.jp', role: 'member' },
  ],
};

/** 予約台帳（空の場合は初回 createBooking/getTeamAvailability で自動作成） */
var BOOKING_SPREADSHEET_ID = '';
var BOOKING_SHEET_NAME = '\u4e88\u7d04';
/** メンバー台帳（A:名前 / B:メール / C:チーム） */
// ここに「メンバー」シートが入っているスプレッドシートIDを入れる（URLの /d/{ここ}/edit）
// 例: var MEMBER_SPREADSHEET_ID = '1AbCdeFg...';
var MEMBER_SPREADSHEET_ID = '11t29ItUPnHTYu2FW1LLFvfDcJn_D77jCygbYLPb4eeM';
var MEMBER_SHEET_NAME = '\u30e1\u30f3\u30d0\u30fc';
function authorizeScopes() {
  getBookingSpreadsheetId_();
  CalendarApp.getDefaultCalendar().getName();
  MailApp.getRemainingDailyQuota();
  return 'OK: \u30ab\u30ec\u30f3\u30c0\u30fc\u30fb\u4e88\u7d04\u53f0\u5e33\u30fb\u30e1\u30fc\u30eb\u9001\u4fe1\u306e\u6a29\u9650\u3092\u78ba\u8a8d\u3057\u307e\u3057\u305f';
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('DX\u30c1\u30fc\u30e0\u3000\u9031\u6b21MT\u4e88\u7d04')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function uniqueEmails_(list) {
  var seen = {};
  var out = [];
  (list || []).forEach(function (e) {
    var email = normalizeEmail_(e);
    if (!email || seen[email]) return;
    seen[email] = true;
    out.push(email);
  });
  return out;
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

function getViewerName_() {
  var email = getViewerEmail_();
  if (!email) return '';
  var m = TEAM.dxTeam.filter(function (x) {
    return normalizeEmail_(x.email) === email;
  })[0];
  return m ? m.name : email;
}

function getAvailabilityRange_() {
  var rangeStart = new Date();
  rangeStart.setHours(0, 0, 0, 0);
  var rangeEnd = new Date(rangeStart);
  rangeEnd.setMonth(rangeEnd.getMonth() + 2);
  rangeEnd.setHours(23, 59, 59, 999);
  var tz = TEAM.timezone;
  var label = Utilities.formatDate(rangeStart, tz, 'yyyy/M/d') + ' \u301c ' +
    Utilities.formatDate(rangeEnd, tz, 'yyyy/M/d') + '\uff082\u304b\u6708\u5148\u307e\u3067\uff09';
  return { start: rangeStart, end: rangeEnd, label: label };
}

function getBookingSpreadsheetId_() {
  var props = PropertiesService.getScriptProperties();
  var id = BOOKING_SPREADSHEET_ID || props.getProperty('BOOKING_SPREADSHEET_ID');
  if (id) return id;
  var ss = SpreadsheetApp.create('DX\u30c1\u30fc\u30e0_MT\u4e88\u7d04\u53f0\u5e33');
  id = ss.getId();
  props.setProperty('BOOKING_SPREADSHEET_ID', id);
  ensureBookingSheet_(ss);
  Logger.log('\u4e88\u7d04\u53f0\u5e33\u3092\u4f5c\u6210: ' + id);
  return id;
}

function ensureBookingSheet_(ss) {
  var sheet = ss.getSheetByName(BOOKING_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(BOOKING_SHEET_NAME);
  }
  var header = [
    'booking_id', 'start', 'end', 'title', 'booker_email', 'booker_name',
    'member_emails', 'member_names', 'created_at',
    'requester_name', 'requester_email', 'requester_team', 'request_content', 'material_link', 'attachment_name',
    'event_id',
  ];
  if (sheet.getLastRow() < 1) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    sheet.setFrozenRows(1);
  } else {
    var current = sheet.getRange(1, 1, 1, header.length).getValues()[0];
    for (var i = 0; i < header.length; i++) {
      if (!current[i]) sheet.getRange(1, i + 1).setValue(header[i]);
    }
  }
  return sheet;
}

function getBookingSheet_() {
  var ss = SpreadsheetApp.openById(getBookingSpreadsheetId_());
  return ensureBookingSheet_(ss);
}

function getMemberSheet_() {
  var props = PropertiesService.getScriptProperties();
  var memberId = MEMBER_SPREADSHEET_ID || props.getProperty('MEMBER_SPREADSHEET_ID') || getBookingSpreadsheetId_();
  var ss = SpreadsheetApp.openById(memberId);
  var sheet = ss.getSheetByName(MEMBER_SHEET_NAME);
  if (!sheet) {
    throw new Error('\u30e1\u30f3\u30d0\u30fc\u30b7\u30fc\u30c8\u304c\u3042\u308a\u307e\u305b\u3093\u3002\u53c2\u7167\u4e2dSpreadsheetID: ' + memberId + ' / A:\u540d\u524d / B:\u30e1\u30fc\u30eb / C:\u30c1\u30fc\u30e0 \u3067\u300c' + MEMBER_SHEET_NAME + '\u300d\u30b7\u30fc\u30c8\u3092\u4f5c\u6210\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
  }
  return sheet;
}

function loadMemberDirectory_() {
  var sheet = getMemberSheet_();
  var values = sheet.getDataRange().getValues();
  var teams = [];
  var byTeam = {};
  var seen = {};
  for (var r = 1; r < values.length; r++) {
    var name = String(values[r][0] || '').trim();
    var email = normalizeEmail_(values[r][1]);
    var team = String(values[r][2] || '').trim();
    if (!name || !email || !team) continue;
    if (!byTeam[team]) {
      byTeam[team] = [];
      teams.push(team);
    }
    if (seen[email]) continue;
    seen[email] = true;
    byTeam[team].push({ name: name, email: email });
  }
  return { teams: teams, byTeam: byTeam };
}

function parseIsoDate_(iso) {
  return new Date(iso);
}

function rangesOverlap_(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

function loadBookings_(rangeStart, rangeEnd) {
  var sheet = getBookingSheet_();
  var values = sheet.getDataRange().getValues();
  var out = [];
  var rs = rangeStart.getTime();
  var re = rangeEnd.getTime();
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var startIso = String(row[1] || '').trim();
    var endIso = String(row[2] || '').trim();
    if (!startIso || !endIso) continue;
    var s = parseIsoDate_(startIso).getTime();
    var e = parseIsoDate_(endIso).getTime();
    if (e <= rs || s >= re) continue;
    out.push({
      id: String(row[0] || ''),
      start: startIso,
      end: endIso,
      title: String(row[3] || ''),
      bookerEmail: normalizeEmail_(row[4]),
      bookerName: String(row[5] || ''),
      memberEmails: String(row[6] || ''),
      memberNames: String(row[7] || ''),
      createdAt: String(row[8] || ''),
      requesterName: String(row[9] || ''),
      requesterEmail: normalizeEmail_(row[10]),
      requesterTeam: String(row[11] || ''),
      requestContent: String(row[12] || ''),
      materialLink: String(row[13] || ''),
      attachmentName: String(row[14] || ''),
      eventId: String(row[15] || ''),
    });
  }
  return out;
}

function hasBookingConflict_(startIso, endIso, excludeId) {
  var start = parseIsoDate_(startIso);
  var end = parseIsoDate_(endIso);
  var bookings = loadBookings_(start, end);
  for (var i = 0; i < bookings.length; i++) {
    var b = bookings[i];
    if (excludeId && b.id === excludeId) continue;
    if (rangesOverlap_(start.getTime(), end.getTime(),
        parseIsoDate_(b.start).getTime(), parseIsoDate_(b.end).getTime())) {
      return true;
    }
  }
  return false;
}

function escapeHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRequestHtmlEmail_(p) {
  var whenLabel = Utilities.formatDate(parseIsoDate_(p.startIso), TEAM.timezone, 'yyyy/MM/dd (E) HH:mm') +
    ' 〜 ' +
    Utilities.formatDate(parseIsoDate_(p.endIso), TEAM.timezone, 'HH:mm');
  return '' +
    '<div style="font-family:Arial,\'Noto Sans JP\',sans-serif;color:#202124;line-height:1.6;">' +
    '<h2 style="margin:0 0 12px;">MTの申請が' + escapeHtml_(p.requesterName) + 'から届きました。</h2>' +
    '<p style="margin:0 0 16px;">内容をご確認ください。</p>' +
    '<table style="border-collapse:collapse;width:100%;max-width:720px;">' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">依頼者の名前</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(p.requesterName) + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">依頼者メール</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(p.requesterEmail || '-') + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">チーム</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(p.requesterTeam || '-') + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">内容</th><td style="padding:8px;border:1px solid #dadce0;white-space:pre-wrap;">' + escapeHtml_(p.requestContent) + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">資料リンク</th><td style="padding:8px;border:1px solid #dadce0;">' + (p.materialLink ? '<a href="' + escapeHtml_(p.materialLink) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml_(p.materialLink) + '</a>' : '-') + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">資料</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(p.attachmentName || 'なし') + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">打合せ日時</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(whenLabel) + '</td></tr>' +
    '<tr><th style="text-align:left;padding:8px;border:1px solid #dadce0;background:#f8f9fa;">件名</th><td style="padding:8px;border:1px solid #dadce0;">' + escapeHtml_(p.title) + '</td></tr>' +
    '</table>' +
    '<p style="margin:16px 0 0;color:#5f6368;font-size:12px;">このメールはDXチーム依頼テンプレートから自動送信されています。</p>' +
    '</div>';
}

function getTeamAvailability() {
  var range = getAvailabilityRange_();
  var viewerEmail = getViewerEmail_();
  var bookings = loadBookings_(range.start, range.end);
  var memberDirectory = loadMemberDirectory_();
  var enrichedBookings = bookings.map(function (b) {
    b.canReschedule = !!viewerEmail && b.bookerEmail === viewerEmail;
    return b;
  });

  return {
    dxTeam: TEAM.dxTeam.map(function (m) {
      return { name: m.name, email: normalizeEmail_(m.email), role: m.role || 'member' };
    }),
    busyByEmail: {},
    bookings: enrichedBookings,
    accessWarnings: [],
    viewer: {
      email: viewerEmail || null,
      name: getViewerName_(),
      active: !!viewerEmail,
    },
    config: {
      rangeStart: range.start.toISOString(),
      rangeEnd: range.end.toISOString(),
      rangeLabel: range.label,
      businessHours: TEAM.businessHours,
      meetingMinutes: TEAM.meetingMinutes,
      timezone: TEAM.timezone,
      tzOffset: TEAM.tzOffset,
      defaultTitle: TEAM.defaultTitle,
      slotHint: '',
      teamCount: TEAM.dxTeam.length,
      memberDirectory: memberDirectory,
    },
  };
}

/**
 * 依頼を登録し、カレンダー招待とHTMLメール通知を送る
 * @param {string} payload JSON:
 * { start, end, title?, requesterName, requesterEmail?, requesterTeam, requestContent, materialLink?, attachment? }
 */
function reserveSlot(payload) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new Error('\u4e88\u7d04\u51e6\u7406\u4e2d\u3067\u3059\u3002\u3057\u3070\u3089\u304f\u3057\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
  }
  try {
    var req = typeof payload === 'string' ? JSON.parse(payload) : payload;
    var startIso = String(req.start || '').trim();
    var endIso = String(req.end || '').trim();
    var title = String(req.title || TEAM.defaultTitle).trim() || TEAM.defaultTitle;
    var requesterName = String(req.requesterName || '').trim();
    var requesterEmail = normalizeEmail_(req.requesterEmail || '');
    var requesterTeam = String(req.requesterTeam || '').trim();
    var requestContent = String(req.requestContent || '').trim();
    var materialLink = String(req.materialLink || '').trim();
    var inviteEmails = uniqueEmails_(req.inviteEmails || []);
    var inviteNames = req.inviteNames || [];
    var attachment = req.attachment || null;

    if (!startIso || !endIso) throw new Error('\u65e5\u6642\u304c\u6307\u5b9a\u3055\u308c\u3066\u3044\u307e\u305b\u3093\u3002');
    if (!requesterName) throw new Error('\u300c\u4f9d\u983c\u8005\u306e\u540d\u524d\u300d\u3092\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
    if (!requestContent) throw new Error('\u300c\u5185\u5bb9\u300d\u3092\u5165\u529b\u3057\u3066\u304f\u3060\u3055\u3044\u3002');

    var viewerEmail = getViewerEmail_();
    if (!viewerEmail) {
      throw new Error('\u30ed\u30b0\u30a4\u30f3\u60c5\u5831\u304c\u53d6\u308c\u307e\u305b\u3093\u3002\u30a6\u30a7\u30d6\u30a2\u30d7\u30ea\u306e\u5b9f\u884c\u30e6\u30fc\u30b6\u30fc\u3092\u300c\u30a2\u30af\u30bb\u30b9\u3057\u3066\u3044\u308b\u30e6\u30fc\u30b6\u30fc\u300d\u306b\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
    }
    if (!requesterEmail) requesterEmail = viewerEmail;

    if (hasBookingConflict_(startIso, endIso, null)) {
      throw new Error('\u3053\u306e\u6642\u9593\u306f\u65e2\u306b\u4e88\u7d04\u304c\u5165\u3063\u3066\u3044\u307e\u3059\uff082\u91cd\u4e88\u7d04\u9632\u6b62\uff09\u3002');
    }

    var memberDirectory = loadMemberDirectory_();
    var emailToName = {};
    memberDirectory.teams.forEach(function (teamName) {
      (memberDirectory.byTeam[teamName] || []).forEach(function (m) {
        emailToName[m.email] = m.name;
      });
    });
    var memberEmails = inviteEmails.length ? inviteEmails : TEAM.dxTeam.map(function (m) { return normalizeEmail_(m.email); });
    var memberNames = inviteNames.length ? inviteNames : memberEmails.map(function (e) { return emailToName[e] || e; });
    if (!memberEmails.length) throw new Error('\u62db\u5f85\u5148\u304c\u9078\u629e\u3055\u308c\u3066\u3044\u307e\u305b\u3093\u3002');
    var bookerName = getViewerName_();
    var attachmentBlob = null;
    var attachmentName = '';
    if (attachment && attachment.data) {
      attachmentName = String(attachment.name || 'request-attachment');
      var bytes = Utilities.base64Decode(String(attachment.data));
      attachmentBlob = Utilities.newBlob(
        bytes,
        String(attachment.mimeType || 'application/octet-stream'),
        attachmentName
      );
    }

    var eventDescription =
      '依頼者: ' + requesterName + '\n' +
      '依頼者メール: ' + (requesterEmail || '-') + '\n' +
      'チーム: ' + (requesterTeam || '-') + '\n' +
      '内容:\n' + requestContent + '\n' +
      '資料リンク: ' + (materialLink || 'なし') + '\n' +
      '資料: ' + (attachmentName || 'なし');
    var attendees = uniqueEmails_(memberEmails.concat([requesterEmail]));
    var cal = CalendarApp.getDefaultCalendar();
    var created = cal.createEvent(
      title,
      parseIsoDate_(startIso),
      parseIsoDate_(endIso),
      {
        description: eventDescription,
        guests: attendees.join(','),
        sendInvites: true,
      }
    );

    var bookingId = Utilities.getUuid();
    var sheet = getBookingSheet_();
    sheet.appendRow([
      bookingId,
      startIso,
      endIso,
      title,
      viewerEmail,
      bookerName,
      memberEmails.join(','),
      memberNames.join('\u30fb'),
      new Date().toISOString(),
      requesterName,
      requesterEmail,
      requesterTeam,
      requestContent,
      materialLink,
      attachmentName,
      created.getId(),
    ]);

    var subject = '【DXチーム】MTの申請が' + requesterName + 'から届きました';
    var htmlBody = buildRequestHtmlEmail_({
      requesterName: requesterName,
      requesterEmail: requesterEmail,
      requesterTeam: requesterTeam,
      requestContent: requestContent,
      materialLink: materialLink,
      attachmentName: attachmentName,
      startIso: startIso,
      endIso: endIso,
      title: title,
    });
    var textBody =
      'MTの申請が' + requesterName + 'から届きました。\n\n' +
      '依頼者の名前: ' + requesterName + '\n' +
      '依頼者メール: ' + (requesterEmail || '-') + '\n' +
      'チーム: ' + (requesterTeam || '-') + '\n' +
      '内容:\n' + requestContent + '\n\n' +
      '資料リンク: ' + (materialLink || 'なし') + '\n' +
      '資料: ' + (attachmentName || 'なし') + '\n' +
      '日時: ' + startIso + ' 〜 ' + endIso + '\n' +
      '件名: ' + title;
    var mailTo = uniqueEmails_(memberEmails.concat([requesterEmail, viewerEmail]));
    var mailOptions = {
      htmlBody: htmlBody,
      name: 'DXチーム依頼通知',
    };
    if (attachmentBlob) {
      mailOptions.attachments = [attachmentBlob];
    }
    MailApp.sendEmail(mailTo.join(','), subject, textBody, mailOptions);

    return {
      ok: true,
      booking: {
        id: bookingId,
        start: startIso,
        end: endIso,
        title: title,
        bookerEmail: viewerEmail,
        bookerName: bookerName,
        memberEmails: memberEmails.join(','),
        memberNames: memberNames.join('\u30fb'),
        eventId: created.getId(),
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 自分が申請した予約を解除して、取り直せる状態に戻す
 * @param {string} payload JSON: { bookingId }
 */
function cancelBookingForReschedule(payload) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new Error('\u51e6\u7406\u4e2d\u3067\u3059\u3002\u3057\u3070\u3089\u304f\u3057\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
  }
  try {
    var req = typeof payload === 'string' ? JSON.parse(payload) : payload;
    var bookingId = String(req.bookingId || '').trim();
    if (!bookingId) throw new Error('\u4e88\u7d04ID\u304c\u4e0d\u6b63\u3067\u3059\u3002');

    var viewerEmail = getViewerEmail_();
    if (!viewerEmail) {
      throw new Error('\u30ed\u30b0\u30a4\u30f3\u60c5\u5831\u304c\u53d6\u308c\u307e\u305b\u3093\u3002');
    }

    var sheet = getBookingSheet_();
    var values = sheet.getDataRange().getValues();
    var rowIndex = -1;
    var row = null;
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0] || '') === bookingId) {
        rowIndex = r + 1;
        row = values[r];
        break;
      }
    }
    if (rowIndex < 0 || !row) throw new Error('\u4e88\u7d04\u304c\u898b\u3064\u304b\u308a\u307e\u305b\u3093\u3002');

    var bookerEmail = normalizeEmail_(row[4]);
    if (bookerEmail !== viewerEmail) {
      throw new Error('\u3053\u306e\u4e88\u7d04\u306f\u7533\u8acb\u8005\u306e\u307f\u30ea\u30b9\u30b1\u3067\u304d\u307e\u3059\u3002');
    }

    var eventId = String(row[15] || '').trim();
    if (eventId) {
      try {
        var ev = CalendarApp.getEventById(eventId);
        if (ev) ev.deleteEvent();
      } catch (e) {
        // 予定削除に失敗しても台帳解除は継続
      }
    }

    sheet.deleteRow(rowIndex);
    return { ok: true, bookingId: bookingId };
  } finally {
    lock.releaseLock();
  }
}

/**
 * @param {string} payload JSON: { start, end, title, memberEmails[], memberNames[] }
 */
function createBooking(payload) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new Error('\u4e88\u7d04\u51e6\u7406\u4e2d\u3067\u3059\u3002\u3057\u3070\u3089\u304f\u3057\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
  }
  try {
    var req = typeof payload === 'string' ? JSON.parse(payload) : payload;
    var startIso = String(req.start || '').trim();
    var endIso = String(req.end || '').trim();
    var title = String(req.title || TEAM.defaultTitle).trim() || TEAM.defaultTitle;
    var memberEmails = (req.memberEmails || []).map(normalizeEmail_).filter(Boolean);
    var memberNames = req.memberNames || [];

    if (!startIso || !endIso) throw new Error('\u65e5\u6642\u304c\u6307\u5b9a\u3055\u308c\u3066\u3044\u307e\u305b\u3093\u3002');
    var requiredEmails = TEAM.dxTeam.map(function (m) { return normalizeEmail_(m.email); });
    var requiredNames = TEAM.dxTeam.map(function (m) { return m.name; });
    memberEmails = requiredEmails.slice();
    memberNames = requiredNames.slice();

    var viewerEmail = getViewerEmail_();
    if (!viewerEmail) {
      throw new Error('\u30ed\u30b0\u30a4\u30f3\u60c5\u5831\u304c\u53d6\u308c\u307e\u305b\u3093\u3002\u30a6\u30a7\u30d6\u30a2\u30d7\u30ea\u306e\u5b9f\u884c\u30e6\u30fc\u30b6\u30fc\u3092\u300c\u30a2\u30af\u30bb\u30b9\u3057\u3066\u3044\u308b\u30e6\u30fc\u30b6\u30fc\u300d\u306b\u3057\u3066\u304f\u3060\u3055\u3044\u3002');
    }

    if (hasBookingConflict_(startIso, endIso, null)) {
      throw new Error('\u3053\u306e\u6642\u9593\u306f\u65e2\u306b\u4e88\u7d04\u304c\u5165\u3063\u3066\u3044\u307e\u3059\uff082\u91cd\u4e88\u7d04\u9632\u6b62\uff09\u3002');
    }

    var attendees = memberEmails.slice();
    if (attendees.indexOf(viewerEmail) < 0) attendees.push(viewerEmail);

    var eventBody = {
      summary: title,
      description: 'DX\u30c1\u30fc\u30e0 MT\u4e88\u7d04\u30b5\u30a4\u30c8\u304b\u3089\u4f5c\u6210\n\u53c2\u52a0: ' + memberNames.join('\u30fb'),
      start: { dateTime: startIso, timeZone: TEAM.timezone },
      end: { dateTime: endIso, timeZone: TEAM.timezone },
      attendees: attendees.map(function (e) { return { email: e }; }),
      guestsCanModify: false,
    };

    var cal = CalendarApp.getDefaultCalendar();
    var created = cal.createEvent(
      title,
      parseIsoDate_(startIso),
      parseIsoDate_(endIso),
      {
        description: eventBody.description,
        guests: attendees.join(','),
        sendInvites: true,
      }
    );

    var bookerName = getViewerName_();
    var bookingId = Utilities.getUuid();
    var sheet = getBookingSheet_();
    sheet.appendRow([
      bookingId,
      startIso,
      endIso,
      title,
      viewerEmail,
      bookerName,
      memberEmails.join(','),
      memberNames.join('\u30fb'),
      new Date().toISOString(),
    ]);

    return {
      ok: true,
      booking: {
        id: bookingId,
        start: startIso,
        end: endIso,
        title: title,
        bookerEmail: viewerEmail,
        bookerName: bookerName,
        memberEmails: memberEmails.join(','),
        memberNames: memberNames.join('\u30fb'),
        eventId: created.getId(),
        htmlLink: created.getId(),
      },
    };
  } finally {
    lock.releaseLock();
  }
}
