import { AttendanceRecords, AttendanceStatus, Member } from '../types';

export const MIN_DATE = '2026-01-01';
export const MAX_DATE = '2027-12-31';
export const SEED_DATE = '2026-12-02';

export const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, delta: number): string {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + delta);
  return formatISODate(dt);
}

export function clampDate(iso: string): string {
  if (iso < MIN_DATE) return MIN_DATE;
  if (iso > MAX_DATE) return MAX_DATE;
  return iso;
}

export function formatDisplayDate(iso: string): string {
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export interface DaySummary {
  date: string;
  totalMembers: number;
  markedCount: number;
  onTime: number;
  late: number;
  absent: number;
  rate: number; // 0..1
}

export function summarizeDay(
  date: string,
  members: Member[],
  records: AttendanceRecords
): DaySummary {
  const dayMap = records[date] || {};
  let onTime = 0;
  let late = 0;
  let absent = 0;
  let markedCount = 0;

  for (const m of members) {
    const entry = dayMap[m.id];
    if (!entry) continue;
    markedCount++;
    if (entry.status === 'On Time') onTime++;
    else if (entry.status === 'Late') late++;
    else if (entry.status === 'Absent') absent++;
  }

  const totalMembers = members.length;
  // If attendance was logged on this day, any unmarked member counts as Absent
  if (markedCount > 0 && markedCount < totalMembers) {
    absent += totalMembers - markedCount;
  }
  const attended = onTime + late;
  const rate = totalMembers > 0 && markedCount > 0 ? attended / totalMembers : 0;

  return {
    date,
    totalMembers,
    markedCount,
    onTime,
    late,
    absent,
    rate,
  };
}

export function getHeatLevelForDay(summary: DaySummary): 0 | 1 | 2 | 3 | 4 {
  if (summary.markedCount === 0) return 0;
  const attended = summary.onTime + summary.late;
  if (attended === 0) return 0;
  const pct = summary.rate * 100;
  if (pct < 25) return 1;
  if (pct < 50) return 2;
  if (pct < 75) return 3;
  return 4;
}

export function getHeatLevelForMember(status?: AttendanceStatus): 0 | 1 | 2 | 3 | 4 {
  if (!status || status === 'Absent') return 0;
  if (status === 'Late') return 2;
  return 4; // On Time
}

export interface GridCell {
  date: string;
  inRange: boolean;
  dayOfWeek: number; // 0 = Sun..6 = Sat
}

export interface GridWeek {
  days: GridCell[];
  monthLabel?: string;
}

/**
 * Builds GitHub-style week columns (Sun..Sat) from startIso to endIso inclusive.
 */
export function buildContributionWeeks(startIso: string, endIso: string): GridWeek[] {
  const start = parseISODate(startIso);
  const end = parseISODate(endIso);

  // Align cursor back to Sunday
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() - cursor.getDay());

  const weeks: GridWeek[] = [];
  let lastMonthLabeled = -1;

  while (cursor <= end) {
    const days: GridCell[] = [];
    let monthLabel: string | undefined;

    for (let dow = 0; dow < 7; dow++) {
      const iso = formatISODate(cursor);
      const inRange = iso >= startIso && iso <= endIso;
      if (inRange && cursor.getDate() <= 7 && cursor.getMonth() !== lastMonthLabeled) {
        monthLabel = MONTH_NAMES[cursor.getMonth()];
        if (cursor.getMonth() === 0 || weeks.length === 0) {
          monthLabel = `${MONTH_NAMES[cursor.getMonth()]} '${String(cursor.getFullYear()).slice(2)}`;
        }
        lastMonthLabeled = cursor.getMonth();
      }
      days.push({
        date: iso,
        inRange,
        dayOfWeek: dow,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    weeks.push({ days, monthLabel });
  }

  return weeks;
}

export interface MemberStats {
  trackedDays: number;
  onTime: number;
  late: number;
  absent: number;
  attendanceRate: number;
  onTimeRate: number;
  currentStreak: number;
  longestStreak: number;
}

export function computeMemberStats(
  memberId: string,
  records: AttendanceRecords
): MemberStats {
  const sessionDates = Object.keys(records)
    .filter((d) => Object.keys(records[d] || {}).length > 0)
    .sort();

  let trackedDays = sessionDates.length;
  let onTime = 0;
  let late = 0;
  let absent = 0;
  let currentStreak = 0;
  let longestStreak = 0;
  let running = 0;

  for (const d of sessionDates) {
    const entry = records[d]?.[memberId];
    if (entry?.status === 'On Time') {
      onTime++;
      running++;
      if (running > longestStreak) longestStreak = running;
    } else if (entry?.status === 'Late') {
      late++;
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      // Explicitly Absent or unmarked on an active team session day
      absent++;
      running = 0;
    }
  }
  currentStreak = running;

  const attended = onTime + late;
  return {
    trackedDays,
    onTime,
    late,
    absent,
    attendanceRate: trackedDays > 0 ? attended / trackedDays : 0,
    onTimeRate: trackedDays > 0 ? onTime / trackedDays : 0,
    currentStreak,
    longestStreak,
  };
}
