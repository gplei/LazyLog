import { appendFile, mkdir } from 'fs/promises';
import path from 'path';
import { env } from '../config/env';

const syncLogDirectory = path.join(env.dataRoot, 'logs');
const syncLogPath = path.join(syncLogDirectory, 'sync.ndjson');

type SyncDiagnostic = {
  event: 'complete' | 'error';
  request_id: string;
  client: string;
  trigger: 'initial' | 'incremental' | 'unknown';
  cursor_present: boolean;
  cursor_length: number;
  limit: number;
  duration_ms: number;
  entry_count?: number;
  tag_count?: number;
  has_more?: boolean;
  status_code: number;
  error?: string;
};

function safeErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, ' ').slice(0, 240);
}

export async function recordSyncDiagnostic(record: SyncDiagnostic) {
  try {
    await mkdir(syncLogDirectory, { recursive: true });
    await appendFile(syncLogPath, `${JSON.stringify({
      timestamp: new Date().toISOString(),
      ...record,
    })}\n`, 'utf8');
  } catch (error) {
    // Diagnostics must never make a sync request fail.
    console.error('Unable to write sync diagnostic log:', safeErrorMessage(error));
  }
}

export { safeErrorMessage };
