import { adminService } from '../services/admin.js';
import { getCalendarEventKey } from './adminDashboard.js';
import { canEditCalendarAppointment, canEditCalendarScheduleBlock, getAdminPermissions } from './adminPermissions.js';
import { getApiErrorMessage } from './error.js';
import { buildScheduleBlockPayload, getScheduleBlockForm, getScheduleBlockWriteError } from './scheduleBlockForm.js';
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
    selectedEventKey: undefined,
    scheduleBlockDialog: null,
  };
  let active = false;
  const listeners = new Set();
  const requests = {};

  const isCurrentSession = () => active && generation === getSession().generation;
  const update = (changes) => {
    state = { ...state, ...changes };
    listeners.forEach(listener => listener());
  };

  const load = async (resource, read, errorMessage, errorPrefix = '') => {
    if (!canAccessBackOffice || !isCurrentSession()) return;
    requests[resource]?.abort();
    const controller = new AbortController();
    requests[resource] = controller;
    update({ [resource]: { loading: true } });
    try {
      const data = await read(controller.signal);
      if (isCurrentSession() && !controller.signal.aborted) {
        const changes = { [resource]: { data } };
        if (resource === 'calendar' && state.selectedEventKey) {
          const key = state.selectedEventKey;
          const dialog = state.scheduleBlockDialog;
          const savingSelection = dialog?.mode === 'edit' && dialog.pending && getCalendarEventKey(dialog.block) === key;
          if (!savingSelection && !data.some(event => getCalendarEventKey(event) === key)) {
            changes.selectedEventKey = key.startsWith('block:') ? null : undefined;
          }
        }
        update(changes);
      }
    } catch (error) {
      if (isCurrentSession() && !controller.signal.aborted) {
        update({ [resource]: { error: errorPrefix + getApiErrorMessage(error, errorMessage) } });
      }
    }
  };

  const getStatsProviderId = () => canManageShop ? state.selectedProviderId : personalProviderId;
  const loadCalendar = (afterWrite = false) => state.startDate && load('calendar', signal => adminService.getCalendarAppointments(
    state.startDate, state.endDate, state.selectedProviderId, { availability: !canManageShop, signal },
  ), '無法載入行事曆，請稍後再試。', afterWrite ? '行程已變更。' : '');
  const loadStats = () => load('stats', signal => adminService.getDashboardStats(
    state.startDate, state.endDate, getStatsProviderId(), signal,
  ), '無法載入營運統計，請稍後再試。');
  const refreshData = () => Promise.all([loadCalendar(), loadStats()]);

  const openScheduleBlockDialog = (mode, block) => {
    if (!isCurrentSession() || state.scheduleBlockDialog || !canEditCalendarScheduleBlock(user, block)) return;
    update({
      selectedEventKey: getCalendarEventKey(block),
      scheduleBlockDialog: { mode, block, form: mode === 'edit' ? getScheduleBlockForm({ block }) : null },
    });
  };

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
    refreshCalendar: () => loadCalendar(),
    selectCalendarEvent: event => {
      if (isCurrentSession()) update({ selectedEventKey: getCalendarEventKey(event) ?? null });
    },
    openEditModal: (appointment) => {
      if (isCurrentSession() && canEditCalendarAppointment(user, appointment)) update({ editing: { appointment } });
    },
    closeEditModal: (editing) => {
      if (isCurrentSession() && state.editing === editing) update({ editing: null });
    },
    openScheduleBlockCreate: date => {
      if (!isCurrentSession() || !canAccessBackOffice || state.scheduleBlockDialog) return;
      const providers = state.providers.data ?? [];
      if (canManageShop && !providers.length) return;
      const providerId = canManageShop
        ? providers.find(provider => String(provider.id) === state.selectedProviderId)?.id
        : staffProviderId;
      update({ scheduleBlockDialog: { mode: 'create', form: getScheduleBlockForm({ date, providerId }) } });
    },
    openScheduleBlockEdit: block => openScheduleBlockDialog('edit', block),
    openScheduleBlockDelete: block => openScheduleBlockDialog('delete', block),
    closeScheduleBlockDialog: () => {
      if (isCurrentSession() && !state.scheduleBlockDialog?.pending) update({ scheduleBlockDialog: null });
    },
    changeScheduleBlockField: (field, value) => {
      const dialog = state.scheduleBlockDialog;
      if (!isCurrentSession() || !dialog?.form || dialog.pending || !Object.hasOwn(dialog.form, field)) return;
      if (staffProviderId && field === 'provider_id') return;
      const fieldErrors = { ...dialog.fieldErrors };
      delete fieldErrors[field];
      update({ scheduleBlockDialog: { ...dialog, form: { ...dialog.form, [field]: value }, fieldErrors } });
    },
    submitScheduleBlock: async () => {
      const dialog = state.scheduleBlockDialog;
      if (!isCurrentSession() || !dialog || dialog.pending) return;
      const { mode, block, form } = dialog;
      const { payload, fieldErrors } = form ? buildScheduleBlockPayload(form, staffProviderId) : {};
      if (fieldErrors) {
        update({ scheduleBlockDialog: { ...dialog, fieldErrors, error: undefined } });
        return;
      }

      const controller = new AbortController();
      requests.scheduleBlock = controller;
      update({ scheduleBlockDialog: { ...dialog, pending: true, error: undefined, fieldErrors: undefined } });
      try {
        if (!isCurrentSession() || controller.signal.aborted) return;
        if (mode === 'delete') await adminService.deleteScheduleBlock(block.id, controller.signal);
        else if (mode === 'edit') await adminService.updateScheduleBlock(block.id, payload, controller.signal);
        else await adminService.createScheduleBlock(payload, controller.signal);
        if (!isCurrentSession() || controller.signal.aborted) return;

        const changes = { scheduleBlockDialog: null };
        if (mode === 'delete' && state.selectedEventKey === getCalendarEventKey(block)) changes.selectedEventKey = null;
        update(changes);
        await loadCalendar(true);
      } catch (error) {
        if (!isCurrentSession() || controller.signal.aborted) return;
        const fallback = mode === 'delete' ? '無法刪除個人行程，請稍後再試。' : '無法儲存個人行程，請稍後再試。';
        update({ scheduleBlockDialog: { ...dialog, pending: false, ...getScheduleBlockWriteError(error, form, fallback) } });
      }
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
