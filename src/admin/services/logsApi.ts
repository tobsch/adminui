import { API_BASE } from '../config/apiConfig';
import type { LogsResponse } from '../types/api';
import { requestJson, requestOk } from './http';

export type { LogsResponse };

export async function fetchLogs(): Promise<LogsResponse> {
  return requestJson(`${API_BASE}/logs`, {
    includeBodyInError: false,
    errorMessage: 'Failed to fetch logs',
  });
}

export function openLogsStream(): EventSource | null {
  if (typeof EventSource === 'undefined') return null;
  return new EventSource(`${API_BASE}/logs/stream`);
}

export async function updateLogLevel(level: string): Promise<void> {
  await requestOk(`${API_BASE}/logs/level`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ level }),
    errorMessage: 'Failed to update log level',
  });
}
