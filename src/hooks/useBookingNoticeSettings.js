import { useEffect, useRef, useState } from 'react';
import { adminService } from '../services/admin';
import { getBookingNoticeFieldErrors, readAdminBookingNotice } from '../utils/bookingNotice';
import { getApiErrorMessage } from '../utils/error';

export function useBookingNoticeSettings() {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const writeRequest = useRef(null);
  const current = loaded?.attempt === attempt ? loaded : null;
  const data = current?.data;

  useEffect(() => {
    const controller = new AbortController();
    adminService.getBookingNotice(controller.signal).then(readAdminBookingNotice).then(data => {
      if (!controller.signal.aborted) setLoaded({ attempt, data });
    }).catch(error => {
      if (!controller.signal.aborted) {
        setLoaded({ attempt, error: getApiErrorMessage(error, '無法載入預約注意事項，請重試。') });
      }
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => () => writeRequest.current?.abort(), []);

  const write = async (action, content) => {
    if (!data || writeRequest.current) return false;
    const controller = new AbortController();
    writeRequest.current = controller;
    const label = action === 'save' ? '儲存變更' : '恢復系統預設';
    setPending(action);
    setFeedback(null);
    try {
      const next = action === 'save'
        ? readAdminBookingNotice(await adminService.saveBookingNotice(content, controller.signal))
        : await adminService.resetBookingNotice(controller.signal).then(() => ({
          ...data, content: data.default_content, is_customized: false, updated_at: null,
        }));
      if (controller.signal.aborted) return false;
      setLoaded({ attempt, data: next });
      setFeedback({ text: action === 'save' ? '已儲存預約注意事項。' : '已恢復系統預設。' });
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        setFeedback({
          error: true,
          text: getApiErrorMessage(error, `無法${label}，請再試一次。`),
          fields: getBookingNoticeFieldErrors(error.response?.data),
        });
      }
      return false;
    } finally {
      if (writeRequest.current === controller) {
        writeRequest.current = null;
        if (!controller.signal.aborted) setPending(null);
      }
    }
  };

  return {
    data, error: current?.error, isLoading: !current, pending, feedback,
    clearFeedback: () => setFeedback(null),
    reload: () => setAttempt(value => value + 1),
    save: content => write('save', content),
    reset: () => write('reset'),
  };
}
