import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { adminService } from '../services/admin';
import { getServiceGroup, groupServiceItems } from '../utils/bookingServices';
import { getApiErrorMessage } from '../utils/error';
import { buildServiceReorderItems, startServiceReorder } from '../utils/serviceOrdering';

export const useServiceManagement = () => {
  // 核心數據狀態
  const [services, setServices] = useState([]);
  const [providerOptions, setProviderOptions] = useState([]); 
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isReordering, setIsReordering] = useState(false);
  const writeLock = useRef(false);
  const servicesByGroup = useMemo(() => groupServiceItems(services), [services]);

  // 彈窗與表單本地狀態
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState(null); // null: 新增, 物件: 編輯
  const [formData, setFormData] = useState({
    name: '',
    price: '',
    duration_minutes: '',
    description: '',
    provider_ids: [] // 串接 Django Serializer 唯寫的欄位
  });

  /**
   * 讀取登入店家的服務品項與美甲師選單
   */
  const loadServiceData = useCallback(() => Promise.all([
    adminService.getServices(),
    adminService.getProviderOptions()
  ])
    .then(([servicesRes, providersRes]) => {
      setServices(servicesRes);
      setProviderOptions(providersRes);
      setError(null);
    })
    .catch(err => {
      console.error('Data loading error:', err);
      setError(getApiErrorMessage(err, '無法載入服務品項或美甲師選單。'));
    })
    .finally(() => setLoading(false)), []);

  // 組件掛載時自動初始化
  useEffect(() => {
    loadServiceData();
  }, [loadServiceData]);

  /**
   * 打開新增彈窗
   */
  const openCreateModal = () => {
    if (writeLock.current) return;
    setEditingService(null);
    setFormData({
      name: '',
      price: '',
      duration_minutes: '',
      description: '',
      provider_ids: []
    });
    setError(null);
    setIsModalOpen(true);
  };

  /**
   * 打開編輯彈窗：將後端 nested 的 providers 物件陣列轉化為前端表單所需的純 ID 陣列
   */
  const openEditModal = (service) => {
    if (writeLock.current) return;
    setEditingService(service);
    setFormData({
      name: service.name,
      // 確保價格欄位在 input[type=number] 中能正常呈現數字
      price: Math.floor(service.price) || '', 
      duration_minutes: service.duration_minutes || '',
      description: service.description || '',
      // 靈魂映射：將讀取到的 [{id:1, name:'Zoe'}] 映射為寫入所需的 [1]
      provider_ids: service.providers ? service.providers.map(p => p.id) : []
    });
    setError(null);
    setIsModalOpen(true);
  };

  /**
   * 處理多選複選框（Checkbox）的狀態增刪
   */
  const toggleProviderCheckbox = (providerId) => {
    setFormData(prev => {
      const isChecked = prev.provider_ids.includes(providerId);
      const newIds = isChecked
        ? prev.provider_ids.filter(id => id !== providerId) // 已勾選 -> 拔除
        : [...prev.provider_ids, providerId];              // 未勾選 -> 塞入
      return { ...prev, provider_ids: newIds };
    });
  };

  /**
   * 儲存登入店家的服務品項
   */
  const handleSave = async (e) => {
    e.preventDefault();
    if (writeLock.current) return;
    
    // 防呆驗證：必須指派至少一位美甲師才能上架服務
    if (formData.provider_ids.length === 0) {
      setError('請至少勾選指派一位授權美甲師！');
      return;
    }

    writeLock.current = true;
    setLoading(true);
    setError(null);
    try {
      if (editingService) {
        // 執行 PUT 覆蓋變更
        await adminService.updateService(editingService.id, formData);
      } else {
        // 執行 POST 新增品項
        await adminService.createService(formData);
      }
      
      await loadServiceData(); // 儲存成功後，重新刷榜
      setIsModalOpen(false);   // 關閉 Modal
    } catch (err) {
      console.error('Save service error:', err);
      setError(getApiErrorMessage(err, '儲存失敗，請檢查參數格式。'));
    } finally {
      writeLock.current = false;
      setLoading(false);
    }
  };

  /**
   * 刪除/下架品項：對齊 adminService.deleteService(id)
   */
  const handleDelete = async (id) => {
    if (writeLock.current || !window.confirm('警告：確定要永久下架此服務品項嗎？下架後客戶將無法在前端預約。')) return;
    
    writeLock.current = true;
    setLoading(true);
    setError(null);
    try {
      await adminService.deleteService(id);
      await loadServiceData(); // 重新刷榜
    } catch (err) {
      console.error('Delete service error:', err);
      setError(getApiErrorMessage(err, '刪除失敗，請稍後再試。'));
    } finally {
      writeLock.current = false;
      setLoading(false);
    }
  };

  const moveService = async (service, direction) => {
    if (loading || isModalOpen) return;
    const group = servicesByGroup.get(getServiceGroup(service)) ?? [];
    const items = buildServiceReorderItems(group, service.id, direction);
    const pending = startServiceReorder(items, writeLock, adminService.reorderServices, adminService.getServices);
    if (!pending) return;

    setIsReordering(true);
    setError(null);
    try {
      setServices(await pending);
    } catch (err) {
      setError(getApiErrorMessage(err, '無法更新服務排序，請稍後再試。'));
    } finally {
      setIsReordering(false);
    }
  };

  return {
    services,
    servicesByGroup,
    providerOptions,
    loading,
    error,
    isReordering,
    moveService,
    isModalOpen,
    setIsModalOpen,
    formData,
    setFormData,
    editingService,
    openCreateModal,
    openEditModal,
    toggleProviderCheckbox,
    handleSave,
    handleDelete,
    refreshData: loadServiceData
  };
};
