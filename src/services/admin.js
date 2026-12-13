// src/services/admin.js
import http from '../utils/http.js';
import { getSession } from '../utils/session.js';

const paginatedAppointmentsPath = 'admin/appointments-records/paginated/';
const replyTemplatesPath = 'admin/reply-templates/';
const replyTemplatePath = (templateKey) => replyTemplatesPath + encodeURIComponent(templateKey) + '/';

const dashboardParams = (startDate, endDate, providerId) => ({
  start_date: startDate,
  end_date: endDate,
  ...(providerId && providerId !== 'all' ? { provider_id: providerId } : {})
});

let activeAppointmentExport;

const downloadAppointmentFile = async ({ start_date, end_date, provider_id, file_format = 'xlsx' }, generation) => {
  let blob;
  try {
    blob = await http.get('admin/appointments/export/', {
      params: { ...dashboardParams(start_date, end_date, provider_id), file_format },
      responseType: 'blob'
    });
  } catch (error) {
    if (getSession().generation !== generation) return;
    const errorBlob = error.response?.data;
    if (errorBlob instanceof Blob && (!errorBlob.type || /\bjson\b/i.test(errorBlob.type))) {
      try {
        error.response.data = JSON.parse(await errorBlob.text());
      } catch {
        // 無法解碼時保留原 HTTP 錯誤，讓畫面使用預設訊息。
      }
    }
    if (getSession().generation === generation) throw error;
    return;
  }

  if (getSession().generation !== generation) return;
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = `預約總表_${start_date}_${end_date}.${file_format}`;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
};

const exportAppointments = (params) => {
  const { generation } = getSession();
  if (activeAppointmentExport?.generation === generation) return activeAppointmentExport.promise;

  const promise = downloadAppointmentFile(params, generation).finally(() => {
    if (activeAppointmentExport?.promise === promise) activeAppointmentExport = undefined;
  });
  activeAppointmentExport = { generation, promise };
  return promise;
};

/**
 * 業主後台管理核心 API 服務模組
 */
export const adminService = {
  // =========================================================================
  // 1. 營運看板與行事曆 (Dashboard & Calendar)
  // =========================================================================

  /**
   * 取得指定日期區間內的預約、個人行程及占用區段
   * @param {string} startDate - 開始日期 (格式：'YYYY-MM-DD')
   * @param {string} endDate - 結束日期 (格式：'YYYY-MM-DD')
   * @param {string|number} [providerId='all'] - 美甲師 ID (選填，預設 'all')
   * @param {{availability?: boolean, signal?: AbortSignal}} [options] - 員工占用視角與取消訊號
   * @returns {Promise<Array>} 日曆事件清單
   */
  getCalendarAppointments: (startDate, endDate, providerId = 'all', { availability = false, signal } = {}) =>
    http.get('admin/calendar/', {
      params: {
        ...dashboardParams(startDate, endDate, providerId),
        include_blocks: '1',
        ...(availability ? { provider_id: providerId, view: 'availability' } : {}),
      },
      signal,
    }),

  createScheduleBlock: (data, signal) => http.post('admin/schedule-blocks/', data, { signal }),
  updateScheduleBlock: (id, data, signal) => http.patch(`admin/schedule-blocks/${id}/`, data, { signal }),
  deleteScheduleBlock: (id, signal) => http.delete(`admin/schedule-blocks/${id}/`, { signal }),

  /**
   * 取得指定日期區間的營收與預約指標
   * @param {string} startDate - 開始日期 (格式：'YYYY-MM-DD')
   * @param {string} endDate - 結束日期 (格式：'YYYY-MM-DD')
   * @param {string|number} [providerId='all'] - 美甲師 ID (選填，預設 'all')
   * @returns {Promise<Object>} 營收統計數據物件
   */
  getDashboardStats: (startDate, endDate, providerId = 'all', signal) =>
    http.get('admin/stats/', { params: dashboardParams(startDate, endDate, providerId), signal }),

  exportAppointments,

  // =========================================================================
  // 2. 預約單與施作紀錄管理 (Appointments & Records)
  // =========================================================================

  /**
   * 撈取全店的預約單列表（包含巢狀的 1:1 施作紀錄、美甲師、顧客資料）
   * @returns {Promise<Array>} 預約單與施作紀錄綜合清單
   */
  getAppointmentsWithRecords: () => {
    return http.get('admin/appointments-records/');
  },

  getPendingAppointmentCount: async ({ signal } = {}) => {
    const data = await http.get(paginatedAppointmentsPath, {
      params: { status: 'PENDING', page_size: 1 },
      signal,
    });
    const rawCount = data?.count;
    const count = typeof rawCount === 'number' || typeof rawCount === 'string' ? Number(rawCount) : 0;
    return Number.isSafeInteger(count) && count > 0 ? count : 0;
  },

  getPaginatedAppointmentsWithRecords: async ({
    provider_id, status, start_date, end_date, page = 1, page_size = 20,
  } = {}, signal) => {
    const data = await http.get(paginatedAppointmentsPath, {
      params: {
        page,
        page_size,
        ...(provider_id && provider_id !== 'all' ? { provider_id } : {}),
        ...(status ? { status } : {}),
        ...(start_date ? { start_date } : {}),
        ...(end_date ? { end_date } : {}),
      },
      signal,
    });
    if (!Array.isArray(data?.results) || !Number.isInteger(data.count) || data.count < 0
      || !Number.isInteger(data.page) || data.page < 1 || !Number.isInteger(data.total_pages) || data.total_pages < 1) {
      throw new Error('預約列表分頁資料格式錯誤。');
    }
    return data;
  },

  getAppointmentWithRecord: (appointmentId, signal) => {
    return http.get(`admin/appointments-records/${appointmentId}/`, { signal });
  },

  /**
   * 聯合更新預約單狀態與施作紀錄 (色號、款式說明、成果照片網址等)
   * @param {number} appointmentId - 預約單 ID
   * @param {Object} data - 更新內容 (例如：{ record: { materials_note: 'P-24' } })
   * @returns {Promise<Object>} 更新後的預約紀錄物件
   */
  updateAppointmentWithRecord: (appointmentId, data) => {
    return http.patch(`admin/appointments-records/${appointmentId}/`, data);
  },

  getReplyTemplates: (signal) => http.get(replyTemplatesPath, { signal }),
  saveReplyTemplate: (templateKey, content) => http.put(replyTemplatePath(templateKey), { content }),
  resetReplyTemplate: (templateKey) => http.delete(replyTemplatePath(templateKey)),
  getBookingNotice: (signal) => http.get('admin/booking-notice/', { signal }),
  saveBookingNotice: (content, signal) => http.put('admin/booking-notice/', { content }, { signal }),
  resetBookingNotice: (signal) => http.delete('admin/booking-notice/', { signal }),

  // =========================================================================
  // 3. 美甲師/服務人員管理 (Provider CRUD)
  // =========================================================================

  /**
   * 取得全店所有美甲師/服務人員名冊
   * @param {number} shopId - 登入者的店家 ID
   * @returns {Promise<Array>} 美甲師物件列表
   */
  getProviders: async (shopId) => {
    if (!shopId) throw new Error('缺少店家識別。');
    return http.get('providers/', {
      params: { shop_id: shopId }
    });
  },

  /**
   * 新增美甲師/服務人員
   * @param {Object} data - { name: 'Zoe', is_manager: false }
   * @returns {Promise<Object>} 新增成功的美甲師物件
   */
  createProvider: (data) => {
    return http.post('providers/', data);
  },

  /**
   * 編輯美甲師/服務人員資料 (名稱、是否升任店長等)
   * @param {number} id - 美甲師 ID
   * @param {Object} data - 要修改的欄位資料
   * @returns {Promise<Object>} 更新後的美甲師物件
   */
  updateProvider: (id, data) => {
    return http.patch(`providers/${id}/`, data);
  },

  /**
   * 刪除/編制下架美甲師
   * @param {number} id - 美甲師 ID
   * @returns {Promise<void>}
   */
  deleteProvider: (id) => {
    return http.delete(`providers/${id}/`);
  },

  // =========================================================================
  // 4. 服務品項與菜單管理 (ServiceItem CRUD & Options)
  // =========================================================================

  /**
   * 取得該店家所有服務品項列表 (主服務 + 加購項)
   * @returns {Promise<Array>} 服務品項清單
   */
  getServices: () => {
    return http.get('admin/services/');
  },

  reorderServices: (items) => {
    return http.post('admin/services/reorder/', { items });
  },

  /**
   * 上架新服務品項
   * @param {Object} data - { name, price, duration_minutes, description, is_addon, provider_ids: [1, 2] }
   * @returns {Promise<Object>} 新建成功的服務品項物件
   */
  createService: (data) => {
    return http.post('admin/services/', data);
  },

  /**
   * 修改服務品項參數 (名稱、價格、工時、綁定人員)
   * @param {number} id - 服務品項 ID
   * @param {Object} data - 更新的欄位資料
   * @returns {Promise<Object>} 更新後的服務品項物件
   */
  updateService: (id, data) => {
    return http.put(`admin/services/${id}/`, data);
  },

  /**
   * 下架/刪除服務品項
   * @param {number} id - 服務品項 ID
   * @returns {Promise<void>}
   */
  deleteService: (id) => {
    return http.delete(`admin/services/${id}/`);
  },

  /**
   * 取得選單專用的人員清單。日曆模式額外回傳 is_manager。
   * @returns {Promise<Array>} 簡化版美甲師清單 [{ id: 1, name: 'Zoe' }]
   */
  getProviderOptions: (signal, { availability = false } = {}) => {
    return http.get('admin/services/provider_options/', {
      signal,
      params: availability ? { view: 'availability' } : undefined,
    });
  },

  // =========================================================================
  // 5. 美甲師排班管理 (Provider Shifts)
  // =========================================================================

  /**
   * 取得指定條件的排班表清單 (支援依美甲師與日期區間過濾)
   * 對應後端: GET /api/admin/shifts/?provider_id=1&start_date=2026-09-01&end_date=2026-09-30
   * @param {Object} params - 查詢參數 { provider_id, start_date, end_date }
   * @returns {Promise<Array>} 班表記錄清單
   */
  getShifts: (params = {}) => {
    return http.get('admin/shifts/', { params });
  },

  /**
   * 整月批次排班/覆蓋端點 (支援單一美甲師整月班表一次性寫入)
   * 對應後端: POST /api/admin/shifts/batch/
   * @param {Object} payload - { provider_id: 1, shifts: [{ date, start_time, end_time, is_off }] }
   * @returns {Promise<Object>} 成功回應物件
   */
  batchSaveShifts: (payload) => {
    return http.post('admin/shifts/batch/', payload);
  },

  deleteShift: (shiftId) => {
    return http.delete(`admin/shifts/${shiftId}/`);
  },
};
