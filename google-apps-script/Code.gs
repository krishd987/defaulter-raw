const SPREADSHEET_ID = '1buysoOq7M6JjDYsH4GmgtzPmEfH5yE-AfP9OaOoXS04';

const SHEET_MEMBERS = 'Members';
const SHEET_ATTENDANCE = 'Attendance';
const SHEET_MATRIX = 'Collective Matrix';
const SHEET_SETTINGS = 'Settings';

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function formatDateCell(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Kolkata';

  // 1. Members
  const members = [];
  const membersSheet = ss.getSheetByName(SHEET_MEMBERS);
  if (membersSheet && membersSheet.getLastRow() > 1) {
    const rows = membersSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const [id, name, category, role, depts, email] = rows[i];
      if (!id && !name) continue;
      members.push({
        id: String(id).trim(),
        name: String(name).trim(),
        category: String(category || 'Member').trim(),
        role: String(role || '').trim(),
        departments: String(depts || '')
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
        email: String(email || '').trim(),
      });
    }
  }

  // 2. Attendance (only non-empty entries; missing = Absent)
  const records = {};
  const attSheet = ss.getSheetByName(SHEET_ATTENDANCE);
  if (attSheet && attSheet.getLastRow() > 1) {
    const rows = attSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const [rawDate, memberId, , status, notes] = rows[i];
      const dt = formatDateCell(rawDate, tz);
      const mid = String(memberId || '').trim();
      const st = String(status || '').trim();
      const nt = String(notes || '').trim();
      if (!dt || !mid || !st) continue;
      if (st === 'Absent' && !nt) continue;
      if (!records[dt]) records[dt] = {};
      records[dt][mid] = { status: st, notes: nt };
    }
  }

  // 3. Settings
  const settings = {};
  const settingsSheet = ss.getSheetByName(SHEET_SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() > 1) {
    const rows = settingsSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const [k, v] = rows[i];
      if (!k) continue;
      if (v instanceof Date) {
        settings[String(k).trim()] = Utilities.formatDate(v, tz, 'HH:mm');
      } else {
        settings[String(k).trim()] = String(v ?? '').trim();
      }
    }
  }

  return jsonResponse({
    ok: true,
    members,
    records,
    settings,
    updatedAt: Date.now(),
  });
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents || '{}');
  const members = Array.isArray(payload.members) ? payload.members : [];
  const rawRecords = payload.records || {};
  const settings = payload.settings || {};

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const memberNameById = {};
  members.forEach((m) => {
    memberNameById[m.id] = m.name;
  });

  // 1. Write Members
  const membersSheet = getOrCreateSheet(ss, SHEET_MEMBERS);
  membersSheet.clearContents();
  const memberRows = [['ID', 'Name', 'Category', 'Role', 'Departments', 'Email']];
  for (const m of members) {
    memberRows.push([
      m.id || '',
      m.name || '',
      m.category || '',
      m.role || '',
      Array.isArray(m.departments) ? m.departments.join(', ') : '',
      m.email || '',
    ]);
  }
  membersSheet.getRange(1, 1, memberRows.length, 6).setValues(memberRows);
  membersSheet.getRange(1, 1, 1, 6).setFontWeight('bold');

  // 2. Write Attendance (omit { status: 'Absent', notes: '' })
  const attSheet = getOrCreateSheet(ss, SHEET_ATTENDANCE);
  attSheet.clearContents();
  const attRows = [['Date', 'Member ID', 'Member Name', 'Status', 'Notes']];
  const sortedDates = Object.keys(rawRecords).sort();
  for (const dt of sortedDates) {
    const dayMap = rawRecords[dt] || {};
    for (const mid of Object.keys(dayMap)) {
      const entry = dayMap[mid];
      if (!entry) continue;
      const st = entry.status || 'Absent';
      const nt = (entry.notes || '').trim();
      if (st === 'Absent' && !nt) continue;
      attRows.push([dt, mid, memberNameById[mid] || '', st, nt]);
    }
  }
  attSheet.getRange(1, 1, attRows.length, 5).setNumberFormat('@').setValues(attRows);
  attSheet.getRange(1, 1, 1, 5).setFontWeight('bold');

  // 3. Write Collective Matrix (human-readable overview)
  const matrixSheet = getOrCreateSheet(ss, SHEET_MATRIX);
  matrixSheet.clearContents();
  const activeDates = sortedDates.filter((dt) => {
    const dayMap = rawRecords[dt] || {};
    return Object.values(dayMap).some(
      (entry) => entry && (entry.status !== 'Absent' || (entry.notes || '').trim() !== '')
    );
  });
  const matrixHeader = ['Member Name', 'Category', 'Role', ...activeDates];
  const sortedMembers = [...members].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );
  const matrixRows = [matrixHeader];
  for (const m of sortedMembers) {
    const row = [m.name || '', m.category || '', m.role || ''];
    for (const dt of activeDates) {
      const entry = rawRecords[dt]?.[m.id];
      row.push(entry?.status || 'Absent');
    }
    matrixRows.push(row);
  }
  matrixSheet
    .getRange(1, 1, matrixRows.length, matrixHeader.length)
    .setNumberFormat('@')
    .setValues(matrixRows);
  matrixSheet.getRange(1, 1, 1, matrixHeader.length).setFontWeight('bold');

  // 4. Write Settings
  const settingsSheet = getOrCreateSheet(ss, SHEET_SETTINGS);
  settingsSheet.clearContents();
  const settingsRows = [['Key', 'Value']];
  for (const k of Object.keys(settings)) {
    settingsRows.push([k, String(settings[k] ?? '')]);
  }
  settingsSheet.getRange(1, 1, settingsRows.length, 2).setNumberFormat('@').setValues(settingsRows);
  settingsSheet.getRange(1, 1, 1, 2).setFontWeight('bold');

  return jsonResponse({ ok: true, count: attRows.length - 1 });
}
