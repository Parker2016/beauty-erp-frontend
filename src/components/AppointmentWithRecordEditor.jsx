// src/components/AppointmentWithRecordEditor.jsx
import { useId } from 'react';
import { useAppointmentManagement } from '../hooks/useAppointmentManagement';
import { APPOINTMENT_STATUSES } from '../utils/appointmentStatus';
import AppointmentEditModal from './AppointmentEditModal';
import CalendarStatusBadge from './calendar/CalendarStatusBadge';

const filterFieldClass = 'mt-1 min-h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 disabled:bg-gray-50 disabled:text-gray-400';
const secondaryButtonClass = 'min-h-10 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white';

const AppointmentFilters = ({
  filters, canManageShop, providers, providersLoading, providersError, dateError,
  setFilter, clearFilters, retryProviders,
}) => {
  const dateErrorId = useId();

  return (
    <div role="group" aria-label="篩選預約" className="grid grid-cols-1 items-start gap-3 rounded-2xl bg-gray-50 p-3 sm:grid-cols-2 xl:grid-cols-4">
      {canManageShop && (
        <div>
          <label className="block text-xs font-bold text-gray-700">
            人員
            <select
              className={filterFieldClass}
              value={filters.providerId}
              disabled={providersLoading || Boolean(providersError)}
              onChange={event => setFilter('providerId', event.target.value)}
            >
              <option value="">全部人員</option>
              {providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </select>
          </label>
          {providersLoading && <p role="status" className="mt-1 text-xs text-gray-500">載入人員中…</p>}
          {providersError && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-red-700">
              <span role="alert">{providersError}</span>
              <button type="button" className="py-1 font-bold underline" onClick={retryProviders}>重試載入人員</button>
            </div>
          )}
        </div>
      )}
      <label className="block text-xs font-bold text-gray-700">
        預約狀態
        <select className={filterFieldClass} value={filters.status} onChange={event => setFilter('status', event.target.value)}>
          <option value="">全部狀態</option>
          {Object.entries(APPOINTMENT_STATUSES).map(([status, { label }]) => <option key={status} value={status}>{label}</option>)}
        </select>
      </label>
      <label className="block text-xs font-bold text-gray-700">
        開始日期
        <input
          type="date"
          className={filterFieldClass}
          value={filters.startDate}
          onChange={event => setFilter('startDate', event.target.value)}
          aria-invalid={Boolean(dateError)}
          aria-describedby={dateError ? dateErrorId : undefined}
        />
      </label>
      <label className="block text-xs font-bold text-gray-700">
        結束日期
        <input
          type="date"
          className={filterFieldClass}
          value={filters.endDate}
          onChange={event => setFilter('endDate', event.target.value)}
          aria-invalid={Boolean(dateError)}
          aria-describedby={dateError ? dateErrorId : undefined}
        />
      </label>
      <div className="col-span-full flex flex-wrap items-center justify-between gap-2">
        {dateError && <p id={dateErrorId} role="alert" className="text-xs font-bold text-red-700">{dateError}</p>}
        <button type="button" className={`ml-auto ${secondaryButtonClass}`} onClick={clearFilters}>清除篩選</button>
      </div>
    </div>
  );
};

const AppointmentPagination = ({ page, totalPages, count, loading, error, dateError, goToPage }) => {
  const unavailable = loading || Boolean(error || dateError);

  return (
    <nav aria-label="預約列表分頁" className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
      <p aria-live="polite" className="w-full text-sm font-medium text-gray-600 sm:w-auto">
        {!unavailable && `第 ${page} / ${totalPages} 頁・共 ${count} 筆`}
      </p>
      <div className="ml-auto flex gap-2">
        <button type="button" className={secondaryButtonClass} disabled={unavailable || page <= 1} onClick={() => goToPage(page - 1)}>
          上一頁
        </button>
        <button type="button" className={secondaryButtonClass} disabled={unavailable || page >= totalPages} onClick={() => goToPage(page + 1)}>
          下一頁
        </button>
      </div>
    </nav>
  );
};

const AppointmentWithRecordEditor = ({ pendingCount, refreshPendingCount }) => {
  const management = useAppointmentManagement(pendingCount);
  const { appointments, loading, error, dateError, editingApp, openEditModal, closeEditModal, refreshData } = management;

  return (
    <div className="space-y-4 text-left">
      <AppointmentFilters {...management} />
      {loading && <p role="status" className="py-12 text-center text-sm font-medium text-gray-500">資料同步中…</p>}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-4 text-xs font-bold text-red-700">
          <p role="alert">{error}</p>
          <button type="button" className={secondaryButtonClass} onClick={refreshData}>重試查詢</button>
        </div>
      )}
      {!loading && !error && !dateError && appointments.length === 0 && (
        <p role="status" className="py-12 text-center text-sm text-gray-600">沒有符合條件的預約。</p>
      )}

      {appointments.length > 0 && <>
      {/* ==========================================
        💻 情況 A：電腦版專屬表格 (手機版 hidden)
        ========================================== */}
      <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-2xl bg-white shadow-sm">
        <table className="w-full text-sm text-gray-600">
          <thead className="bg-gray-50 text-gray-700 font-bold">
            <tr className="text-left border-b border-gray-100">
              <th className="p-4 w-20 text-center">預約編號</th>
              <th className="p-4">顧客姓名 / LINE 暱稱</th>
              <th className="p-4">施作項目與加購</th>
              <th className="p-4">預約時間</th>
              <th className="p-4">實收實付金額</th>
              <th className="p-4 w-24">狀態</th>
              <th className="p-4 text-right w-28">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {appointments.map(app => {
              // 💡 1. 核心計算修正：將所有主服務金額 ＋ 所有加購項目金額進行總合計算 (加裝 Number 轉型防禦)
              const systemTotal =
                (app.services?.reduce((sum, s) => sum + Number(s.price || 0), 0) || 0) +
                (app.addons?.reduce((sum, a) => sum + Number(a.price || 0), 0) || 0);

              const lineName = app.line_display_name || app.customer?.line_display_name;

              return (
                <tr key={app.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="p-4 text-center font-mono font-bold text-gray-400">#{app.id}</td>
                  {/* 同時顯示真實姓名與 LINE 暱稱 */}
                  <td className="p-4">
                    <div className="font-bold text-gray-800">{app.customer?.name || app.customer_name}</div>
                    {lineName && (
                      <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
                        LINE: {lineName}
                      </div>
                    )}
                  </td>
                  <td className="p-4">
                    {/* 💡 2. 名稱呈現修正：將多個主服務名稱用 ＋ 號串接呈現 */}
                    <span className="font-bold text-gray-700">
                      {app.services && app.services.length > 0
                        ? app.services.map(s => s.name).join(' ＋ ')
                        : (app.service_name || '無指定項目')}
                    </span>

                    {/* 加購項目標籤 */}
                    {app.addons && app.addons.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {app.addons.map(addon => (
                          <span key={addon.id} className="text-[9px] bg-amber-50 text-amber-700 border border-amber-100 px-1.5 py-0.2 rounded font-medium">
                            ＋{addon.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-xs font-mono font-medium text-gray-500">
                    {app.start_time?.replace('T', ' ').substring(0, 16)}
                  </td>
                  <td className="p-4 font-mono font-bold text-amber-900">
                    {app.final_price !== null && app.final_price !== undefined ? (
                      <span>NT$ {app.final_price} <span className="text-[10px] font-normal text-amber-600 bg-amber-50 px-1 rounded">實收</span></span>
                    ) : (
                      <span className="text-gray-400 font-normal">NT$ {systemTotal} (基底定價)</span>
                    )}
                  </td>
                  <td className="p-4"><CalendarStatusBadge status={app.status} /></td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => openEditModal(app)}
                      className="text-xs bg-gray-900 text-white px-3 py-1.5 rounded-xl font-bold hover:bg-black transition-all active:scale-95 shadow-sm"
                    >
                      編輯紀錄
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ==========================================
        📱 情況 B：手機版專屬高質感卡片清單 (同步對齊多選 services)
        ========================================== */}
      <div className="block md:hidden space-y-3">
        {appointments.map(app => {
          // 💡 1. 手機版同步升級：計算所有主服務 ＋ 加購項目的基底總價
          const systemTotal =
            (app.services?.reduce((sum, s) => sum + Number(s.price || 0), 0) || 0) +
            (app.addons?.reduce((sum, a) => sum + Number(a.price || 0), 0) || 0);

          // 💡 2. 手機版同步升級：主服務多選名稱串接
          const serviceNames =
            app.services && app.services.length > 0
              ? app.services.map(s => s.name).join(' ＋ ')
              : (app.service_name || '無指定項目');

          const lineName = app.line_display_name || app.customer?.line_display_name;

          return (
            <div key={app.id} className="p-4 bg-white border border-gray-100 rounded-xl shadow-sm text-left flex flex-col justify-between">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <span className="font-mono text-xs font-bold text-gray-400">#{app.id}</span>
                  {/* 手機版標題：真實姓名 ＋ LINE 暱稱標籤 */}
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <h4 className="font-black text-gray-800 text-base">{app.customer?.name || app.customer_name}</h4>
                    {lineName && (
                      <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-bold border border-emerald-100">
                        LINE: {lineName}
                      </span>
                    )}
                  </div>
                </div>
                <CalendarStatusBadge status={app.status} />
              </div>

              <div className="text-xs text-gray-500 space-y-1.5 mb-3">
                <div>
                  {/* 顯示主服務多選結果 */}
                  <p className="font-bold text-gray-800">💅 項目：{serviceNames}</p>
                  
                  {/* 加購項目標籤 */}
                  {app.addons && app.addons.length > 0 && (
                    <p className="text-[11px] text-amber-700 font-bold pl-5 mt-0.5">
                      加購：{app.addons.map(a => a.name).join(', ')}
                    </p>
                  )}
                </div>
                <p className="font-mono">⏱ 時間：{app.start_time?.replace('T', ' ').substring(0, 16)}</p>
                <p className="font-bold text-amber-900">
                  💰 實收：{app.final_price !== null && app.final_price !== undefined ? `NT$ ${app.final_price} (實收)` : `NT$ ${systemTotal} (基底定價)`}
                </p>
                <p className="truncate text-gray-400">🎨 紀錄：{app.record?.materials_note || '（目前無凝膠色號紀錄）'}</p>
              </div>

              <button
                onClick={() => openEditModal(app)}
                className="w-full py-2.5 bg-[#f4f1eb] text-[#8c7654] font-bold text-xs rounded-xl active:scale-95 transition-all"
              >
                編輯記錄
              </button>
            </div>
          );
        })}
      </div>
      </>}

      <AppointmentPagination {...management} />

      {/* ==========================================
        📦 情況 C：短路邏輯條件加載 (瓦解編譯器 Bug)
        ========================================== */}
      {editingApp && (
        <AppointmentEditModal
          isOpen={true}
          appointment={editingApp}
          onClose={closeEditModal}
          onRefresh={() => {
            refreshPendingCount();
            refreshData();
          }}
        />
      )}
    </div>
  );
};

export default AppointmentWithRecordEditor;
