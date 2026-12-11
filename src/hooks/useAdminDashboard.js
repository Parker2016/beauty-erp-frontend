// src/hooks/useAdminDashboard.js
import { useState, useEffect, useMemo, useSyncExternalStore } from 'react';
import { adminService } from '../services/admin'; 
import { useAuth } from './useAuth';
import { getDashboardDateRange } from '../utils/adminDashboard';
import { getAdminPermissions } from '../utils/adminPermissions';
import { getApiErrorMessage } from '../utils/error';
import { getSession, subscribeSession } from '../utils/session';
import { addCalendarDays, addCalendarMonths, getCalendarWeek, getTaipeiDate } from '../utils/taipeiDate';

const emptyAppointments = [];
const getSessionGeneration = () => getSession().generation;

export const useAdminDashboard = () => {
  const { user } = useAuth();
  const { canAccessBackOffice, canManageShop, shopId, staffProviderId } = getAdminPermissions(user);
  const [result, setResult] = useState(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [exportState, setExportState] = useState(null);
  const generation = useSyncExternalStore(subscribeSession, getSessionGeneration);
  const currentExport = exportState?.generation === generation ? exportState : null;
  
  const [providers, setProviders] = useState([]);
  const [providerError, setProviderError] = useState(null);

  // 視圖模式：預設為月視圖 ('month' | 'week')
  const [viewMode, setViewMode] = useState('month');

  const [managerProviderId, setSelectedProviderId] = useState('all');
  const selectedProviderId = canManageShop ? managerProviderId : String(staffProviderId ?? '');

  const [currentDate, setCurrentDate] = useState(getTaipeiDate);
  const [selection, setSelection] = useState(null);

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

  // 初始化載入美甲師清單
  useEffect(() => {
    if (!canManageShop) return;
    let active = true;
    const fetchProviders = async () => {
      try {
        const list = await adminService.getProviders(shopId);
        if (active) setProviders(list);
      } catch (error) {
        if (active) setProviderError(getApiErrorMessage(error, '無法載入美甲師清單。'));
      }
    };
    fetchProviders();
    return () => { active = false; };
  }, [canManageShop, shopId]);

  // 刷新核心數據（自動切換 月/週 請求區間）
  const { startDate, endDate } = getDashboardDateRange(viewMode, currentDate, weekDays);
  const query = useMemo(() => ({
    startDate, endDate, shopId, providerId: selectedProviderId, refreshCount
  }), [startDate, endDate, shopId, selectedProviderId, refreshCount]);

  useEffect(() => {
    if (!canAccessBackOffice) return;
    let active = true;
    const fetchDashboardData = async () => {
      const { startDate, endDate, providerId } = query;
      try {
        const [appointments, stats] = await adminService.getDashboardData(startDate, endDate, providerId);
        if (active) setResult({ query, appointments, stats });
      } catch (error) {
        if (active) setResult({ query, error: getApiErrorMessage(error, '無法載入後台數據，請稍後再試。') });
      }
    };
    fetchDashboardData();
    return () => { active = false; };
  }, [canAccessBackOffice, query]);

  // 智慧預選：當預約資料更新時保持或選擇第一筆
  const currentResult = result?.query === query ? result : null;
  const appointments = currentResult?.appointments ?? emptyAppointments;
  const defaultAppointment = selection?.appointments !== appointments && window.innerWidth >= 1024 ? appointments[0] : null;
  const selectedAppointment = appointments.find(app => app.id === selection?.id) ?? defaultAppointment ?? null;
  const setSelectedAppointment = (appointment) => setSelection({ id: appointment?.id, appointments });

  // 4. 智慧切換日期：依據當前模式切換月或週
  const navigateDate = (direction) => {
    setCurrentDate(prev => viewMode === 'month' ? addCalendarMonths(prev, direction) : addCalendarDays(prev, direction * 7));
  };

  const navigateWeek = (direction) => navigateDate(direction);

  const exportAppointments = async (fileFormat = 'xlsx') => {
    if (!canAccessBackOffice || currentExport?.loading || generation !== getSessionGeneration()) return;
    setExportState({ generation, loading: true });
    try {
      await adminService.exportAppointments({
        start_date: startDate,
        end_date: endDate,
        provider_id: selectedProviderId,
        file_format: fileFormat
      });
      if (generation === getSessionGeneration()) setExportState(null);
    } catch (error) {
      if (generation === getSessionGeneration()) {
        setExportState({ generation, error: getApiErrorMessage(error, '無法匯出預約總表，請稍後再試。') });
      }
    }
  };

  return {
    stats: currentResult?.stats,
    startDate,
    endDate,
    appointments,
    loading: canAccessBackOffice && currentResult === null,
    error: currentResult?.error || providerError,
    exportAppointments,
    isExporting: Boolean(currentExport?.loading),
    exportError: currentExport?.error,
    viewMode,
    setViewMode,
    currentDate,
    setCurrentDate,
    weekDays,
    monthDays,
    selectedAppointment,
    setSelectedAppointment,
    providers,
    selectedProviderId,
    setSelectedProviderId,
    navigateDate,
    navigateWeek,
    refreshData: () => setRefreshCount(count => count + 1)
  };
};
