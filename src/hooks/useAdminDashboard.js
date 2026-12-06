// src/hooks/useAdminDashboard.js
import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminService } from '../services/admin'; 
import { useAuth } from './useAuth';
import { getAdminPermissions } from '../utils/adminPermissions';
import { getApiErrorMessage } from '../utils/error';

const emptyAppointments = [];

export const useAdminDashboard = () => {
  const { user } = useAuth();
  const { canAccessBackOffice, canManageShop, shopId, staffProviderId } = getAdminPermissions(user);
  const [result, setResult] = useState(null);
  const [refreshCount, setRefreshCount] = useState(0);
  
  const [providers, setProviders] = useState([]);
  const [providerError, setProviderError] = useState(null);

  // 視圖模式：預設為月視圖 ('month' | 'week')
  const [viewMode, setViewMode] = useState('month');

  const [managerProviderId, setSelectedProviderId] = useState('all');
  const selectedProviderId = canManageShop ? managerProviderId : String(staffProviderId ?? '');

  const [currentDate, setCurrentDate] = useState(new Date());
  const [selection, setSelection] = useState(null);

  const safeFormatDate = useCallback((d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  // 根據目前 viewMode 動態計算 API 起訖日期
  const getDateRange = useCallback((date, mode) => {
    if (mode === 'month') {
      const year = date.getFullYear();
      const month = date.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0); // 取當月最後一天
      return { 
        startDate: safeFormatDate(firstDay), 
        endDate: safeFormatDate(lastDay) 
      };
    } else {
      // 週視圖：以週一為起始點
      const current = new Date(date);
      const day = current.getDay();
      const distanceToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(current.setDate(current.getDate() + distanceToMonday));
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { 
        startDate: safeFormatDate(monday), 
        endDate: safeFormatDate(sunday) 
      };
    }
  }, [safeFormatDate]);

  // 週視圖 7 天陣列
  const weekDays = useMemo(() => {
    const current = new Date(currentDate);
    const day = current.getDay();
    const distanceToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(current.setDate(current.getDate() + distanceToMonday));
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [currentDate]);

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
  const query = useMemo(() => ({
    ...getDateRange(currentDate, viewMode), shopId, providerId: selectedProviderId, refreshCount
  }), [currentDate, viewMode, getDateRange, shopId, selectedProviderId, refreshCount]);

  useEffect(() => {
    if (!canAccessBackOffice) return;
    let active = true;
    const fetchDashboardData = async () => {
      const { startDate, endDate, providerId } = query;
      try {
        const [appointments, stats] = await Promise.all([
          adminService.getCalendarAppointments(startDate, endDate, providerId),
          adminService.getDashboardStats(providerId)
        ]);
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
    setCurrentDate(prev => {
      const next = new Date(prev);
      if (viewMode === 'month') {
        next.setMonth(prev.getMonth() + direction);
      } else {
        next.setDate(prev.getDate() + direction * 7);
      }
      return next;
    });
  };

  const navigateWeek = (direction) => navigateDate(direction);

  return {
    stats: currentResult?.stats,
    appointments,
    loading: canAccessBackOffice && currentResult === null,
    error: currentResult?.error || providerError,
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
