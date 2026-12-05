import * as XLSX from 'xlsx';
import { AttendanceRecords, AttendanceStatus, Member } from '../types';

export function exportAttendanceToXlsx(
  members: Member[],
  records: AttendanceRecords,
  selectedDate: string
) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Selected Date (matching original Excel structure)
  const dayMap = records[selectedDate] || {};
  const dayRows = members.map((m) => {
    const entry = dayMap[m.id];
    const status = entry?.status || 'Absent';
    return {
      'Member Name': m.name,
      Category: m.category,
      Role: m.role,
      Department: m.departments.join(', '),
      Email: m.email,
      Date: selectedDate,
      'Before 10:30': status === 'On Time' ? 1 : 0,
      'After 10:30': status === 'Late' ? 1 : 0,
      Status: entry ? status : 'Unmarked',
      Notes: entry?.notes || '',
    };
  });
  const wsDay = XLSX.utils.json_to_sheet(dayRows);
  XLSX.utils.book_append_sheet(wb, wsDay, `Day ${selectedDate}`);

  // Sheet 2: All Tracked Dates Log
  const allRows: Record<string, string | number>[] = [];
  const sortedDates = Object.keys(records).sort();
  for (const dt of sortedDates) {
    const map = records[dt] || {};
    for (const m of members) {
      const entry = map[m.id];
      if (!entry) continue;
      allRows.push({
        Date: dt,
        'Member Name': m.name,
        Category: m.category,
        Role: m.role,
        Department: m.departments.join(', '),
        'Before 10:30': entry.status === 'On Time' ? 1 : 0,
        'After 10:30': entry.status === 'Late' ? 1 : 0,
        Status: entry.status,
        Notes: entry.notes || '',
      });
    }
  }
  if (allRows.length > 0) {
    const wsAll = XLSX.utils.json_to_sheet(allRows);
    XLSX.utils.book_append_sheet(wb, wsAll, 'All Tracked Dates');
  }

  XLSX.writeFile(wb, `RAW_Attendance_${selectedDate}.xlsx`);
}

export async function parseUploadedXlsx(
  file: File,
  existingMembers: Member[]
): Promise<{ members: Member[]; records: AttendanceRecords }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1 });

  // Find header row containing "Member Name"
  let headerIdx = rows.findIndex(
    (r) => Array.isArray(r) && r.some((cell) => String(cell).trim() === 'Member Name')
  );
  if (headerIdx === -1) {
    throw new Error('Could not find "Member Name" column in the uploaded Excel file.');
  }

  const headers = (rows[headerIdx] as unknown[]).map((h) => String(h ?? '').trim());
  const colIdx = (name: string) => headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());

  const nameCol = colIdx('Member Name');
  const catCol = colIdx('Category');
  const roleCol = colIdx('Role');
  const deptCol = colIdx('Department');
  const emailCol = colIdx('Email');
  const dateCol = colIdx('Date');
  const statusCol = colIdx('Status');
  const notesCol = colIdx('Notes');

  const membersByName = new Map(existingMembers.map((m) => [m.name.toLowerCase(), m]));
  const updatedMembers = [...existingMembers];
  const importedRecords: AttendanceRecords = {};

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] as unknown[];
    if (!row || !row[nameCol]) continue;
    const name = String(row[nameCol]).trim();
    if (!name) continue;

    let member = membersByName.get(name.toLowerCase());
    if (!member) {
      member = {
        id: `m-${updatedMembers.length + 1}`,
        name,
        category: catCol >= 0 ? String(row[catCol] ?? 'Member').trim() : 'Member',
        role: roleCol >= 0 ? String(row[roleCol] ?? '').trim() : '',
        departments:
          deptCol >= 0
            ? String(row[deptCol] ?? '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        email: emailCol >= 0 ? String(row[emailCol] ?? '').trim() : '',
      };
      updatedMembers.push(member);
      membersByName.set(name.toLowerCase(), member);
    }

    let isoDate = '2026-12-02';
    if (dateCol >= 0 && row[dateCol] !== undefined && row[dateCol] !== null) {
      const rawDate = row[dateCol];
      if (typeof rawDate === 'number') {
        const dt = XLSX.SSF.parse_date_code(rawDate);
        if (dt) {
          isoDate = `${dt.y}-${String(dt.m).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
        }
      } else {
        const str = String(rawDate).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) isoDate = str;
      }
    }

    const rawStatus = statusCol >= 0 ? String(row[statusCol] ?? 'Absent').trim() : 'Absent';
    const status: AttendanceStatus =
      rawStatus === 'On Time' || rawStatus === 'Late' || rawStatus === 'Absent'
        ? rawStatus
        : 'Absent';
    const notes = notesCol >= 0 ? String(row[notesCol] ?? '').trim() : '';

    if (!importedRecords[isoDate]) importedRecords[isoDate] = {};
    importedRecords[isoDate][member.id] = { status, notes };
  }

  return { members: updatedMembers, records: importedRecords };
}
