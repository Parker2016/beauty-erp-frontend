import { useEffect, useState } from 'react';
import { bookingService } from '../services/booking';
import { validateBookingNotice } from '../utils/bookingNotice';

const loading = { status: 'loading', content: null };

export function usePublicBookingNotice(shopId) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const resolve = result => {
      if (!controller.signal.aborted) setResult({ shopId, ...result });
    };
    bookingService.getBookingNotice(shopId, controller.signal).then(data => {
      const { content, errors } = validateBookingNotice(data?.content);
      resolve(Object.keys(errors).length ? { status: 'failed' } : { status: 'ready', content });
    }).catch(error => {
      const missing = error.response?.status === 404 && error.response?.data?.code === 'shop_not_found';
      resolve({ status: missing ? 'missing' : 'failed' });
    });
    return () => controller.abort();
  }, [shopId]);

  return result?.shopId === shopId ? result : loading;
}
