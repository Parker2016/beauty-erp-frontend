import { useMemo } from 'react';
import { formatDateKey, formatTaipeiTime } from '../../utils/taipeiDate';

export default function BookingCalendarStep({
  currentMonth, earliestBookingDate, monthStatus, isMonthLoading, monthError,
  selectedDate, availableSlots, isSlotsLoading, slotsError, selectedStartTime, isSubmitting,
  onNavigateMonth, onToday, onSelectDate, onSelectSlot
}) {
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startDayIndex = firstDay === 0 ? 6 : firstDay - 1;
    const days = Array(startDayIndex).fill(null);
    for (let i = 1; i <= daysInMonth; i++) { days.push(new Date(year, month, i)); }
    return days;
  }, [currentMonth]);

  return (
    <div className="animate-fade-in-up">
      <h2 className="text-base font-black text-gray-800 mb-1">挑選預約日期與時間</h2>
      <p className="text-xs text-gray-400 mb-4">系統已自動過濾公休日與已約滿時段</p>

      {/* 月曆切換控制器 */}
      <div className="flex justify-between items-center mb-4 text-xs font-bold bg-gray-50 p-2 rounded-xl border border-gray-100/50">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => onNavigateMonth(-1)}
            className="p-2 text-gray-400 hover:text-gray-700"
          >
            &lt;
          </button>
          <span className="text-gray-800">{currentMonth.getFullYear()}年 {currentMonth.getMonth() + 1}月</span>
          <button
            type="button"
            onClick={() => onNavigateMonth(1)}
            className="p-2 text-gray-400 hover:text-gray-700"
          >
            &gt;
          </button>
        </div>
        <button
          type="button"
          onClick={onToday}
          className="text-[#8c7654]"
        >
          定位今天
        </button>
      </div>

      {/* 星期排頭 */}
      <div className="grid grid-cols-7 mb-2 text-center text-gray-300 font-bold text-[10px] uppercase">
        {['一', '二', '三', '四', '五', '六', '日'].map(d => <div key={d}>{d}</div>)}
      </div>

      {/* 💡 日期格子網格 (結合 monthStatus 智慧狀態渲染) */}
      {monthError && <p role="alert" className="mb-4 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{monthError}</p>}
      {isMonthLoading ? (
        <div className="text-center py-16 text-[#8c7654] text-xs font-bold animate-pulse">
          正在快速掃描美甲師整月班表與空檔...
        </div>
      ) : (
        <div className="grid grid-cols-7 gap-y-2 mb-6">
          {calendarDays.map((dateObj, i) => {
            if (!dateObj) return <div key={i} />;

            const dateStr = formatDateKey(dateObj);
            const status = monthStatus[dateStr];
            const isAvailable = dateStr >= earliestBookingDate && status === 'AVAILABLE';
            const active = isAvailable && dateStr === selectedDate;

            return (
              <div key={i} className="flex flex-col items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (!isAvailable || active) return;
                    onSelectDate(dateStr);
                  }}
                  disabled={!isAvailable || isSubmitting}
                  className={`w-9 h-9 rounded-xl font-bold transition-all text-xs flex flex-col items-center justify-center relative
                    ${active
                      ? 'bg-gray-900 text-white shadow-md'
                      : !isAvailable
                        ? 'text-gray-300 bg-gray-50/50 cursor-not-allowed opacity-50'
                        : 'text-gray-700 bg-white border border-gray-100 hover:border-[#8c7654]'}`}
                >
                  <span>{dateObj.getDate()}</span>
                  {/* 狀態小標籤 */}
                  {isAvailable && !active && (
                    <span className="w-1 h-1 rounded-full bg-emerald-500 mt-0.5" />
                  )}
                  {(status === 'FULL' || status === 'OFF') && (
                    <span className="text-[8px] scale-75 text-gray-400 absolute bottom-0.5">
                      {status === 'FULL' ? '滿' : '休'}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 當天可用時間按鈕渲染流 */}
      {selectedDate && (
        <div className="mt-4 border-t border-gray-50 pt-4">
          <p className="text-gray-400 text-xs mb-3 font-medium">
            📅 {Number(selectedDate.slice(5, 7))}月{Number(selectedDate.slice(8))}日 可指派時間空檔
          </p>

          {isSlotsLoading ? (
            <div className="text-center py-6 text-[#8c7654] font-bold animate-pulse text-xs">
              正在即時同步多主服務與加購總工時之防撞班表...
            </div>
          ) : slotsError ? (
            <p role="alert" className="p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{slotsError}</p>
          ) : availableSlots.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {availableSlots.map(({ start_time: startTime }) => (
                <button
                  key={startTime}
                  type="button"
                  onClick={() => onSelectSlot(startTime)}
                  disabled={isSubmitting}
                  className={`py-2.5 rounded-xl border font-bold transition-all text-xs font-mono
                    ${selectedStartTime === startTime ? 'border-[#8c7654] bg-[#f4f1eb] text-[#8c7654]' : 'border-gray-100 bg-white text-gray-500 hover:border-amber-200'}`}
                >
                  {formatTaipeiTime(startTime)}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 bg-gray-50 rounded-xl text-gray-400 text-xs px-4 leading-relaxed border border-gray-100/50">
              抱歉！當天因加上多項服務工時，剩餘空檔不足 😭<br />請嘗試更換日期或其他時段！
            </div>
          )}
        </div>
      )}
      <p className="mt-4 rounded-xl border border-[#eee8df] bg-[#f4f1eb] px-4 py-3 text-xs font-bold text-[#746044]">
        當日預約請直接傳送訊息給我們
      </p>
    </div>
  );
}
