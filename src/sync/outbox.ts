import { db, QueueItem } from '@db/db';
import type { SendFn } from '@api/client';

export async function processOutbox(sendFn: SendFn){
  const items = await db.outbox.orderBy('createdAt').toArray();
  for(const it of items){
    try {
      await sendFn(it.type, it.payload);
      await db.outbox.delete(it.id);
    } catch (e: any) {
      await db.outbox.update(it.id, { tries: (it.tries || 0) + 1, lastError: String(e) });
    }
  }
}

export async function enqueue(type: string, payload: any){
  const item: QueueItem = {
    id: crypto.randomUUID(),
    type,
    payload,
    tries: 0,
    createdAt: Date.now()
  };
  await db.outbox.add(item);
}

export async function pendingCount(){
  return db.outbox.count();
}

