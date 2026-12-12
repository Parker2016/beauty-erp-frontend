// src/hooks/useAdminDashboard.js
import { useState, useEffect, useMemo, useSyncExternalStore } from 'react';
import { getDashboardDateRange, getSelectedCalendarEvent } from '../utils/adminDashboard';
import { createAdminDashboardRequests } from '../utils/adminDashboardRequests';
import { getAdminPermissions } from '../utils/adminPermissions';
import { getSession, subscribeSession } from '../utils/session';
import { addCalendarDays, addCalendarMonths, getCalendarWeek, getTaipeiDate } from '../utils/taipeiDate';

const emptyAppointments = [];
const emptyProviders = [];

export const useAdminDashboard = () => {
  const { user, generation } = useSyncExternalStore(subscribeSession, getSession, getSession);
  const { canAccessBackOffice, canManageShop, staffProviderId } = getAdminPermissions(user);
  const dashboard = useMemo(() => createAdminDashboardRequests(user, generation), [user, generation]);
  const state = useSyncExternalStore(dashboard.subscribe, dashboard.getSnapshot, dashboard.getSnapshot);

  // 視圖模式：預設為月視圖 ('month' | 'week')
  const [viewMode, setViewMode] = useState('month');

  const [currentDate, setCurrentDate] = useState(getTaipeiDate);

  const weekDays = useMemo(() => getCalendarWeek(currentDate), [currentDate]);

  // 💡 3. 月視圖日曆網格矩陣（含星期一開頭的留白 padding）
  const monthDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 (週日) ~ 6 (週六)
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    // 將週日轉為索引 6，週一為 0
    const startOffset = firstDayIndex === 0 ? 6 : firstDayIndex - 1;
    const days = Array(startOffset).fill(null);

    for (let i = 1; i <= daysInMonth; i++) {
      days.push(new Date(year, month, i));
    }
    return days;
  }, [currentDate]);

  const { startDate, endDate } = getDashboardDateRange(viewMode, currentDate, weekDays);
  useEffect(() => dashboard.start(), [dashboard]);
  useEffect(() => {
    dashboard.setDateRange(startDate, endDate);
  }, [dashboard, startDate, endDate]);

  const matchesRange = startDate === state.startDate && endDate === state.endDate;
  const appointments = (matchesRange && state.calendar.data) || emptyAppointments;
  const selectedAppointment = getSelectedCalendarEvent(appointments, state.selectedEventKey, globalThis.window?.innerWidth >= 1024);

  // 4. 智慧切換日期：依據當前模式切換月或週
  const navigateDate = (direction) => {
    setCurrentDate(prev => viewMode === 'month' ? addCalendarMonths(prev, direction) : addCalendarDays(prev, direction * 7));
  };

  return {
    user,
    staffProviderId,
    stats: matchesRange ? state.stats.data : undefined,
    startDate,
    endDate,
    appointments,
    calendarLoading: canAccessBackOffice && (!matchesRange || Boolean(state.calendar.loading)),
    statsLoading: canAccessBackOffice && (!matchesRange || Boolean(state.stats.loading)),
    calendarError: matchesRange ? state.calendar.error : undefined,
    statsError: matchesRange ? state.stats.error : undefined,
    providerError: state.providers.error,
    exportAppointments: matchesRange ? dashboard.exportAppointments : undefined,
    isExporting: Boolean(state.exportState.loading),
    exportError: state.exportState.error,
    viewMode,
    setViewMode,
    currentDate,
    weekDays,
    monthDays,
    selectedAppointment,
    setSelectedAppointment: dashboard.selectCalendarEvent,
    editingAppointment: state.editing?.appointment,
    openEditModal: dashboard.openEditModal,
    closeEditModal: () => dashboard.closeEditModal(state.editing),
    providers: state.providers.data ?? emptyProviders,
    selectedProviderId: state.selectedProviderId,
    setSelectedProviderId: dashboard.setSelectedProviderId,
    navigateDate,
    refreshData: dashboard.refreshData,
    refreshCalendar: dashboard.refreshCalendar,
    canCreateScheduleBlock: canAccessBackOffice && (!canManageShop || Boolean(state.providers.data?.length)),
    scheduleBlockDialog: state.scheduleBlockDialog,
    openScheduleBlockCreate: dashboard.openScheduleBlockCreate,
    openScheduleBlockEdit: dashboard.openScheduleBlockEdit,
    openScheduleBlockDelete: dashboard.openScheduleBlockDelete,
    closeScheduleBlockDialog: dashboard.closeScheduleBlockDialog,
    changeScheduleBlockField: dashboard.changeScheduleBlockField,
    submitScheduleBlock: dashboard.submitScheduleBlock,
  };
};
