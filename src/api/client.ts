const API_BASE = import.meta.env.VITE_API_BASE ?? '';

export type SendFn = (type: string, payload: any) => Promise<void>;

export const defaultSendFn: SendFn = async (type, payload) => {
  // Map types to endpoints
  const map: Record<string, { path: string; method: string }> = {
    'attendance/batch': { path: '/api/write/attendance/batch', method: 'POST' },
    'grades/batch': { path: '/api/write/grades/batch', method: 'POST' },
    'plans/upsert': { path: '/api/write/plans', method: 'POST' },
    'upload': { path: '/api/upload', method: 'POST' }
  };
  const route = map[type];
  if (!route) throw new Error(`Unknown outbox type: ${type}`);

  const url = API_BASE + route.path;
  const headers: Record<string,string> = { 'Content-Type': 'application/json' };
  // TODO: attach JWT from IndexedDB if implemented
  const res = await fetch(url, { method: route.method, headers, body: JSON.stringify(payload) });
  if (!res.ok) {
    const text = await res.text().catch(()=> res.statusText);
    throw new Error(`API error ${res.status} ${res.statusText}: ${text}`);
  }
};

