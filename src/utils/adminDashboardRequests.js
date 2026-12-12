import { adminService } from '../services/admin.js';
import { canEditCalendarAppointment, getAdminPermissions } from './adminPermissions.js';
import { getApiErrorMessage } from './error.js';
import { getSession } from './session.js';

export const createAdminDashboardRequests = (user, generation) => {
  const { canAccessBackOffice, canManageShop, staffProviderId } = getAdminPermissions(user);
  const personalProviderId = staffProviderId ? String(staffProviderId) : '';
  let state = {
    startDate: null,
    endDate: null,
    selectedProviderId: canManageShop ? 'all' : personalProviderId,
    calendar: {},
    stats: {},
    providers: {},
    exportState: {},
    editing: null,
  };
  let active = false;
  const listeners = new Set();
  const requests = {};

  const isCurrentSession = () => active && generation === getSession().generation;
  const update = (changes) => {
    state = { ...state, ...changes };
    listeners.forEach(listener => listener());
  };

  const load = async (resource, read, errorMessage) => {
    if (!canAccessBackOffice || !isCurrentSession()) return;
    requests[resource]?.abort();
    const controller = new AbortController();
    requests[resource] = controller;
    update({ [resource]: { loading: true } });
    try {
      const data = await read(controller.signal);
      if (isCurrentSession() && !controller.signal.aborted) update({ [resource]: { data } });
    } catch (error) {
      if (isCurrentSession() && !controller.signal.aborted) {
        update({ [resource]: { error: getApiErrorMessage(error, errorMessage) } });
      }
    }
  };

  const getStatsProviderId = () => canManageShop ? state.selectedProviderId : personalProviderId;
  const loadCalendar = () => load('calendar', signal => adminService.getCalendarAppointments(
    state.startDate, state.endDate, state.selectedProviderId, { availability: !canManageShop, signal },
  ), '無法載入行事曆，請稍後再試。');
  const loadStats = () => load('stats', signal => adminService.getDashboardStats(
    state.startDate, state.endDate, getStatsProviderId(), signal,
  ), '無法載入營運統計，請稍後再試。');
  const refreshData = () => Promise.all([loadCalendar(), loadStats()]);

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => {
      active = true;
      load('providers', signal => adminService.getProviderOptions(signal, { availability: true }), '無法載入人員清單。');
      if (state.startDate) refreshData();
      return () => {
        active = false;
        Object.values(requests).forEach(controller => controller.abort());
      };
    },
    setDateRange: (startDate, endDate) => {
      if (!isCurrentSession() || (state.startDate === startDate && state.endDate === endDate)) return;
      update({ startDate, endDate, calendar: {}, stats: {} });
      return refreshData();
    },
    setSelectedProviderId: (selectedProviderId) => {
      if (!isCurrentSession() || state.selectedProviderId === selectedProviderId) return;
      if (canManageShop) {
        update({ selectedProviderId, calendar: {}, stats: {} });
        return refreshData();
      }
      update({ selectedProviderId, calendar: {} });
      return loadCalendar();
    },
    refreshData,
    openEditModal: (appointment) => {
      if (isCurrentSession() && canEditCalendarAppointment(user, appointment)) update({ editing: { appointment } });
    },
    closeEditModal: (editing) => {
      if (isCurrentSession() && state.editing === editing) update({ editing: null });
    },
    exportAppointments: async (fileFormat = 'xlsx') => {
      if (!canAccessBackOffice || !isCurrentSession() || state.exportState.loading || !state.startDate) return;
      update({ exportState: { loading: true } });
      try {
        await adminService.exportAppointments({
          start_date: state.startDate,
          end_date: state.endDate,
          provider_id: getStatsProviderId(),
          file_format: fileFormat,
        });
        if (isCurrentSession()) update({ exportState: {} });
      } catch (error) {
        if (isCurrentSession()) {
          update({ exportState: { error: getApiErrorMessage(error, '無法匯出預約，請稍後再試。') } });
        }
      }
    },
  };
};
