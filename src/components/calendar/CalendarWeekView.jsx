import { formatDateKey, formatTaipeiTime } from '../../utils/taipeiDate';
import { getCalendarEventKey } from '../../utils/adminDashboard';
import CalendarBlockCard from './CalendarBlockCard';
import CalendarBusyCard from './CalendarBusyCard';
import CalendarStatusBadge from './CalendarStatusBadge';
import { getAppointmentLineName } from './getAppointmentLineName';

export default function CalendarWeekView({
  weekDays, todayStr, getAppointmentsForDay, selectedAppointment,
  activeMobileDayIdx, onSelectDay, onSelectAppointment
}) {
  return (
    <div>
      {/* 📱 手機版 7 天頁籤 */}
      <div className="grid grid-cols-7 gap-1 bg-gray-50 p-1 rounded-xl mb-4 md:hidden">
        {weekDays.map((day, idx) => {
          const isSelected = activeMobileDayIdx === idx;
          const isToday = day.toDateString() === todayStr;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectDay(idx)}
              className={`flex flex-col items-center py-2 rounded-lg transition-all ${isSelected ? 'bg-white text-gray-900 shadow-sm font-black' : 'text-gray-400'}`}
            >
              <span className="text-[10px] scale-90">{['一', '二', '三', '四', '五', '六', '日'][idx]}</span>
              <span className={`text-xs mt-0.5 w-5 h-5 flex items-center justify-center rounded-full ${isToday && !isSelected ? 'bg-amber-100 text-amber-800 font-bold' : ''} ${isToday && isSelected ? 'bg-amber-600 text-white' : ''}`}>
                {day.getDate()}
              </span>
            </button>
          );
        })}
      </div>

      {/* 💻/📱 週行事曆網格 */}
      <div className="block md:grid md:grid-cols-7 md:gap-4">
        {weekDays.map((day, idx) => {
          const dayApps = getAppointmentsForDay(day);
          const isToday = day.toDateString() === todayStr;

          return (
            <div
              key={idx}
              className={`flex-col min-h-0 md:min-h-[450px] rounded-2xl p-0 md:p-2 transition-all
                ${activeMobileDayIdx === idx ? 'flex' : 'hidden md:flex'}
                ${isToday ? 'md:bg-amber-50/40 md:border md:border-amber-200/50' : 'md:bg-gray-50/50'}`}
            >
              <div className="hidden md:block text-center pb-3 border-b border-gray-100/80 mb-3">
                <p className="text-xs font-bold text-gray-300">週{['一', '二', '三', '四', '五', '六', '日'][idx]}</p>
                <button
                  type="button"
                  onClick={() => onSelectDay(idx)}
                  aria-label={`選取 ${formatDateKey(day)}`}
                  aria-current={activeMobileDayIdx === idx || undefined}
                  className={`text-base font-black mt-0.5 w-7 h-7 mx-auto flex items-center justify-center rounded-full hover:ring-2 hover:ring-indigo-200 aria-[current=true]:ring-2 aria-[current=true]:ring-indigo-200 ${isToday ? 'bg-amber-600 text-white shadow-sm' : 'text-gray-700'}`}
                >
                  {day.getDate()}
                </button>
              </div>

              <div className="flex-1 space-y-2 md:overflow-y-auto md:max-h-[400px] pr-0 md:pr-1">
                {dayApps.map(app => {
                  const key = getCalendarEventKey(app);
                  const isCurrentSelected = getCalendarEventKey(selectedAppointment) === key;
                  if (app.kind === 'block') {
                    return <CalendarBlockCard key={key} event={app} selected={isCurrentSelected} onSelect={onSelectAppointment} />;
                  }
                  if (app.kind === 'busy') {
                    return <CalendarBusyCard key={key} event={app} selected={isCurrentSelected} onSelect={onSelectAppointment} />;
                  }
                  const lineName = getAppointmentLineName(app);

                  return (
                    <div
                      key={key}
                      onClick={() => onSelectAppointment(app)}
                      className={`p-3.5 md:p-3 rounded-xl border cursor-pointer transition-all active:scale-95 text-left
                        ${isCurrentSelected ? 'bg-[#cdbfa8] border-[#bcae97] text-white shadow-md' : 'bg-white border-gray-100 hover:border-amber-200 shadow-sm'}`}
                    >
                      <div className="flex justify-between items-center mb-1">
                        <p className="text-sm md:text-xs font-black truncate max-w-[120px] md:max-w-[70px]">
                          {app.customer?.name || app.customer_name}
                        </p>
                        <div className={isCurrentSelected ? '!bg-white/10 rounded-md text-white' : ''}>
                          <CalendarStatusBadge status={app.status} />
                        </div>
                      </div>

                      {lineName && (
                        <p className={`text-[10px] font-bold truncate mb-1 flex items-center gap-0.5 ${isCurrentSelected ? 'text-white/90' : 'text-emerald-600'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full inline-block ${isCurrentSelected ? 'bg-white' : 'bg-emerald-500'}`} />
                          <span>LINE: {lineName}</span>
                        </p>
                      )}

                      <p className={`text-xs md:text-[11px] font-mono font-medium tracking-wide ${isCurrentSelected ? 'text-amber-50' : 'text-gray-400'}`}>
                        ⏱ {formatTaipeiTime(app.start_time)}
                      </p>

                      <p className="text-sm md:text-xs font-bold truncate mt-1">
                        {app.services && app.services.length > 0
                          ? app.services.map(s => s.name).join(' ＋ ')
                          : (app.service?.name || app.service_name || '無指定項目')}
                      </p>

                      {app.addons && app.addons.length > 0 && (
                        <span className={`text-[9px] font-bold px-1 py-0.2 rounded mt-1 inline-block ${isCurrentSelected ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700'}`}>
                          ＋{app.addons.length} 加購
                        </span>
                      )}
                    </div>
                  );
                })}
                {dayApps.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-40 md:h-32 text-gray-300 text-xs md:text-[11px] font-medium">這天沒有排程</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
