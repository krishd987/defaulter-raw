import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar as CalendarIcon,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Flame,
  Grid,
  Lock,
  LucideIcon,
  Palette,
  Plus,
  Save,
  Search,
  Settings as SettingsIcon,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import initialDataRaw from './data/initialData.json';
import {
  AppSettings,
  AttendanceRecords,
  AttendanceStatus,
  Member,
} from './types';
import { GITHUB_GREEN_RAMP, THEME_PALETTES, getThemeById } from './themes';
import {
  addDays,
  clampDate,
  computeMemberStats,
  formatDisplayDate,
  formatISODate,
  MAX_DATE,
  MIN_DATE,
  MONTH_NAMES,
  SEED_DATE,
  summarizeDay,
} from './utils/dateUtils';
import { exportAttendanceToXlsx, parseUploadedXlsx } from './utils/excelUtils';
import { CalendarNavigator } from './components/CalendarNavigator';
import { GitHubGrid } from './components/GitHubGrid';
import { MemberModal } from './components/MemberModal';
import { SettingsView } from './components/SettingsView';

type TabKey = 'attendance' | 'grid' | 'members' | 'settings';

const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'github-dark',
  heatmapColorMode: 'theme',
  density: 'comfortable',
  cutoffTimeLabel: '10:30',
};

const initialSeed = initialDataRaw as {
  members: Member[];
  records: AttendanceRecords;
  seedDate: string;
};

const NAV_ITEMS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { key: 'grid', label: 'Year Map', icon: Grid },
  { key: 'members', label: 'Members', icon: Users },
  { key: 'settings', label: 'Settings', icon: SettingsIcon },
];

const REMOVED_IDS = new Set(['m-1', 'm-7', 'm-8', 'm-9', 'm-10']);

function sanitizeMembers(list: Member[]): Member[] {
  return list.filter(
    (m) =>
      !REMOVED_IDS.has(m.id) &&
      m.name.trim().toLowerCase() !== 'ramjee yadav' &&
      m.category.trim().toLowerCase() !== 'mentor'
  );
}

function sanitizeRecords(recs: AttendanceRecords): AttendanceRecords {
  const cleaned: AttendanceRecords = {};
  for (const [dt, dayMap] of Object.entries(recs)) {
    const nextDay: Record<string, { status: AttendanceStatus; notes?: string }> = {};
    for (const [mid, entry] of Object.entries(dayMap || {})) {
      if (REMOVED_IDS.has(mid)) continue;
      const notes = entry?.notes?.trim() ?? '';
      if (entry?.status === 'Absent' && !notes) continue;
      nextDay[mid] = entry;
    }
    if (Object.keys(nextDay).length > 0) {
      cleaned[dt] = nextDay;
    }
  }
  return cleaned;
}

const GOOGLE_SCRIPT_URL =
  ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GOOGLE_SCRIPT_URL || '').trim() ||
  'https://script.google.com/macros/s/AKfycbx7s_x90dS6kUFSTa3XBsK4MiervA3J3guFFsPYo6XclkWFRULCm0KrwRCTAQ98m35v/exec';

function sanitizeCutoffTime(val: unknown): string {
  const s = String(val ?? '').trim();
  if (/^\d{1,2}:\d{2}$/.test(s)) return s;
  const match = s.match(/\b(\d{1,2}:\d{2})(?::\d{2})?\b/);
  return match ? match[1] : '10:30';
}

export function App({ onLock }: { onLock?: () => void } = {}) {
  const [members, setMembers] = useState<Member[]>(() => sanitizeMembers(initialSeed.members));
  const [records, setRecords] = useState<AttendanceRecords>(() =>
    sanitizeRecords(initialSeed.records)
  );
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [activeTab, setActiveTab] = useState<TabKey>('attendance');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    clampDate(formatISODate(new Date()))
  );
  const todayISO = formatISODate(new Date());
  const isFutureDate = selectedDate > todayISO;
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [modalMember, setModalMember] = useState<Member | null>(null);
  const [gridMemberId, setGridMemberId] = useState<string>('ALL');
  const [toast, setToast] = useState<string | null>(null);
  const [showThemePopover, setShowThemePopover] = useState(false);
  const [mobileCalendarOpen, setMobileCalendarOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );
  const isRemoteSyncRef = useRef(false);
  const hasHydratedRef = useRef(false);

  // Add Member form state
  const [showAddMember, setShowAddMember] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Member');
  const [newRole, setNewRole] = useState('EXECUTIVE MEMBER');
  const [newDept, setNewDept] = useState('');
  const [newEmail, setNewEmail] = useState('');

  const fetchFromBackend = useCallback(async () => {
    try {
      let data: {
        members?: Member[];
        records?: AttendanceRecords;
        settings?: Partial<AppSettings>;
      } | null = null;

      try {
        const res = await fetch('/api/data', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          data = await res.json();
        }
      } catch {
        // Local Vite backend unavailable (e.g., static deploy)
      }

      if (!data && GOOGLE_SCRIPT_URL) {
        const gsRes = await fetch(GOOGLE_SCRIPT_URL, {
          redirect: 'follow',
          cache: 'no-store',
        });
        if (gsRes.ok) {
          data = await gsRes.json();
        }
      }

      if (!data) return;
      isRemoteSyncRef.current = true;
      if (Array.isArray(data.members)) setMembers(sanitizeMembers(data.members));
      if (data.records) setRecords(sanitizeRecords(data.records));
      if (data.settings) {
        const nextSettings = { ...data.settings };
        if ('cutoffTimeLabel' in nextSettings) {
          nextSettings.cutoffTimeLabel = sanitizeCutoffTime(nextSettings.cutoffTimeLabel);
        }
        setSettings((prev) => ({ ...prev, ...nextSettings }));
      }
      setHasUnsavedChanges(false);
    } catch {
      // Fallback to initialData.json if both backend API and Google Sheets are unavailable
    } finally {
      hasHydratedRef.current = true;
      window.setTimeout(() => {
        isRemoteSyncRef.current = false;
      }, 50);
    }
  }, []);

  const savePayload = useCallback(
    async (nextRecords: AttendanceRecords) => {
      const body = JSON.stringify({
        members,
        records: nextRecords,
        settings,
        clientId: clientIdRef.current,
      });

      try {
        const res = await fetch('/api/save-excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json().catch(() => null);
          if (res.ok && data?.ok) {
            return { ok: true as const, target: (data.target as string) || 'google-sheets' };
          }
          if (data?.error) {
            return { ok: false as const, error: String(data.error) };
          }
        }
      } catch {
        // Local Vite backend unavailable (e.g., static deploy)
      }

      if (GOOGLE_SCRIPT_URL) {
        const gsRes = await fetch(GOOGLE_SCRIPT_URL, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            members,
            records: nextRecords,
            settings,
          }),
        });
        if (gsRes.ok) {
          return { ok: true as const, target: 'google-sheets' };
        }
        return { ok: false as const, error: `Google Sheets save failed (${gsRes.status})` };
      }

      return { ok: false as const, error: 'Backend unavailable' };
    },
    [members, settings]
  );

  // Clear any old browser localStorage cache, load from backend, and subscribe to live SSE updates
  useEffect(() => {
    try {
      [
        'raw_attendance_members_v1',
        'raw_attendance_records_v1',
        'raw_attendance_members_v2',
        'raw_attendance_records_v2',
        'raw_attendance_settings_v1',
      ].forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }

    fetchFromBackend();

    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    let es: EventSource | null = null;
    if (isLocalHost) {
      es = new EventSource('/api/events');
      es.addEventListener('update', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { sourceClientId?: string };
          if (parsed.sourceClientId && parsed.sourceClientId === clientIdRef.current) {
            return;
          }
        } catch {
          // ignore parse errors
        }
        fetchFromBackend();
      });
    }

    const onFocus = () => fetchFromBackend();
    window.addEventListener('focus', onFocus);

    return () => {
      es?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchFromBackend]);

  // Universal auto-sync to backend whenever local state changes (debounced 300ms)
  useEffect(() => {
    if (!hasHydratedRef.current || isRemoteSyncRef.current) return;
    const timer = window.setTimeout(async () => {
      try {
        const result = await savePayload(sanitizeRecords(records));
        if (result.ok) {
          setHasUnsavedChanges(false);
        }
      } catch {
        // ignore transient network errors
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [members, records, settings, savePayload]);

  // Apply active theme CSS variables
  const activeTheme = useMemo(() => getThemeById(settings.themeId), [settings.themeId]);

  useEffect(() => {
    const root = document.documentElement;
    const v = activeTheme.vars;
    root.style.setProperty('--bg', v.bg);
    root.style.setProperty('--bg-elevated', v.bgElevated);
    root.style.setProperty('--surface', v.surface);
    root.style.setProperty('--surface-hover', v.surfaceHover);
    root.style.setProperty('--border', v.border);
    root.style.setProperty('--border-strong', v.borderStrong);
    root.style.setProperty('--text', v.text);
    root.style.setProperty('--text-muted', v.textMuted);
    root.style.setProperty('--text-subtle', v.textSubtle);
    root.style.setProperty('--accent', v.accent);
    root.style.setProperty('--accent-fg', v.accentFg);
    root.style.setProperty('--accent-soft', v.accentSoft);
    root.style.setProperty('--on-time', v.onTime);
    root.style.setProperty('--on-time-soft', v.onTimeSoft);
    root.style.setProperty('--late', v.late);
    root.style.setProperty('--late-soft', v.lateSoft);
    root.style.setProperty('--absent', v.absent);
    root.style.setProperty('--absent-soft', v.absentSoft);

    const heat =
      settings.heatmapColorMode === 'github-green'
        ? activeTheme.isDark
          ? GITHUB_GREEN_RAMP.dark
          : GITHUB_GREEN_RAMP.light
        : {
          heat0: v.heat0,
          heat1: v.heat1,
          heat2: v.heat2,
          heat3: v.heat3,
          heat4: v.heat4,
        };

    root.style.setProperty('--heat-0', heat.heat0);
    root.style.setProperty('--heat-1', heat.heat1);
    root.style.setProperty('--heat-2', heat.heat2);
    root.style.setProperty('--heat-3', heat.heat3);
    root.style.setProperty('--heat-4', heat.heat4);
  }, [activeTheme, settings.heatmapColorMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const handleSaveChanges = async () => {
    const nextRecords = sanitizeRecords(records);
    setHasUnsavedChanges(false);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);

    try {
      const result = await savePayload(nextRecords);
      showToast(
        result.ok
          ? result.target === 'google-sheets'
            ? 'Saved to Google Sheets!'
            : 'Saved to backend (RAW_Collective_Attendance.xlsx)!'
          : result.error || 'Failed to save to Google Sheets'
      );
    } catch {
      showToast('Failed to reach Google Sheets');
    }
  };

  const daySummary = useMemo(
    () => summarizeDay(selectedDate, members, records),
    [selectedDate, members, records]
  );

  const categoryBreakdown = useMemo(() => {
    const cats = ['Core', 'Member'];
    const dayMap = records[selectedDate] || {};
    const hasAnyMark = Object.keys(dayMap).length > 0;
    return cats.map((cat) => {
      const catMembers = members.filter((m) => m.category === cat);
      let onTime = 0;
      let late = 0;
      let absent = 0;
      for (const m of catMembers) {
        const st = dayMap[m.id]?.status;
        if (st === 'On Time') onTime++;
        else if (st === 'Late') late++;
        else if (st === 'Absent' || hasAnyMark) absent++;
      }
      return { category: cat, total: catMembers.length, onTime, late, absent };
    });
  }, [members, records, selectedDate]);

  const allDepartments = useMemo(() => {
    const set = new Set<string>();
    members.forEach((m) => m.departments.forEach((d) => set.add(d)));
    return Array.from(set).sort();
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const dayMap = records[selectedDate] || {};
    return members
      .filter((m) => {
        if (categoryFilter !== 'ALL' && m.category !== categoryFilter) return false;
        if (deptFilter !== 'ALL' && !m.departments.includes(deptFilter)) return false;
        if (statusFilter !== 'ALL') {
          const st = dayMap[m.id]?.status ?? 'Absent';
          if (st !== statusFilter) return false;
        }
        if (q) {
          const hay = `${m.name} ${m.role} ${m.category} ${m.email} ${m.departments.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [members, records, selectedDate, searchQuery, categoryFilter, deptFilter, statusFilter]);

  const setMemberStatus = (memberId: string, status: AttendanceStatus) => {
    if (isFutureDate) {
      showToast('Cannot mark attendance for upcoming dates');
      return;
    }
    setRecords((prev) => {
      const dayMap = { ...(prev[selectedDate] || {}) };
      const existing = dayMap[memberId];
      const notes = existing?.notes?.trim() ?? '';
      if (status === 'Absent' && !notes) {
        delete dayMap[memberId];
      } else {
        dayMap[memberId] = { ...(existing || { notes: '' }), status };
      }
      if (Object.keys(dayMap).length === 0) {
        const next = { ...prev };
        delete next[selectedDate];
        return next;
      }
      return { ...prev, [selectedDate]: dayMap };
    });
    setHasUnsavedChanges(true);
  };

  const setMemberNotes = (memberId: string, notes: string) => {
    if (isFutureDate) {
      showToast('Cannot edit notes for upcoming dates');
      return;
    }
    setRecords((prev) => {
      const dayMap = { ...(prev[selectedDate] || {}) };
      const existing = dayMap[memberId] || { status: 'Absent' as AttendanceStatus, notes: '' };
      if (existing.status === 'Absent' && !notes.trim()) {
        delete dayMap[memberId];
      } else {
        dayMap[memberId] = { ...existing, notes };
      }
      if (Object.keys(dayMap).length === 0) {
        const next = { ...prev };
        delete next[selectedDate];
        return next;
      }
      return { ...prev, [selectedDate]: dayMap };
    });
    setHasUnsavedChanges(true);
  };

  const bulkMarkDay = (status: AttendanceStatus) => {
    if (isFutureDate) {
      showToast('Cannot mark attendance for upcoming dates');
      return;
    }
    setRecords((prev) => {
      const dayMap = { ...(prev[selectedDate] || {}) };
      for (const m of filteredMembers) {
        const existing = dayMap[m.id];
        const notes = existing?.notes?.trim() ?? '';
        if (status === 'Absent' && !notes) {
          delete dayMap[m.id];
        } else {
          dayMap[m.id] = { ...(existing || { notes: '' }), status };
        }
      }
      if (Object.keys(dayMap).length === 0) {
        const next = { ...prev };
        delete next[selectedDate];
        return next;
      }
      return { ...prev, [selectedDate]: dayMap };
    });
    setHasUnsavedChanges(true);
    showToast(`Marked ${filteredMembers.length} members as ${status} for ${selectedDate}`);
  };

  const clearDay = () => {
    if (isFutureDate) {
      showToast('Cannot clear attendance for upcoming dates');
      return;
    }
    setRecords((prev) => {
      const next = { ...prev };
      delete next[selectedDate];
      return next;
    });
    setHasUnsavedChanges(true);
    showToast(`Cleared attendance for ${selectedDate}`);
  };

  const handleImportXlsx = async (file: File) => {
    try {
      const { members: nextMembers, records: importedRecords } = await parseUploadedXlsx(
        file,
        members
      );
      setMembers(nextMembers);
      setRecords((prev) => {
        const merged = { ...prev };
        for (const [dt, map] of Object.entries(importedRecords)) {
          merged[dt] = { ...(merged[dt] || {}), ...map };
        }
        return merged;
      });
      showToast(`Imported Excel data from ${file.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import Excel file');
    }
  };

  const handleResetToExcel = () => {
    setMembers(initialSeed.members);
    setRecords(initialSeed.records);
    setSelectedDate(SEED_DATE);
    showToast('Reset to original Attendence sheet.xlsx data');
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const newMember: Member = {
      id: `m-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      role: newRole.trim() || 'EXECUTIVE MEMBER',
      departments: newDept
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
      email: newEmail.trim(),
    };
    setMembers((prev) => [...prev, newMember]);
    setNewName('');
    setNewDept('');
    setNewEmail('');
    setShowAddMember(false);
    showToast(`Added ${newMember.name}`);
  };

  const monthlyOverview = useMemo(() => {
    const months: { year: number; month: number; label: string; loggedDays: number; avgRate: number }[] = [];
    for (const yr of [2026, 2027]) {
      for (let mo = 0; mo < 12; mo++) {
        const prefix = `${yr}-${String(mo + 1).padStart(2, '0')}-`;
        const dates = Object.keys(records).filter((d) => d.startsWith(prefix));
        let loggedDays = 0;
        let sumRates = 0;
        for (const dt of dates) {
          const s = summarizeDay(dt, members, records);
          if (s.markedCount > 0) {
            loggedDays++;
            sumRates += s.rate;
          }
        }
        months.push({
          year: yr,
          month: mo,
          label: `${MONTH_NAMES[mo]} ${yr}`,
          loggedDays,
          avgRate: loggedDays > 0 ? (sumRates / loggedDays) * 100 : 0,
        });
      }
    }
    return months;
  }, [records, members]);

  const totalTrackedDays = useMemo(
    () => Object.keys(records).filter((d) => Object.keys(records[d] || {}).length > 0).length,
    [records]
  );

  const selectedGridMember = useMemo(
    () => (gridMemberId === 'ALL' ? null : members.find((m) => m.id === gridMemberId) ?? null),
    [gridMemberId, members]
  );

  const rowPad = settings.density === 'compact' ? '7px 12px' : '11px 14px';

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
            <motion.div
              whileHover={{ rotate: -4, scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '13px',
                letterSpacing: '-0.5px',
                boxShadow: '0 2px 10px color-mix(in srgb, var(--accent) 35%, transparent)',
              }}
            >
              RAW
            </motion.div>
            <div>
              <div style={{ fontWeight: 700, fontSize: '15px', lineHeight: 1.2 }}>
                RAW Attendance
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {members.length} Members · Till Dec 2027
              </div>
            </div>
          </div>

          {/* Desktop Animated Nav Tabs */}
          <nav className="nav-tabs desktop-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`nav-tab ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveTab(item.key)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-pill"
                      className="nav-tab-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    />
                  )}
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Quick Controls + Quick Theme Popover */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative' }}>
            <button
              type="button"
              className="btn"
              onClick={() => setShowThemePopover((v) => !v)}
              title="Quick Switch Theme Palette"
            >
              <Palette size={14} style={{ color: 'var(--accent)' }} />
              <span className="desktop-only-label" style={{ fontSize: '12px' }}>
                {activeTheme.name}
              </span>
              <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
            </button>

            <motion.button
              whileTap={{ scale: 0.95 }}
              type="button"
              className={`btn ${hasUnsavedChanges ? 'btn-primary' : ''}`}
              onClick={handleSaveChanges}
              title="Save all changes"
              style={
                justSaved
                  ? {
                    borderColor: 'var(--on-time)',
                    color: 'var(--on-time)',
                    background: 'var(--on-time-soft)',
                  }
                  : undefined
              }
            >
              {justSaved ? <Check size={14} /> : <Save size={14} />}
              <span className="desktop-only-label">
                {justSaved ? 'Saved' : hasUnsavedChanges ? 'Save Changes *' : 'Save Changes'}
              </span>
            </motion.button>

            <button
              type="button"
              className="btn"
              onClick={() => exportAttendanceToXlsx(members, records, selectedDate)}
              title="Export to Excel"
            >
              <Download size={14} />
              <span className="desktop-only-label">Export</span>
            </button>

            {onLock && (
              <button
                type="button"
                className="btn"
                onClick={onLock}
                title="Lock Dashboard"
              >
                <Lock size={14} />
                <span className="desktop-only-label">Lock</span>
              </button>
            )}

            {/* Quick Theme Popover */}
            <AnimatePresence>
              {showThemePopover && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 45 }}
                    onClick={() => setShowThemePopover(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="card"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      width: '270px',
                      maxHeight: '380px',
                      overflowY: 'auto',
                      padding: '10px',
                      zIndex: 50,
                      boxShadow: '0 16px 40px rgba(0,0,0,0.45)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '4px 6px 8px',
                        borderBottom: '1px solid var(--border)',
                        marginBottom: '6px',
                      }}
                    >
                      <span style={{ fontSize: '12px', fontWeight: 700 }}>Quick Theme</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowThemePopover(false);
                          setActiveTab('settings');
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent)',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        All Settings →
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {THEME_PALETTES.map((t) => {
                        const active = t.id === settings.themeId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setSettings((prev) => ({ ...prev, themeId: t.id }));
                              setShowThemePopover(false);
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '7px 9px',
                              borderRadius: '8px',
                              border: `1px solid ${active ? 'var(--accent)' : 'transparent'}`,
                              background: active ? 'var(--accent-soft)' : 'transparent',
                              color: 'var(--text)',
                              cursor: 'pointer',
                              fontSize: '12px',
                              fontWeight: active ? 700 : 500,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span
                                style={{
                                  width: '14px',
                                  height: '14px',
                                  borderRadius: '4px',
                                  background: t.vars.bgElevated,
                                  border: `2px solid ${t.vars.accent}`,
                                  display: 'inline-block',
                                }}
                              />
                              <span>{t.name}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                              {[t.vars.heat1, t.vars.heat2, t.vars.heat4].map((hc, i) => (
                                <span
                                  key={i}
                                  style={{
                                    width: '8px',
                                    height: '8px',
                                    borderRadius: '2px',
                                    background: hc,
                                  }}
                                />
                              ))}
                              {active && <Check size={13} style={{ color: 'var(--accent)', marginLeft: '4px' }} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Main Content with Smooth Tab Transitions */}
      <main className="main-container">
        <AnimatePresence mode="wait">
          {activeTab === 'attendance' && (
            <motion.div
              key="tab-attendance"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              {/* Top KPI Row */}
              <div className="kpi-grid">
                {[
                  {
                    label: 'Total Members',
                    val: daySummary.totalMembers,
                    sub: `${daySummary.markedCount} marked`,
                    color: 'var(--text)',
                  },
                  {
                    label: `On Time (< ${settings.cutoffTimeLabel})`,
                    val: daySummary.onTime,
                    sub: `Before ${settings.cutoffTimeLabel}`,
                    color: 'var(--on-time)',
                  },
                  {
                    label: `Late (> ${settings.cutoffTimeLabel})`,
                    val: daySummary.late,
                    sub: `After ${settings.cutoffTimeLabel}`,
                    color: 'var(--late)',
                  },
                  {
                    label: 'Absent',
                    val: daySummary.absent,
                    sub: 'Not present',
                    color: 'var(--absent)',
                  },
                ].map((kpi, idx) => (
                  <motion.div
                    key={kpi.label}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04, duration: 0.22 }}
                    whileHover={{ y: -2 }}
                    className="card card-interactive"
                    style={{ padding: '14px 16px' }}
                  >
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{kpi.label}</div>
                    <motion.div
                      key={`${kpi.label}-${kpi.val}`}
                      initial={{ scale: 0.92, opacity: 0.6 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                      className="mono"
                      style={{ fontSize: '26px', fontWeight: 700, color: kpi.color, marginTop: '4px' }}
                    >
                      {kpi.val}
                    </motion.div>
                    <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                      {kpi.sub}
                    </div>
                  </motion.div>
                ))}

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.16, duration: 0.22 }}
                  whileHover={{ y: -2 }}
                  className="card card-interactive"
                  style={{ padding: '14px 16px' }}
                >
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Attendance Rate</div>
                  <div
                    className="mono"
                    style={{ fontSize: '26px', fontWeight: 700, color: 'var(--accent)', marginTop: '4px' }}
                  >
                    {(daySummary.rate * 100).toFixed(1)}%
                  </div>
                  <div
                    style={{
                      height: '6px',
                      borderRadius: '999px',
                      background: 'var(--surface)',
                      overflow: 'hidden',
                      marginTop: '7px',
                    }}
                  >
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, daySummary.rate * 100)}%` }}
                      transition={{ type: 'spring', stiffness: 200, damping: 26 }}
                      style={{
                        height: '100%',
                        background: 'var(--on-time)',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                </motion.div>
              </div>

              {/* Adaptive Mobile Calendar Collapsible Toggle */}
              <div className="mobile-calendar-toggle">
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px' }}
                  onClick={() => setMobileCalendarOpen((v) => !v)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                    <CalendarIcon size={15} style={{ color: 'var(--accent)' }} />
                    Calendar &amp; Category Summary ({formatDisplayDate(selectedDate)})
                  </span>
                  {mobileCalendarOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
              </div>

              {/* Two-Column Adaptive Workspace */}
              <div className="attendance-layout">
                {/* Left Sidebar: Always visible on desktop, collapsible on <=960px */}
                <div className={`calendar-sidebar ${mobileCalendarOpen ? 'open' : ''}`}>
                  <CalendarNavigator
                    selectedDate={selectedDate}
                    onSelectDate={setSelectedDate}
                    members={members}
                    records={records}
                  />

                  <div className="card" style={{ padding: '16px' }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 700 }}>
                      Category Breakdown
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {categoryBreakdown.map((c) => (
                        <div
                          key={c.category}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            background: 'var(--surface)',
                            fontSize: '12px',
                          }}
                        >
                          <div>
                            <span style={{ fontWeight: 600 }}>{c.category}</span>
                            <span style={{ color: 'var(--text-subtle)', marginLeft: '6px' }}>
                              ({c.total})
                            </span>
                          </div>
                          <div className="mono" style={{ display: 'flex', gap: '10px', fontSize: '12px' }}>
                            <span style={{ color: 'var(--on-time)' }}>{c.onTime}</span>
                            <span style={{ color: 'var(--late)' }}>{c.late}</span>
                            <span style={{ color: 'var(--absent)' }}>{c.absent}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Main Roster Card */}
                <div className="card" style={{ overflow: 'hidden' }}>
                  {/* Date Bar & Bulk Actions */}
                  <div
                    style={{
                      padding: '14px 16px',
                      borderBottom: '1px solid var(--border)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 8px' }}
                        onClick={() => setSelectedDate(clampDate(addDays(selectedDate, -1)))}
                        disabled={selectedDate <= MIN_DATE}
                        aria-label="Previous day"
                      >
                        <ChevronLeft size={15} />
                      </button>
                      <div style={{ fontWeight: 700, fontSize: '15px' }}>
                        {formatDisplayDate(selectedDate)}
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 8px' }}
                        onClick={() => setSelectedDate(clampDate(addDays(selectedDate, 1)))}
                        disabled={selectedDate >= MAX_DATE}
                        aria-label="Next day"
                      >
                        <ChevronRight size={15} />
                      </button>
                      <input
                        type="date"
                        className="input mono"
                        value={selectedDate}
                        min={MIN_DATE}
                        max={MAX_DATE}
                        onChange={(e) => e.target.value && setSelectedDate(clampDate(e.target.value))}
                        style={{ padding: '5px 8px', fontSize: '12px' }}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <motion.button
                        whileTap={{ scale: 0.94 }}
                        type="button"
                        className={`btn ${hasUnsavedChanges ? 'btn-primary' : ''}`}
                        style={{
                          fontSize: '12px',
                          ...(justSaved
                            ? {
                              borderColor: 'var(--on-time)',
                              color: 'var(--on-time)',
                              background: 'var(--on-time-soft)',
                            }
                            : {}),
                        }}
                        onClick={handleSaveChanges}
                      >
                        {justSaved ? <Check size={13} /> : <Save size={13} />}
                        {justSaved ? 'Saved' : 'Save Changes'}
                      </motion.button>
                      <button
                        type="button"
                        className="btn"
                        disabled={isFutureDate}
                        style={{
                          fontSize: '12px',
                          color: 'var(--on-time)',
                          opacity: isFutureDate ? 0.45 : 1,
                          cursor: isFutureDate ? 'not-allowed' : 'pointer',
                        }}
                        onClick={() => bulkMarkDay('On Time')}
                      >
                        Mark All On Time
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={isFutureDate}
                        style={{
                          fontSize: '12px',
                          color: 'var(--absent)',
                          opacity: isFutureDate ? 0.45 : 1,
                          cursor: isFutureDate ? 'not-allowed' : 'pointer',
                        }}
                        onClick={() => bulkMarkDay('Absent')}
                      >
                        Mark All Absent
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={isFutureDate}
                        style={{
                          fontSize: '12px',
                          opacity: isFutureDate ? 0.45 : 1,
                          cursor: isFutureDate ? 'not-allowed' : 'pointer',
                        }}
                        onClick={clearDay}
                        title="Clear all marks for this date"
                      >
                        <Trash2 size={13} />
                        Clear
                      </button>
                    </div>
                  </div>

                  {isFutureDate && (
                    <div
                      style={{
                        padding: '8px 16px',
                        background: 'var(--late-soft)',
                        borderBottom: '1px solid var(--border)',
                        color: 'var(--late)',
                        fontSize: '12px',
                        fontWeight: 500,
                      }}
                    >
                      Upcoming date ({selectedDate}) — attendance cannot be added for future dates.
                    </div>
                  )}

                  {/* Filters Bar */}
                  <div
                    style={{
                      padding: '10px 16px',
                      borderBottom: '1px solid var(--border)',
                      background: 'var(--surface)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
                      <Search
                        size={14}
                        style={{
                          position: 'absolute',
                          left: '10px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-subtle)',
                        }}
                      />
                      <input
                        type="text"
                        className="input"
                        placeholder="Search member, role, email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ width: '100%', paddingLeft: '30px' }}
                      />
                    </div>

                    <select
                      className="input"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                    >
                      <option value="ALL">All Categories</option>
                      <option value="Core">Core</option>
                      <option value="Member">Member</option>
                    </select>

                    <select
                      className="input"
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                    >
                      <option value="ALL">All Departments</option>
                      {allDepartments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>

                    <select
                      className="input"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="On Time">On Time</option>
                      <option value="Late">Late</option>
                      <option value="Absent">Absent</option>
                      <option value="Unmarked">Unmarked</option>
                    </select>
                  </div>

                  {/* Desktop Table View */}
                  <div className="desktop-table-wrap" style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                      <thead>
                        <tr
                          style={{
                            textAlign: 'left',
                            borderBottom: '1px solid var(--border)',
                            color: 'var(--text-muted)',
                            fontSize: '11px',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          <th style={{ padding: '10px 14px' }}>Member</th>
                          <th style={{ padding: '10px 14px' }}>Department</th>
                          <th style={{ padding: '10px 14px' }}>Status</th>
                          <th style={{ padding: '10px 14px' }}>Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMembers.map((m) => {
                          const entry = records[selectedDate]?.[m.id];
                          const status = entry?.status ?? 'Absent';
                          return (
                            <tr key={m.id} className="roster-row">
                              <td style={{ padding: rowPad }}>
                                <button
                                  type="button"
                                  onClick={() => setModalMember(m)}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    color: 'var(--text)',
                                    fontWeight: 600,
                                    fontSize: '13px',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                  }}
                                  title="View member's GitHub contribution grid"
                                >
                                  {m.name}
                                </button>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                  <span style={{ color: 'var(--accent)', fontWeight: 500 }}>{m.category}</span>
                                  {' · '}
                                  {m.role}
                                </div>
                              </td>

                              <td style={{ padding: rowPad }}>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxWidth: '210px' }}>
                                  {m.departments.length > 0 ? (
                                    m.departments.map((d) => (
                                      <span key={d} className="badge" style={{ fontSize: '10px' }}>
                                        {d}
                                      </span>
                                    ))
                                  ) : (
                                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>—</span>
                                  )}
                                </div>
                              </td>

                              <td style={{ padding: rowPad }}>
                                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                                  <motion.button
                                    whileTap={isFutureDate ? undefined : { scale: 0.92 }}
                                    whileHover={isFutureDate ? undefined : { scale: 1.03 }}
                                    type="button"
                                    disabled={isFutureDate}
                                    className={`status-pill ${status === 'On Time' ? 'on-time' : 'inactive'}`}
                                    style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                                    onClick={() => setMemberStatus(m.id, 'On Time')}
                                  >
                                    <CheckCircle2 size={12} />
                                    On Time
                                  </motion.button>
                                  <motion.button
                                    whileTap={isFutureDate ? undefined : { scale: 0.92 }}
                                    whileHover={isFutureDate ? undefined : { scale: 1.03 }}
                                    type="button"
                                    disabled={isFutureDate}
                                    className={`status-pill ${status === 'Late' ? 'late' : 'inactive'}`}
                                    style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                                    onClick={() => setMemberStatus(m.id, 'Late')}
                                  >
                                    <Clock size={12} />
                                    Late
                                  </motion.button>
                                  <motion.button
                                    whileTap={isFutureDate ? undefined : { scale: 0.92 }}
                                    whileHover={isFutureDate ? undefined : { scale: 1.03 }}
                                    type="button"
                                    disabled={isFutureDate}
                                    className={`status-pill ${status === 'Absent' ? 'absent' : 'inactive'}`}
                                    style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                                    onClick={() => setMemberStatus(m.id, 'Absent')}
                                  >
                                    <XCircle size={12} />
                                    Absent
                                  </motion.button>
                                </div>
                              </td>

                              <td style={{ padding: rowPad, minWidth: '150px' }}>
                                <input
                                  type="text"
                                  className="input"
                                  disabled={isFutureDate}
                                  placeholder={isFutureDate ? 'Locked (upcoming)' : 'Add note...'}
                                  value={entry?.notes || ''}
                                  onChange={(e) => setMemberNotes(m.id, e.target.value)}
                                  style={{
                                    width: '100%',
                                    padding: '5px 8px',
                                    fontSize: '12px',
                                    opacity: isFutureDate ? 0.5 : 1,
                                    cursor: isFutureDate ? 'not-allowed' : 'text',
                                  }}
                                />
                              </td>
                            </tr>
                          );
                        })}
                        {filteredMembers.length === 0 && (
                          <tr>
                            <td
                              colSpan={4}
                              style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}
                            >
                              No members match your current filters.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Adaptive Mobile Roster Cards (< 680px) */}
                  <div className="mobile-roster-cards">
                    {filteredMembers.map((m) => {
                      const entry = records[selectedDate]?.[m.id];
                      const status = entry?.status ?? 'Absent';
                      return (
                        <motion.div
                          key={m.id}
                          layout
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          style={{
                            padding: '12px',
                            borderRadius: '11px',
                            background: 'var(--surface)',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                            <div>
                              <button
                                type="button"
                                onClick={() => setModalMember(m)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'var(--text)',
                                  fontWeight: 700,
                                  fontSize: '14px',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                }}
                              >
                                {m.name}
                              </button>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{m.category}</span>
                                {' · '}
                                {m.role}
                              </div>
                            </div>
                            {m.departments[0] && (
                              <span className="badge" style={{ fontSize: '10px' }}>
                                {m.departments[0]}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                            <motion.button
                              whileTap={isFutureDate ? undefined : { scale: 0.94 }}
                              type="button"
                              disabled={isFutureDate}
                              className={`status-pill ${status === 'On Time' ? 'on-time' : 'inactive'}`}
                              style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                              onClick={() => setMemberStatus(m.id, 'On Time')}
                            >
                              <CheckCircle2 size={12} />
                              On Time
                            </motion.button>
                            <motion.button
                              whileTap={isFutureDate ? undefined : { scale: 0.94 }}
                              type="button"
                              disabled={isFutureDate}
                              className={`status-pill ${status === 'Late' ? 'late' : 'inactive'}`}
                              style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                              onClick={() => setMemberStatus(m.id, 'Late')}
                            >
                              <Clock size={12} />
                              Late
                            </motion.button>
                            <motion.button
                              whileTap={isFutureDate ? undefined : { scale: 0.94 }}
                              type="button"
                              disabled={isFutureDate}
                              className={`status-pill ${status === 'Absent' ? 'absent' : 'inactive'}`}
                              style={isFutureDate ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                              onClick={() => setMemberStatus(m.id, 'Absent')}
                            >
                              <XCircle size={12} />
                              Absent
                            </motion.button>
                          </div>

                          <input
                            type="text"
                            className="input"
                            disabled={isFutureDate}
                            placeholder={isFutureDate ? 'Locked (upcoming)' : 'Add note...'}
                            value={entry?.notes || ''}
                            onChange={(e) => setMemberNotes(m.id, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '6px 9px',
                              fontSize: '12px',
                              opacity: isFutureDate ? 0.5 : 1,
                              cursor: isFutureDate ? 'not-allowed' : 'text',
                            }}
                          />
                        </motion.div>
                      );
                    })}
                    {filteredMembers.length === 0 && (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                        No members match your current filters.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'grid' && (
            <motion.div
              key="tab-grid"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}
            >
              <div
                className="card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                    GitHub-Style Contribution Heatmap (Till End of 2027)
                  </h2>
                  <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Visualize daily attendance intensity across all months of 2026 &amp; 2027. Click any square to open that date.
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>View for:</span>
                  <select
                    className="input"
                    value={gridMemberId}
                    onChange={(e) => setGridMemberId(e.target.value)}
                  >
                    <option value="ALL">All Team ({members.length} Members)</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <GitHubGrid
                members={members}
                records={records}
                selectedDate={selectedDate}
                memberFilter={selectedGridMember}
                onSelectDate={(dt) => {
                  setSelectedDate(dt);
                  setActiveTab('attendance');
                }}
              />

              <div className="card" style={{ padding: '18px 20px' }}>
                <h3 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 700 }}>
                  Full 2026 – 2027 Monthly Calendar Overview
                </h3>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {monthlyOverview.map((mo, idx) => (
                    <motion.button
                      key={mo.label}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.02, duration: 0.2 }}
                      whileHover={{ y: -3, borderColor: 'var(--accent)' }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        const iso = `${mo.year}-${String(mo.month + 1).padStart(2, '0')}-01`;
                        setSelectedDate(iso);
                        setActiveTab('attendance');
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        color: 'var(--text)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: '13px' }}>{mo.label}</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: '18px',
                          fontWeight: 700,
                          marginTop: '4px',
                          color: mo.loggedDays > 0 ? 'var(--on-time)' : 'var(--text-subtle)',
                        }}
                      >
                        {mo.loggedDays > 0 ? `${mo.avgRate.toFixed(0)}%` : '—'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {mo.loggedDays} {mo.loggedDays === 1 ? 'day' : 'days'} logged
                      </div>
                    </motion.button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'members' && (
            <motion.div
              key="tab-members"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              <div
                className="card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                    Team Members ({members.length})
                  </h2>
                  <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Click any member card to view their personal GitHub contribution grid and attendance streaks.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowAddMember((v) => !v)}
                >
                  <Plus size={15} />
                  Add Member
                </button>
              </div>

              <AnimatePresence>
                {showAddMember && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    onSubmit={handleAddMember}
                    className="card"
                    style={{
                      padding: '16px',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: '10px',
                      alignItems: 'end',
                      overflow: 'hidden',
                    }}
                  >
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Full Name *
                      </label>
                      <input
                        className="input"
                        style={{ width: '100%' }}
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="e.g. Alex Sharma"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Category
                      </label>
                      <select
                        className="input"
                        style={{ width: '100%' }}
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                      >
                        <option value="Core">Core</option>
                        <option value="Member">Member</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Role
                      </label>
                      <input
                        className="input"
                        style={{ width: '100%' }}
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Departments (comma-separated)
                      </label>
                      <input
                        className="input"
                        style={{ width: '100%' }}
                        value={newDept}
                        onChange={(e) => setNewDept(e.target.value)}
                        placeholder="SOFTWARE, R&D"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Email
                      </label>
                      <input
                        className="input"
                        style={{ width: '100%' }}
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="name@student.sfit.ac.in"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="submit" className="btn btn-primary">
                        Save
                      </button>
                      <button type="button" className="btn" onClick={() => setShowAddMember(false)}>
                        Cancel
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                  gap: '12px',
                }}
              >
                {members.map((m, idx) => {
                  const stats = computeMemberStats(m.id, records);
                  return (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(idx * 0.02, 0.35), duration: 0.2 }}
                      whileHover={{ y: -3, scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      className="card card-interactive"
                      onClick={() => setModalMember(m)}
                      style={{
                        padding: '16px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '15px' }}>{m.name}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {m.role}
                          </div>
                        </div>
                        <span className="badge">{m.category}</span>
                      </div>

                      {m.departments.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {m.departments.map((d) => (
                            <span key={d} className="badge" style={{ fontSize: '10px' }}>
                              {d}
                            </span>
                          ))}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--border)',
                          fontSize: '12px',
                        }}
                      >
                        <span className="mono" style={{ color: 'var(--on-time)', fontWeight: 600 }}>
                          {(stats.attendanceRate * 100).toFixed(0)}% present{' '}
                          <span style={{ color: 'var(--text-subtle)', fontWeight: 400 }}>
                            ({stats.onTime + stats.late}/{stats.trackedDays})
                          </span>
                        </span>
                        <span
                          className="mono"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}
                        >
                          <Flame size={13} style={{ color: 'var(--late)' }} />
                          {stats.currentStreak}d streak
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div
              key="tab-settings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              <SettingsView
                settings={settings}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onExportXlsx={() => {
                  exportAttendanceToXlsx(members, records, selectedDate);
                  showToast('Exported Excel file');
                }}
                onImportXlsx={handleImportXlsx}
                onResetToExcel={handleResetToExcel}
                totalTrackedDays={totalTrackedDays}
                memberCount={members.length}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`mobile-nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setActiveTab(item.key)}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  style={{
                    position: 'absolute',
                    inset: '2px',
                    borderRadius: '9px',
                    background: 'var(--accent-soft)',
                    zIndex: -1,
                  }}
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                />
              )}
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Member Profile Modal */}
      <AnimatePresence>
        {modalMember && (
          <MemberModal
            member={modalMember}
            allMembers={members}
            records={records}
            selectedDate={selectedDate}
            onSelectDate={(dt) => {
              setSelectedDate(dt);
              setActiveTab('attendance');
            }}
            onClose={() => setModalMember(null)}
          />
        )}
      </AnimatePresence>

      {/* Animated Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            style={{
              position: 'fixed',
              bottom: '74px',
              right: '20px',
              background: 'var(--surface)',
              color: 'var(--text)',
              border: '1px solid var(--accent)',
              padding: '10px 16px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: 500,
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
              zIndex: 80,
            }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
