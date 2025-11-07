import { processOutbox } from './outbox';
import { defaultSendFn } from '@api/client';

export function registerSyncAndOnline(){
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(async (reg) => {
      if ('sync' in reg) {
        try { await reg.sync.register('outbox-sync'); } catch {}
      }
    });
  }
  const trySync = () => processOutbox(defaultSendFn).catch(()=>{});
  window.addEventListener('online', trySync);
  // also attempt at startup
  if (navigator.onLine) trySync();
}

