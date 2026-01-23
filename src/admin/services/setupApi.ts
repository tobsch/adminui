import { API_BASE } from '../config/apiConfig';
import { requestJson, requestOk } from './http';

export async function getConfig(): Promise<unknown> {
  return requestJson(`${API_BASE}/config`, {
    includeBodyInError: false,
    errorMessage: 'Failed to fetch configuration',
  });
}

export async function clearServerConfig(): Promise<void> {
  await requestOk(`${API_BASE}/config/clear`, {
    method: 'POST',
    includeBodyInError: false,
    errorMessage: 'Failed to clear configuration',
  });
}

export async function importServerConfig(config: unknown): Promise<void> {
  await requestOk(`${API_BASE}/config/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
    errorMessage: 'Failed to import configuration',
  });
}

export async function reinitializeServer(): Promise<void> {
  await requestOk(`${API_BASE}/setup/reinitialize`, {
    method: 'POST',
    errorMessage: 'Failed to reinitialize',
  });
}

export async function updateAudioServerMacId(macId: string): Promise<void> {
  await requestOk(`${API_BASE}/config/system`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioserver: { macId } }),
    errorMessage: 'Failed to update macId',
  });
}

export async function updateAudioServerIp(ip: string): Promise<void> {
  await requestOk(`${API_BASE}/config/system`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioserver: { ip } }),
    errorMessage: 'Failed to update ip',
  });
}
