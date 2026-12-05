export type AttendanceStatus = 'On Time' | 'Late' | 'Absent';

export type MemberCategory = 'Core' | 'Mentor' | 'Member' | string;

export interface Member {
  id: string;
  name: string;
  category: MemberCategory;
  role: string;
  departments: string[];
  email: string;
}

export interface DayEntry {
  status: AttendanceStatus;
  notes?: string;
}

/** Map of YYYY-MM-DD -> (memberId -> DayEntry) */
export type AttendanceRecords = Record<string, Record<string, DayEntry>>;

export type HeatmapColorMode = 'theme' | 'github-green';

export type TableDensity = 'comfortable' | 'compact';

export interface AppSettings {
  themeId: string;
  heatmapColorMode: HeatmapColorMode;
  density: TableDensity;
  cutoffTimeLabel: string;
}

export interface ThemePalette {
  id: string;
  name: string;
  description: string;
  isDark: boolean;
  vars: {
    bg: string;
    bgElevated: string;
    surface: string;
    surfaceHover: string;
    border: string;
    borderStrong: string;
    text: string;
    textMuted: string;
    textSubtle: string;
    accent: string;
    accentFg: string;
    accentSoft: string;
    onTime: string;
    onTimeSoft: string;
    late: string;
    lateSoft: string;
    absent: string;
    absentSoft: string;
    heat0: string;
    heat1: string;
    heat2: string;
    heat3: string;
    heat4: string;
  };
}
