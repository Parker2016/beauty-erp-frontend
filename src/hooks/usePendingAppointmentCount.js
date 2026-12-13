import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { adminService } from '../services/admin.js';
import { getSession, subscribeSession } from '../utils/session.js';

export const createPendingAppointmentCount = (generation) => {
  const listeners = new Set();
  let count = 0;
  let request;
  let active = false;

  const isCurrentSession = () => generation === getSession().generation;
  const updateCount = (nextCount) => {
    if (count === nextCount) return;
    count = nextCount;
    listeners.forEach(listener => listener());
  };

  const refresh = async () => {
    if (!active || !isCurrentSession()) return;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    try {
      const nextCount = await adminService.getPendingAppointmentCount({ signal: controller.signal });
      if (active && isCurrentSession() && !controller.signal.aborted) updateCount(nextCount);
    } catch {
      // 通知讀取失敗時保留目前的數字，讓後台可繼續操作。
    } finally {
      if (request === controller) request = undefined;
    }
  };

  return {
    getSnapshot: () => isCurrentSession() ? count : 0,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    start: () => {
      active = true;
      const unsubscribe = subscribeSession(() => {
        if (isCurrentSession()) return;
        request?.abort();
        updateCount(0);
      });
      refresh();
      return () => {
        active = false;
        request?.abort();
        unsubscribe();
      };
    },
    refresh,
  };
};

export const usePendingAppointmentCount = (enabled) => {
  const { generation } = useSyncExternalStore(subscribeSession, getSession, getSession);
  const counter = useMemo(() => createPendingAppointmentCount(generation), [generation]);
  const pendingCount = useSyncExternalStore(counter.subscribe, counter.getSnapshot, counter.getSnapshot);
  useEffect(() => {
    if (enabled) return counter.start();
  }, [counter, enabled]);

  return { pendingCount: enabled ? pendingCount : 0, refreshPendingCount: counter.refresh, generation };
};
