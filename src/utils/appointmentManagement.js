import { adminService } from '../services/admin.js';
import { getAdminPermissions } from './adminPermissions.js';
import { getApiErrorMessage } from './error.js';
import { getSession } from './session.js';

const emptyFilters = Object.freeze({ providerId: '', status: '', startDate: '', endDate: '' });

export const createAppointmentManagement = (user, generation, initialPendingCount = 0) => {
  const { canAccessBackOffice, canManageShop } = getAdminPermissions(user);
  const initialFilters = initialPendingCount > 0 ? { ...emptyFilters, status: 'PENDING' } : emptyFilters;
  const listeners = new Set();
  let state = {
    filters: initialFilters, page: 1, count: 0, totalPages: 1, appointments: [],
    loading: canAccessBackOffice, error: null, dateError: null,
    canManageShop, providers: [], providersLoading: canManageShop, providersError: null,
  };
  let active = false;
  let sequence = 0;
  let listRequest;
  let providersRequest;

  const isCurrentSession = () => active && generation === getSession().generation;
  const isCurrentRequest = (request, latest) => (
    isCurrentSession() && request.id === latest.id && !request.controller.signal.aborted
  );
  const update = (changes) => {
    state = { ...state, ...changes };
    listeners.forEach(listener => listener());
  };

  const loadAppointments = async (filters, requestedPage) => {
    if (!canAccessBackOffice || !isCurrentSession()) return;
    listRequest?.controller.abort();

    const { providerId, status, startDate, endDate } = filters;
    const dateError = startDate && endDate && startDate > endDate ? '結束日期不可早於開始日期。' : null;
    update({
      filters, page: requestedPage, count: 0, totalPages: 1, appointments: [],
      dateError, loading: !dateError, error: null,
    });
    if (dateError) return;

    const request = { id: ++sequence, controller: new AbortController() };
    listRequest = request;
    let page = requestedPage;

    // 每次退頁都降低頁碼，同一個請求只會沿用原篩選條件往前查。
    while (isCurrentRequest(request, listRequest)) {
      try {
        const data = await adminService.getPaginatedAppointmentsWithRecords({
          provider_id: canManageShop ? providerId : undefined,
          status, start_date: startDate, end_date: endDate, page,
        }, request.controller.signal);
        if (!isCurrentRequest(request, listRequest)) return;

        if (page > 1 && data.results.length === 0) {
          page = data.count === 0 ? 1 : Math.min(page - 1, data.total_pages);
          update({ page });
          continue;
        }
        update({
          appointments: data.results, page: data.page, count: data.count,
          totalPages: data.total_pages, loading: false,
        });
        return;
      } catch (error) {
        if (!isCurrentRequest(request, listRequest)) return;
        const info = error.response?.data;
        if (error.response?.status === 404 && info?.code === 'page_out_of_range'
          && Number.isInteger(info.total_pages) && info.total_pages >= 1 && info.total_pages < page) {
          page = info.total_pages;
          update({ page });
          continue;
        }
        update({ loading: false, error: getApiErrorMessage(error, '無法載入預約與施作紀錄，請稍後再試。') });
        return;
      }
    }
  };

  const refreshData = () => loadAppointments(state.filters, state.page);

  const retryProviders = async () => {
    if (!canManageShop || !isCurrentSession()) return;
    providersRequest?.controller.abort();
    const request = { id: ++sequence, controller: new AbortController() };
    providersRequest = request;
    update({ providersLoading: true, providersError: null });
    try {
      const providers = await adminService.getProviderOptions(request.controller.signal);
      if (isCurrentRequest(request, providersRequest)) update({ providers, providersLoading: false });
    } catch (error) {
      if (isCurrentRequest(request, providersRequest)) {
        update({ providersLoading: false, providersError: getApiErrorMessage(error, '無法載入人員清單。') });
      }
    }
  };

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => {
      active = true;
      refreshData();
      retryProviders();
      return () => {
        active = false;
        listRequest?.controller.abort();
        providersRequest?.controller.abort();
      };
    },
    setFilter: (field, value) => loadAppointments({ ...state.filters, [field]: value }, 1),
    clearFilters: () => loadAppointments(emptyFilters, 1),
    goToPage: (page) => {
      if (!state.loading && !state.error && !state.dateError && page >= 1 && page <= state.totalPages && page !== state.page) {
        return loadAppointments(state.filters, page);
      }
    },
    refreshData,
    retryProviders,
  };
};
