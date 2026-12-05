import { defineConfig, Plugin, ViteDevServer } from 'vite';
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

function attachBackendMiddlewares(middlewares: ViteDevServer['middlewares']) {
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

  middlewares.use('/api/data', (req, res) => {
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }
    try {
      const sourcePath = fs.existsSync(dbPath) ? dbPath : seedPath;
      const raw = fs.readFileSync(sourcePath, 'utf-8');
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(raw);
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
        const wb = buildCollectiveWorkbook(payload.members, payload.records);
        XLSX.writeFile(wb, xlsxPath);
        fs.writeFileSync(
          dbPath,
          JSON.stringify(
            {
              members: payload.members,
              records: payload.records,
              settings: payload.settings,
              updatedAt: Date.now(),
            },
            null,
            2
          ),
          'utf-8'
        );
        broadcastUpdate(payload.clientId);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, file: 'RAW_Collective_Attendance.xlsx' }));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to write Excel',
          })
        );
      }
    });
  });
}

function excelBackendPlugin(): Plugin {
  return {
    name: 'raw-excel-backend',
    configureServer(server) {
      attachBackendMiddlewares(server.middlewares);
    },
    configurePreviewServer(server) {
      attachBackendMiddlewares(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), excelBackendPlugin()],
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
});
