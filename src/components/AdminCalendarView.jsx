// src/components/AdminCalendarView.jsx
import { useMemo, useState } from 'react';
import { useAdminDashboard } from '../hooks/useAdminDashboard';
import { useAuth } from '../hooks/useAuth';
import { getAdminPermissions } from '../utils/adminPermissions';
import { addCalendarMonths, formatDateKey, getTaipeiDate } from '../utils/taipeiDate';
import AppointmentEditModal from './AppointmentEditModal';
import CalendarAppointmentDetails from './calendar/CalendarAppointmentDetails';
import CalendarMonthView from './calendar/CalendarMonthView';
import CalendarWeekView from './calendar/CalendarWeekView';

const AdminCalendarView = () => {
  const { user } = useAuth();
  const { canManageShop } = getAdminPermissions(user);
  const {
    stats, appointments, loading, error,
    viewMode, setViewMode, currentDate,
    weekDays, monthDays,
    selectedAppointment, setSelectedAppointment,
    navigateDate,
    refreshData,
    providers,
    selectedProviderId,
    setSelectedProviderId
  } = useAdminDashboard();

  // 週視圖手機頁籤索引
  const [mobileWeekSelection, setMobileWeekSelection] = useState(null);
  // 月視圖手機選取的日期 (預設為今天)
  const [mobileMonthSelection, setSelectedMobileMonthDate] = useState(null);
  // 編輯彈窗開關
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const today = getTaipeiDate();
  const todayStr = today.toDateString();
  const visibleMonth = formatDateKey(currentDate).slice(0, 7);
  const defaultMobileDate = formatDateKey(today).startsWith(visibleMonth) ? today : addCalendarMonths(currentDate, 0);
  const selectedMobileMonthDate = mobileMonthSelection && formatDateKey(mobileMonthSelection).startsWith(visibleMonth)
    ? mobileMonthSelection
    : defaultMobileDate;
  const todayIdx = weekDays.findIndex(day => day.toDateString() === todayStr);
  const activeMobileDayIdx = mobileWeekSelection?.weekDays === weekDays ? mobileWeekSelection.index : Math.max(0, todayIdx);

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

  if (loading && appointments.length === 0 && weekDays.length === 0) {
    return <div className="text-center py-20 text-sm text-gray-400 font-medium">行事曆同步中...</div>;
  }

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
            disabled={!canManageShop}
            className="px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl bg-white shadow-sm focus:border-black focus:outline-none disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
          >
            {canManageShop ? (
              <>
                <option value="all">全店總覽</option>
                {providers.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </>
            ) : (
              <option value={selectedProviderId}>本人</option>
            )}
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
        </div>
      </header>

      {error && <p role="alert" className="mb-4 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{error}</p>}

      {/* ================= 2. 營收指標列 ================= */}
      {stats && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-5 mb-6">
          <div className="bg-[#f4f1eb] border border-[#e8e3d9] p-4 md:p-6 rounded-2xl">
            <p className="text-[10px] md:text-xs font-bold text-gray-400 tracking-wider uppercase">今日營收 / 本月營業額</p>
            <div className="flex items-baseline space-x-2 mt-1 md:mt-2">
              <span className="text-xl md:text-2xl font-black text-[#8c7654]">NT$ {stats.revenue.today}</span>
              <span className="text-[10px] md:text-xs text-gray-400">/ 月 NT$ {stats.revenue.month}</span>
            </div>
          </div>
          <div className="bg-white border border-gray-100 p-4 md:p-6 rounded-2xl shadow-sm flex sm:flex-col justify-between sm:justify-start items-center sm:items-start">
            <p className="text-[10px] md:text-xs font-bold text-gray-400 tracking-wider uppercase">今日總預約</p>
            <p className="text-xl md:text-2xl font-black text-gray-900 mt-0 sm:mt-2">{stats.today_counts.total} 筆</p>
          </div>
          <div className="bg-white border border-gray-100 p-4 md:p-6 rounded-2xl shadow-sm flex sm:flex-col justify-between sm:justify-start items-center sm:items-start">
            <p className="text-[10px] md:text-xs font-bold text-gray-400 tracking-wider uppercase">待確認 / 已確認</p>
            <p className="text-xl md:text-2xl font-black text-amber-600 mt-0 sm:mt-2">
              {stats.today_counts.pending} <span className="text-gray-300 font-light text-lg">/</span> <span className="text-emerald-600">{stats.today_counts.confirmed}</span>
            </p>
          </div>
        </section>
      )}

      {/* ================= 3. 主工作區 ================= */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">

        {/* 左側：核心行事曆容器 */}
        <div className="flex-1 w-full bg-white border border-gray-100 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-sm">

          {viewMode === 'month' && (
            <CalendarMonthView
              monthDays={monthDays}
              todayStr={todayStr}
              getAppointmentsForDay={getAppointmentsForDay}
              selectedAppointment={selectedAppointment}
              selectedMobileMonthDate={selectedMobileMonthDate}
              onSelectDate={setSelectedMobileMonthDate}
              onSelectAppointment={setSelectedAppointment}
            />
          )}
          {viewMode === 'week' && (
            <CalendarWeekView
              weekDays={weekDays}
              todayStr={todayStr}
              getAppointmentsForDay={getAppointmentsForDay}
              selectedAppointment={selectedAppointment}
              activeMobileDayIdx={activeMobileDayIdx}
              onSelectDay={index => setMobileWeekSelection({ weekDays, index })}
              onSelectAppointment={setSelectedAppointment}
            />
          )}
        </div>

        {selectedAppointment && (
          <CalendarAppointmentDetails
            selectedAppointment={selectedAppointment}
            onClose={() => setSelectedAppointment(null)}
            onEdit={() => setIsEditModalOpen(true)}
          />
        )}

        {!selectedAppointment && (
          <div className="hidden lg:block w-80 shrink-0 bg-white border border-gray-100 rounded-3xl p-6 shadow-sm text-center py-20 text-gray-300 font-medium text-sm sticky top-24">請點擊行事曆卡片<br />查看客戶預約詳情</div>
        )}

      </div>

      {isEditModalOpen && (
        <AppointmentEditModal
          isOpen={true}
          appointment={selectedAppointment}
          onClose={() => setIsEditModalOpen(false)}
          onRefresh={refreshData}
        />
      )}

    </div>
  );
};

export default AdminCalendarView;
