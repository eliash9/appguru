import { useEffect, useState } from 'react';
import { pendingCount } from './outbox';
import { db } from '@db/db';

export function usePendingCount(){
  const [n, setN] = useState(0);
  useEffect(() => {
    let mounted = true;
    const update = async () => {
      const c = await pendingCount();
      if (mounted) setN(c);
    };
    update();
    const sub = db.outbox.hook('creating', () => setTimeout(update, 0));
    const sub2 = db.outbox.hook('deleting', () => setTimeout(update, 0));
    const sub3 = db.outbox.hook('updating', () => setTimeout(update, 0));
    const i = setInterval(update, 2000);
    return () => { mounted = false; db.outbox.hook('creating').unsubscribe(sub); db.outbox.hook('deleting').unsubscribe(sub2); db.outbox.hook('updating').unsubscribe(sub3); clearInterval(i); };
  }, []);
  return n;
}

