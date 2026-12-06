// src/hooks/useAppointmentManagement.js
import { useState, useEffect, useCallback } from 'react';
import { adminService } from '../services/admin';
import { getApiErrorMessage } from '../utils/error';

export const useAppointmentManagement = () => {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 控制彈窗與當前編輯中的預約
  const [editingApp, setEditingApp] = useState(null);

  // 撈取資料大腦
  const loadAppointments = useCallback(() => adminService.getAppointmentsWithRecords()
    .then(data => {
      setAppointments(data);
      setError(null);
    })
    .catch(err => setError(getApiErrorMessage(err, '無法載入預約與施作紀錄，請稍後再試。')))
    .finally(() => setLoading(false)), []);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const openEditModal = (app) => {
    setEditingApp(app);
  };

  const refreshData = () => {
    setLoading(true);
    setError(null);
    return loadAppointments();
  };

  return {
    appointments,
    loading,
    error,
    editingApp,
    setEditingApp,
    openEditModal,
    refreshData
  };
};
