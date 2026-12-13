// src/components/AdminCalendarView.jsx
import { useMemo, useState } from 'react';
import { useAdminDashboard } from '../hooks/useAdminDashboard';
import { getCalendarProviderLabel, getDashboardPeriodMetrics } from '../utils/adminDashboard';
import { canEditCalendarAppointment, canEditCalendarScheduleBlock } from '../utils/adminPermissions';
import { addCalendarMonths, formatDateKey, getTaipeiDate } from '../utils/taipeiDate';
import AppointmentEditModal from './AppointmentEditModal';
import CalendarAppointmentDetails from './calendar/CalendarAppointmentDetails';
import CalendarMonthView from './calendar/CalendarMonthView';
import CalendarWeekView from './calendar/CalendarWeekView';
import ScheduleBlockDialog from './calendar/ScheduleBlockDialog';

const RevenueBreakdown = ({ title, entries }) => (
  <div className="col-span-2 sm:col-span-3 bg-white border border-gray-100 p-4 md:px-6 rounded-2xl shadow-sm">
    <h3 className="text-xs font-bold text-gray-500 mb-2">{title}</h3>
    <dl className="space-y-1.5 text-sm">
      {entries.map(({ label, amount }) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="text-gray-600">{label}</dt>
          <dd className="font-bold text-gray-900 tabular-nums">{amount}</dd>
        </div>
      ))}
    </dl>
  </div>
);

const AdminCalendarView = ({ refreshPendingCount }) => {
  const {
    user, staffProviderId,
    stats, startDate, endDate, appointments, calendarLoading, statsLoading,
    calendarError, statsError, providerError,
    viewMode, setViewMode, currentDate,
    weekDays, monthDays,
    selectedAppointment, setSelectedAppointment,
    editingAppointment, openEditModal, closeEditModal,
    navigateDate,
    refreshData,
    refreshCalendar,
    canCreateScheduleBlock, scheduleBlockDialog,
    openScheduleBlockCreate, openScheduleBlockEdit, openScheduleBlockDelete,
    closeScheduleBlockDialog, changeScheduleBlockField, submitScheduleBlock,
    exportAppointments, isExporting, exportError,
    providers,
    selectedProviderId,
    setSelectedProviderId
  } = useAdminDashboard();
  const { totalRevenue, paymentBreakdown, serviceBreakdown, counts } = getDashboardPeriodMetrics(stats);
  const isStaff = Boolean(staffProviderId);

  // 週視圖手機頁籤索引
  const [mobileWeekSelection, setMobileWeekSelection] = useState(null);
  // 月視圖手機選取的日期 (預設為今天)
  const [mobileMonthSelection, setSelectedMobileMonthDate] = useState(null);
  const today = getTaipeiDate();
  const todayStr = today.toDateString();
  const visibleMonth = formatDateKey(currentDate).slice(0, 7);
  const defaultMobileDate = formatDateKey(today).startsWith(visibleMonth) ? today : addCalendarMonths(currentDate, 0);
  const selectedMobileMonthDate = mobileMonthSelection && formatDateKey(mobileMonthSelection).startsWith(visibleMonth)
    ? mobileMonthSelection
    : defaultMobileDate;
  const todayIdx = weekDays.findIndex(day => day.toDateString() === todayStr);
  const activeMobileDayIdx = mobileWeekSelection?.weekDays === weekDays ? mobileWeekSelection.index : Math.max(0, todayIdx);
  const selectWeekDay = index => setMobileWeekSelection({ weekDays, index });
  const selectedDate = viewMode === 'month' ? selectedMobileMonthDate : weekDays[activeMobileDayIdx];
  const selectEvent = event => {
    setSelectedAppointment(event);
    const day = getTaipeiDate(new Date(event.start_time));
    if (viewMode === 'month') setSelectedMobileMonthDate(day);
    else {
      const index = weekDays.findIndex(weekDay => formatDateKey(weekDay) === formatDateKey(day));
      if (index >= 0) selectWeekDay(index);
    }
  };
  const canEditBlock = canEditCalendarScheduleBlock(user, selectedAppointment);

  // 💡 自動過濾掉 CANCELLED (已取消) 的預約，保持行事曆清爽
  const appointmentsByDay = useMemo(() => {
    const byDay = new Map();
    for (const app of appointments) {
      const start = new Date(app.start_time);
      if (app.status === 'CANCELLED' || !Number.isFinite(start.getTime())) continue;
      const key = formatDateKey(getTaipeiDate(start));
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(app);
    }
    return byDay;
  }, [appointments]);
  const getAppointmentsForDay = (date) => date ? appointmentsByDay.get(formatDateKey(date)) ?? [] : [];

  return (
    <div className="animate-fade-in text-left">
      {/* ================= 1. 頂部控制項 (人員篩選 + 視圖切換 + 日期導航) ================= */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h2 className="text-xl font-black text-gray-900 tracking-tight">營運看板中心</h2>
          <p className="text-xs text-gray-400 mt-0.5">即時店務數據與預約碰撞防禦排班表</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">

          {/* 擔當人員篩選選單 */}
          <select
            value={selectedProviderId}
            onChange={(e) => setSelectedProviderId(e.target.value)}
            aria-label="日曆人員"
            className="px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl bg-white shadow-sm focus:border-black focus:outline-none disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
          >
            {isStaff && <option value={staffProviderId}>本人</option>}
            <option value="all">{isStaff ? '全部人員' : '全店總覽'}</option>
            {providers.filter(provider => provider.id !== staffProviderId).map(provider => (
              <option key={provider.id} value={provider.id}>{getCalendarProviderLabel(provider)}</option>
            ))}
          </select>

          {/* 視圖切換開關 (月視圖 / 週視圖) */}
          <div className="flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200/60 shadow-inner">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                viewMode === 'month' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              🗓️ 月
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                viewMode === 'week' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              📅 週
            </button>
          </div>

          {/* 日期區間導航器 */}
          <div className="flex items-center space-x-1 bg-white border border-gray-100 p-1 rounded-xl shadow-sm">
            <button onClick={() => navigateDate(-1)} className="p-2 hover:bg-gray-50 rounded-lg font-bold text-xs text-gray-400 hover:text-gray-700">
              ←
            </button>
            <span className="text-xs font-black px-2 min-w-[100px] text-center text-gray-800 font-mono">
              {viewMode === 'month'
                ? `${currentDate.getFullYear()}年 ${currentDate.getMonth() + 1}月`
                : `${weekDays[0]?.getMonth() + 1}/${weekDays[0]?.getDate()} - ${weekDays[6]?.getMonth() + 1}/${weekDays[6]?.getDate()}`}
            </span>
            <button onClick={() => navigateDate(1)} className="p-2 hover:bg-gray-50 rounded-lg font-bold text-xs text-gray-400 hover:text-gray-700">
              →
            </button>
          </div>

          <button
            type="button"
            disabled={!canCreateScheduleBlock}
            onClick={() => openScheduleBlockCreate(formatDateKey(selectedDate))}
            className="whitespace-nowrap rounded-xl bg-indigo-700 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            ＋ 新增行程
          </button>

          <div className="flex items-center gap-2" aria-busy={isExporting}>
            <button
              type="button"
              onClick={() => exportAppointments()}
              disabled={isExporting || !exportAppointments}
              className="px-3 py-2 rounded-xl bg-[#8c7654] text-white text-xs font-bold whitespace-nowrap hover:bg-[#746044] disabled:opacity-60"
            >
              {isExporting ? '匯出中…' : isStaff ? '匯出本人預約' : '匯出總表'}
            </button>
            <button
              type="button"
              aria-label={isStaff ? '下載本人預約 CSV' : '下載 CSV 總表'}
              onClick={() => exportAppointments('csv')}
              disabled={isExporting || !exportAppointments}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-50 disabled:opacity-60"
            >
              CSV
            </button>
          </div>
        </div>
      </header>

      {calendarError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-4 text-xs font-bold text-red-700">
          <p role="alert">{calendarError}</p>
          <button type="button" onClick={refreshCalendar} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 hover:bg-red-100">重試載入日曆</button>
        </div>
      )}
      {[statsError, providerError].filter(Boolean).map(message => (
        <p key={message} role="alert" className="mb-4 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{message}</p>
      ))}
      {exportError && <p role="alert" className="mb-4 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{exportError}</p>}

      {/* ================= 2. 營收指標列 ================= */}
      <section aria-label={isStaff ? '個人營運統計' : '區間營運統計'} aria-busy={statsLoading} className="grid grid-cols-2 sm:grid-cols-6 gap-3 md:gap-5 mb-6">
        <div className="col-span-2 bg-[#f4f1eb] border border-[#e8e3d9] p-4 md:p-6 rounded-2xl">
          <h3 className="text-xs font-bold text-gray-500">{isStaff ? '個人營收（僅計入已確認預約）' : '總營收'}</h3>
          <p className="mt-1 text-xl md:text-2xl font-black text-[#8c7654] tabular-nums">{stats ? totalRevenue : '—'}</p>
          {!isStaff && <p className="mt-1 text-xs text-gray-600">僅計入已確認預約</p>}
          <p className="mt-1 text-xs text-gray-500 tabular-nums">{startDate} ～ {endDate}</p>
        </div>
        <div className="sm:col-span-2 bg-white border border-gray-100 p-4 md:p-6 rounded-2xl shadow-sm">
          <h3 className="text-xs font-bold text-gray-500">{isStaff ? '個人區間預約' : '區間總預約'}</h3>
          <p className="mt-1 text-xl md:text-2xl font-black text-gray-900 tabular-nums">{stats ? `${counts.total} 筆` : '—'}</p>
        </div>
        <div className="sm:col-span-2 bg-white border border-gray-100 p-4 md:p-6 rounded-2xl shadow-sm">
          <h3 className="text-xs font-bold text-gray-500">{isStaff ? '個人已確認預約' : '待確認 / 已確認'}</h3>
          <p className="mt-1 text-xl md:text-2xl font-black text-amber-600 tabular-nums">
            {stats ? (
              isStaff ? `${counts.confirmed} 筆` : (
                <>{counts.pending} <span className="text-gray-300 font-light text-lg">/</span> <span className="text-emerald-600">{counts.confirmed}</span></>
              )
            ) : '—'}
          </p>
        </div>
        {stats && <RevenueBreakdown title="依收款方式" entries={paymentBreakdown} />}
        {stats && <RevenueBreakdown title="依服務分類" entries={serviceBreakdown} />}
      </section>

      {/* ================= 3. 主工作區 ================= */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">

        {/* 左側：核心行事曆容器 */}
        <div aria-busy={calendarLoading} className="flex-1 w-full bg-white border border-gray-100 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-sm">
          {calendarLoading && <p role="status" className="py-12 text-center text-xs text-gray-500">行事曆同步中…</p>}
          {!calendarLoading && !calendarError && viewMode === 'month' && (
            <CalendarMonthView
              monthDays={monthDays}
              todayStr={todayStr}
              getAppointmentsForDay={getAppointmentsForDay}
              selectedAppointment={selectedAppointment}
              selectedMobileMonthDate={selectedMobileMonthDate}
              onSelectDate={setSelectedMobileMonthDate}
              onSelectAppointment={selectEvent}
            />
          )}
          {!calendarLoading && !calendarError && viewMode === 'week' && (
            <CalendarWeekView
              weekDays={weekDays}
              todayStr={todayStr}
              getAppointmentsForDay={getAppointmentsForDay}
              selectedAppointment={selectedAppointment}
              activeMobileDayIdx={activeMobileDayIdx}
              onSelectDay={selectWeekDay}
              onSelectAppointment={selectEvent}
            />
          )}
        </div>

        {selectedAppointment && (
          <CalendarAppointmentDetails
            selectedAppointment={selectedAppointment}
            onClose={() => setSelectedAppointment(null)}
            onEdit={canEditBlock ? () => openScheduleBlockEdit(selectedAppointment)
              : canEditCalendarAppointment(user, selectedAppointment) ? () => openEditModal(selectedAppointment) : undefined}
            onDelete={canEditBlock ? () => openScheduleBlockDelete(selectedAppointment) : undefined}
          />
        )}

        {!selectedAppointment && (
          <div className="hidden lg:block w-80 shrink-0 bg-white border border-gray-100 rounded-3xl p-6 shadow-sm text-center py-20 text-gray-300 font-medium text-sm sticky top-24">請點擊行事曆卡片查看詳情</div>
        )}

      </div>

      {editingAppointment && (
        <AppointmentEditModal
          isOpen={true}
          appointment={editingAppointment}
          onClose={closeEditModal}
          onRefresh={() => {
            refreshPendingCount?.();
            refreshData();
          }}
        />
      )}

      {scheduleBlockDialog && (
        <ScheduleBlockDialog
          dialog={scheduleBlockDialog}
          providers={providers}
          staffProviderId={staffProviderId}
          onClose={closeScheduleBlockDialog}
          onChange={changeScheduleBlockField}
          onSubmit={submitScheduleBlock}
        />
      )}

    </div>
  );
};

export default AdminCalendarView;
