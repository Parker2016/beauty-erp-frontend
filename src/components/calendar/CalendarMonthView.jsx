import { formatDateKey, formatTaipeiTime } from '../../utils/taipeiDate';
import { getCalendarEventKey } from '../../utils/adminDashboard';
import CalendarBlockCard from './CalendarBlockCard';
import CalendarBusyCard from './CalendarBusyCard';
import CalendarStatusBadge from './CalendarStatusBadge';
import { getAppointmentLineName } from './getAppointmentLineName';

export default function CalendarMonthView({
  monthDays, todayStr, getAppointmentsForDay, selectedAppointment,
  selectedMobileMonthDate, onSelectDate, onSelectAppointment
}) {
  const selectedDayEvents = getAppointmentsForDay(selectedMobileMonthDate);
  return (
    <div>
      {/* 星期排頭 (電腦/平板) */}
      <div className="hidden md:grid grid-cols-7 gap-2 mb-2 text-center text-gray-400 font-bold text-xs">
        {['週一', '週二', '週三', '週四', '週五', '週六', '週日'].map(d => <div key={d}>{d}</div>)}
      </div>

      {/* 💻 電腦版 7x5 月曆矩陣 */}
      <div className="hidden md:grid grid-cols-7 gap-2">
        {monthDays.map((day, idx) => {
          if (!day) {
            return <div key={idx} className="min-h-[110px] bg-gray-50/40 rounded-2xl border border-dashed border-gray-100/70" />;
          }

          const dayApps = getAppointmentsForDay(day);
          const isToday = day.toDateString() === todayStr;

          return (
            <div
              key={idx}
              className={`min-h-[115px] p-2 rounded-2xl border flex flex-col justify-between transition-all ${
                isToday ? 'bg-amber-50/30 border-amber-200/80 shadow-xs' : 'bg-white border-gray-100 hover:border-gray-200'
              }`}
            >
              <div className="flex justify-between items-center mb-1.5 px-0.5">
                <button
                  type="button"
                  onClick={() => onSelectDate(day)}
                  aria-label={`選取 ${formatDateKey(day)}`}
                  aria-current={day.toDateString() === selectedMobileMonthDate?.toDateString() || undefined}
                  className={`text-xs font-black w-6 h-6 flex items-center justify-center rounded-full hover:ring-2 hover:ring-indigo-200 aria-[current=true]:ring-2 aria-[current=true]:ring-indigo-200 ${
                    isToday ? 'bg-amber-600 text-white shadow-sm' : 'text-gray-700'
                  }`}
                >
                  {day.getDate()}
                </button>
                {dayApps.length > 0 && (
                  <span className="text-[10px] font-mono font-bold bg-gray-100 text-gray-500 px-1.5 py-0.2 rounded-md">
                    {dayApps.length}
                  </span>
                )}
              </div>

              {/* 當天預約卡片堆疊 */}
              <div className="flex-1 space-y-1 overflow-y-auto max-h-[85px] pr-0.5">
                {dayApps.map(app => {
                  const key = getCalendarEventKey(app);
                  const isSelected = getCalendarEventKey(selectedAppointment) === key;
                  if (app.kind === 'block') {
                    return <CalendarBlockCard key={key} event={app} selected={isSelected} onSelect={onSelectAppointment} />;
                  }
                  if (app.kind === 'busy') {
                    return <CalendarBusyCard key={key} event={app} selected={isSelected} onSelect={onSelectAppointment} />;
                  }
                  return (
                    <div
                      key={key}
                      onClick={(e) => { e.stopPropagation(); onSelectAppointment(app); }}
                      className={`p-1.5 rounded-lg text-left cursor-pointer transition-all active:scale-95 text-[11px] border ${
                        isSelected
                          ? 'bg-[#cdbfa8] border-[#bcae97] text-white shadow-sm font-bold'
                          : 'bg-gray-50 hover:bg-[#f4f1eb] border-gray-100 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span className="font-mono text-[10px]">{formatTaipeiTime(app.start_time)}</span>
                        <span className="truncate max-w-[65px] font-bold">{app.customer?.name || app.customer_name}</span>
                      </div>
                      <CalendarStatusBadge status={app.status} />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 📱 手機版月曆 (緊湊月曆 ＋ 下方點選日期清單) */}
      <div className="block md:hidden space-y-4">
        <div className="bg-gray-50/70 p-3 rounded-2xl border border-gray-100">
          <div className="grid grid-cols-7 text-center text-gray-400 font-bold text-[10px] mb-2">
            {['一', '二', '三', '四', '五', '六', '日'].map(d => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {monthDays.map((day, idx) => {
              if (!day) return <div key={idx} className="h-9" />;
              const dayApps = getAppointmentsForDay(day);
              const isSelected = selectedMobileMonthDate && day.toDateString() === selectedMobileMonthDate.toDateString();
              const isToday = day.toDateString() === todayStr;
              const hasApps = dayApps.length > 0;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectDate(day)}
                  className={`h-9 rounded-xl flex flex-col items-center justify-center relative transition-all ${
                    isSelected ? 'bg-gray-900 text-white font-black shadow-sm' :
                    isToday ? 'bg-amber-100 text-amber-900 font-bold' : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <span className="text-xs">{day.getDate()}</span>
                  {hasApps && (
                    <span className={`w-1 h-1 rounded-full mt-0.5 ${isSelected ? 'bg-amber-400' : 'bg-[#8c7654]'}`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 手機月視圖：選取日期的預約明細列表 */}
        <div>
          <div className="flex justify-between items-center mb-2 px-1">
            <h4 className="text-xs font-black text-gray-700">
              📅 {selectedMobileMonthDate ? `${selectedMobileMonthDate.getMonth() + 1}月${selectedMobileMonthDate.getDate()}日` : '今日'} 日曆排程
            </h4>
            <span className="text-[11px] text-gray-400 font-bold">
              共 {selectedDayEvents.length} {selectedDayEvents.some(event => event.kind === 'busy' || event.kind === 'block') ? '個時段' : '筆'}
            </span>
          </div>

          <div className="space-y-2">
            {selectedDayEvents.map(app => {
              const key = getCalendarEventKey(app);
              const isSelected = getCalendarEventKey(selectedAppointment) === key;
              if (app.kind === 'block') {
                return <CalendarBlockCard key={key} event={app} selected={isSelected} onSelect={onSelectAppointment} />;
              }
              if (app.kind === 'busy') {
                return <CalendarBusyCard key={key} event={app} selected={isSelected} onSelect={onSelectAppointment} />;
              }
              const lineName = getAppointmentLineName(app);
              return (
                <div
                  key={key}
                  onClick={() => onSelectAppointment(app)}
                  className="p-3.5 bg-white border border-gray-100 rounded-xl shadow-sm flex items-center justify-between active:scale-98 transition-all"
                >
                  <div className="flex-1 min-w-0 mr-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#8c7654]">⏱ {formatTaipeiTime(app.start_time)}</span>
                      <span className="font-black text-sm text-gray-800">{app.customer?.name || app.customer_name}</span>
                      {lineName && (
                        <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded font-bold border border-emerald-100">
                          LINE: {lineName}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-1 truncate">
                      {app.services && app.services.length > 0
                        ? app.services.map(s => s.name).join(' ＋ ')
                        : (app.service?.name || app.service_name || '無指定項目')}
                    </p>
                  </div>
                  <div>
                    <CalendarStatusBadge status={app.status} />
                  </div>
                </div>
              );
            })}
            {selectedDayEvents.length === 0 && (
              <div className="py-8 text-center text-gray-300 text-xs bg-gray-50 rounded-xl border border-dashed border-gray-100">
                這天沒有排程
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
