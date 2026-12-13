import { useEffect, useSyncExternalStore } from 'react';
import { replyTemplates } from '../utils/replyTemplates.js';

export const useReplyTemplates = () => {
  const state = useSyncExternalStore(replyTemplates.subscribe, replyTemplates.getSnapshot, replyTemplates.getSnapshot);
  const { scopeKey } = state;

  useEffect(() => {
    if (scopeKey) void replyTemplates.reload();
  }, [scopeKey]);

  return state;
};
