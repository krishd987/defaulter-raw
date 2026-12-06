import { defineConfig, loadEnv, Plugin, ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import * as XLSX from 'xlsx';

interface MemberPayload {
  id: string;
  name: string;
  category: string;
  role: string;
  departments: string[];
  email: string;
}

interface DayEntryPayload {
  status: 'On Time' | 'Late' | 'Absent';
  notes?: string;
}

function buildCollectiveWorkbook(
  members: MemberPayload[],
  records: Record<string, Record<string, DayEntryPayload>>
) {
  const wb = XLSX.utils.book_new();
  const sortedMembers = [...members].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
  const sessionDates = Object.keys(records)
    .filter((d) => Object.keys(records[d] || {}).length > 0)
    .sort();

  const dateRangeLabel =
    sessionDates.length > 0
      ? `${sessionDates[0]} to ${sessionDates[sessionDates.length - 1]}`
      : 'None';

  // Sheet 1: Collective Matrix (Members x All Dates)
  const matrixRows = sortedMembers.map((m) => {
    const row: Record<string, string> = {
      'Member Name': m.name,
      Category: m.category,
      Role: m.role,
    };
    for (const dt of sessionDates) {
      row[dt] = records[dt]?.[m.id]?.status ?? 'Absent';
    }
    return row;
  });
  const wsMatrix = XLSX.utils.json_to_sheet(matrixRows);
  wsMatrix['!cols'] = [
    { wch: 22 },
    { wch: 10 },
    { wch: 22 },
    ...sessionDates.map(() => ({ wch: 12 })),
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Collective Matrix');

  // Sheet 2: Summary (with Date Range & Dates Attended)
  const summaryRows = sortedMembers.map((m) => {
    let onTime = 0;
    let late = 0;
    let absent = 0;
    const presentDates: string[] = [];
    for (const dt of sessionDates) {
      const st = records[dt]?.[m.id]?.status ?? 'Absent';
      if (st === 'On Time') {
        onTime++;
        presentDates.push(dt);
      } else if (st === 'Late') {
        late++;
        presentDates.push(dt);
      } else {
        absent++;
      }
    }
    const total = sessionDates.length;
    const rate = total > 0 ? Number((((onTime + late) / total) * 100).toFixed(1)) : 0;
    return {
      'Member Name': m.name,
      Category: m.category,
      Role: m.role,
      Department: m.departments.join(', '),
      Email: m.email,
      'Date Range': dateRangeLabel,
      'Total Sessions': total,
      'On Time': onTime,
      Late: late,
      Absent: absent,
      'Attendance %': `${rate}%`,
      'Dates Present': presentDates.join(', '),
    };
  });
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 22 },
    { wch: 10 },
    { wch: 22 },
    { wch: 28 },
    { wch: 32 },
    { wch: 24 },
    { wch: 14 },
    { wch: 10 },
    { wch: 8 },
    { wch: 8 },
    { wch: 13 },
    { wch: 50 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Sheet 3: Daily Log
  const logRows: Record<string, string | number>[] = [];
  for (const dt of sessionDates) {
    for (const m of sortedMembers) {
      const entry = records[dt]?.[m.id];
      const status = entry?.status ?? 'Absent';
      logRows.push({
        Date: dt,
        'Member Name': m.name,
        Category: m.category,
        Role: m.role,
        Department: m.departments.join(', '),
        'Before 10:30': status === 'On Time' ? 1 : 0,
        'After 10:30': status === 'Late' ? 1 : 0,
        Status: status,
        Notes: entry?.notes || '',
      });
    }
  }
  const wsLog = XLSX.utils.json_to_sheet(logRows);
  wsLog['!cols'] = [
    { wch: 13 },
    { wch: 22 },
    { wch: 10 },
    { wch: 22 },
    { wch: 28 },
    { wch: 12 },
    { wch: 11 },
    { wch: 10 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLog, 'Daily Log');

  return wb;
}

function stripEmptyAbsent(
  records: Record<string, Record<string, DayEntryPayload>>
): Record<string, Record<string, DayEntryPayload>> {
  const cleaned: Record<string, Record<string, DayEntryPayload>> = {};
  for (const [dt, dayMap] of Object.entries(records || {})) {
    const nextDay: Record<string, DayEntryPayload> = {};
    for (const [mid, entry] of Object.entries(dayMap || {})) {
      if (!entry) continue;
      const notes = (entry.notes || '').trim();
      if (entry.status === 'Absent' && !notes) continue;
      nextDay[mid] = entry;
    }
    if (Object.keys(nextDay).length > 0) {
      cleaned[dt] = nextDay;
    }
  }
  return cleaned;
}

function attachBackendMiddlewares(
  middlewares: ViteDevServer['middlewares'],
  googleScriptUrl: string
) {
  const dbPath = path.resolve(process.cwd(), 'attendance_db.json');
  const seedPath = path.resolve(process.cwd(), 'src/data/initialData.json');
  const xlsxPath = path.resolve(process.cwd(), 'RAW_Collective_Attendance.xlsx');
  const sseClients = new Set<ServerResponse>();

  const broadcastUpdate = (sourceClientId?: string) => {
    const payload = JSON.stringify({ ts: Date.now(), sourceClientId });
    for (const client of sseClients) {
      try {
        client.write(`event: update\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  middlewares.use('/api/events', (req, res) => {
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: {"ok":true}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  const loadLocalSeed = () => {
    const sourcePath = fs.existsSync(dbPath) ? dbPath : seedPath;
    const raw = fs.readFileSync(sourcePath, 'utf-8');
    const parsed = JSON.parse(raw) as {
      members?: MemberPayload[];
      records?: Record<string, Record<string, DayEntryPayload>>;
      settings?: Record<string, unknown>;
      updatedAt?: number;
    };
    return {
      members: parsed.members || [],
      records: stripEmptyAbsent(parsed.records || {}),
      settings: parsed.settings || {},
      updatedAt: parsed.updatedAt || Date.now(),
    };
  };

  interface CachedPayload {
    members: MemberPayload[];
    records: Record<string, Record<string, DayEntryPayload>>;
    settings: Record<string, unknown>;
    updatedAt: number;
  }

  let cachedPayload: CachedPayload | null = null;
  let lastSheetFetchAt = 0;
  let sheetFetchPromise: Promise<CachedPayload> | null = null;
  let pendingSavePayload: CachedPayload | null = null;
  let isSyncingToSheet = false;

  const normalizeSettings = (raw?: Record<string, unknown>) => {
    const nextSettings = { ...(raw || {}) } as Record<string, unknown>;
    if ('cutoffTimeLabel' in nextSettings) {
      const rawCutoff = String(nextSettings.cutoffTimeLabel ?? '').trim();
      const match = rawCutoff.match(/\b(\d{1,2}:\d{2})(?::\d{2})?\b/);
      nextSettings.cutoffTimeLabel = /^\d{1,2}:\d{2}$/.test(rawCutoff)
        ? rawCutoff
        : match
          ? match[1]
          : '10:30';
    }
    return nextSettings;
  };

  const fetchFromGoogleSheets = async (): Promise<CachedPayload> => {
    if (sheetFetchPromise) return sheetFetchPromise;
    sheetFetchPromise = (async () => {
      const gsRes = await fetch(googleScriptUrl, { redirect: 'follow' });
      if (!gsRes.ok) {
        throw new Error(`Google Sheets responded with ${gsRes.status}`);
      }
      const gsData = (await gsRes.json()) as {
        members?: MemberPayload[];
        records?: Record<string, Record<string, DayEntryPayload>>;
        settings?: Record<string, unknown>;
        updatedAt?: number;
      };
      const isEmpty =
        (!gsData.members || gsData.members.length === 0) &&
        (!gsData.records || Object.keys(gsData.records).length === 0);

      if (isEmpty) {
        const seed = loadLocalSeed();
        await fetch(googleScriptUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(seed),
        });
        cachedPayload = seed;
        lastSheetFetchAt = Date.now();
        return seed;
      }

      const normalized: CachedPayload = {
        members: gsData.members || [],
        records: stripEmptyAbsent(gsData.records || {}),
        settings: normalizeSettings(gsData.settings),
        updatedAt: gsData.updatedAt || Date.now(),
      };
      cachedPayload = normalized;
      lastSheetFetchAt = Date.now();
      return normalized;
    })().finally(() => {
      sheetFetchPromise = null;
    });
    return sheetFetchPromise;
  };

  const flushGoogleSheetsQueue = async () => {
    if (isSyncingToSheet || !googleScriptUrl) return;
    isSyncingToSheet = true;
    try {
      while (pendingSavePayload) {
        const nextToSave = pendingSavePayload;
        pendingSavePayload = null;
        const gsRes = await fetch(googleScriptUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            members: nextToSave.members,
            records: nextToSave.records,
            settings: nextToSave.settings,
          }),
        });
        if (!gsRes.ok) {
          console.error(`Google Sheets save failed with ${gsRes.status}`);
        }
        try {
          const wb = buildCollectiveWorkbook(nextToSave.members, nextToSave.records);
          XLSX.writeFile(wb, xlsxPath);
        } catch {
          // Ignore local Excel lock (EBUSY) when Google Sheets is the primary store
        }
      }
    } catch (err) {
      console.error('Google Sheets background sync error:', err);
    } finally {
      isSyncingToSheet = false;
    }
  };

  if (googleScriptUrl) {
    // Warm up cache on dev server start so first page load is instant
    void fetchFromGoogleSheets().catch(() => {});
  }

  middlewares.use('/api/data', async (req, res) => {
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }
    try {
      if (googleScriptUrl) {
        if (cachedPayload) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(cachedPayload));

          // Refresh in background if cache is >30s old and no save is in flight
          if (!isSyncingToSheet && !pendingSavePayload && Date.now() - lastSheetFetchAt > 30000) {
            void fetchFromGoogleSheets().catch(() => {});
          }
          return;
        }

        const fresh = await fetchFromGoogleSheets();
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(fresh));
        return;
      }

      const localData = loadLocalSeed();
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(localData));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to load data',
        })
      );
    }
  });

  middlewares.use('/api/save-excel', (req, res) => {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body) as {
          members: MemberPayload[];
          records: Record<string, Record<string, DayEntryPayload>>;
          settings?: Record<string, unknown>;
          clientId?: string;
        };
        const cleanedRecords = stripEmptyAbsent(payload.records);

        if (googleScriptUrl) {
          const nextCached: CachedPayload = {
            members: payload.members,
            records: cleanedRecords,
            settings: normalizeSettings(payload.settings),
            updatedAt: Date.now(),
          };
          cachedPayload = nextCached;
          lastSheetFetchAt = Date.now();
          pendingSavePayload = nextCached;
          void flushGoogleSheetsQueue();
        } else {
          const wb = buildCollectiveWorkbook(payload.members, cleanedRecords);
          XLSX.writeFile(wb, xlsxPath);
          fs.writeFileSync(
            dbPath,
            JSON.stringify(
              {
                members: payload.members,
                records: cleanedRecords,
                settings: payload.settings,
                updatedAt: Date.now(),
              },
              null,
              2
            ),
            'utf-8'
          );
        }
        broadcastUpdate(payload.clientId);
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: true,
            file: 'RAW_Collective_Attendance.xlsx',
            target: googleScriptUrl ? 'google-sheets' : 'local-json',
          })
        );
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to save attendance',
          })
        );
      }
    });
  });
}

function excelBackendPlugin(googleScriptUrl: string): Plugin {
  return {
    name: 'raw-excel-backend',
    configureServer(server) {
      attachBackendMiddlewares(server.middlewares, googleScriptUrl);
    },
    configurePreviewServer(server) {
      attachBackendMiddlewares(server.middlewares, googleScriptUrl);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const googleScriptUrl = (env.GOOGLE_SCRIPT_URL || '').trim();
  return {
    plugins: [react(), excelBackendPlugin(googleScriptUrl)],
    server: {
      host: true,
    },
    preview: {
      host: true,
    },
  };
});
