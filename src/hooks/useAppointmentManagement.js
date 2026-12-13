import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createAppointmentManagement } from '../utils/appointmentManagement.js';
import { getSession, subscribeSession } from '../utils/session.js';

export const useAppointmentManagement = (pendingCount) => {
  const { user, generation } = useSyncExternalStore(subscribeSession, getSession, getSession);
  const [initialPendingCount] = useState(pendingCount);
  const management = useMemo(() => createAppointmentManagement(user, generation, initialPendingCount), [user, generation, initialPendingCount]);
  const state = useSyncExternalStore(management.subscribe, management.getSnapshot, management.getSnapshot);
  const [editing, setEditing] = useState(null);
  const currentEditing = editing?.management === management ? editing : null;

  useEffect(() => management.start(), [management]);

  return {
    ...state,
    editingApp: currentEditing?.appointment ?? null,
    openEditModal: (appointment) => setEditing({ management, appointment }),
    closeEditModal: () => setEditing(current => current === currentEditing ? null : current),
    setFilter: management.setFilter,
    clearFilters: management.clearFilters,
    goToPage: management.goToPage,
    refreshData: management.refreshData,
    retryProviders: management.retryProviders,
  };
};
