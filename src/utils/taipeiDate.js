const taipeiDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
});
const taipeiTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// 日曆用的 Date 只承載台北年、月、日，不代表實際時刻。
export const getTaipeiDate = (instant = new Date()) => {
  const parts = Object.fromEntries(taipeiDate.formatToParts(instant).map(({ type, value }) => [type, value]));
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
};

export const formatDateKey = (date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

export const formatTaipeiTime = (timestamp) => taipeiTime.format(new Date(timestamp));

export const formatTaipeiDateTimeInput = (timestamp) => {
  if (!timestamp) return '';
  const instant = new Date(timestamp);
  if (!Number.isFinite(instant.getTime())) return '';
  return `${formatDateKey(getTaipeiDate(instant))}T${formatTaipeiTime(instant)}`;
};

export const serializeTaipeiDateTimeInput = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const timestamp = `${value}:00+08:00`;
  return formatTaipeiDateTimeInput(timestamp) === value ? timestamp : null;
};

export const addCalendarDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const addCalendarMonths = (date, months) => new Date(date.getFullYear(), date.getMonth() + months, 1);

export const getTaipeiTomorrowKey = (instant) => formatDateKey(addCalendarDays(getTaipeiDate(instant), 1));
export const isFutureTaipeiDate = (dateKey, instant) => dateKey >= getTaipeiTomorrowKey(instant);

export const getMillisecondsUntilTaipeiMidnight = (instant = new Date()) => {
  const [hour, minute] = taipeiTime.format(instant).split(':').map(Number);
  const remainingMinutes = (24 - hour) * 60 - minute;
  return remainingMinutes * 60_000 - instant.getUTCSeconds() * 1000 - instant.getUTCMilliseconds();
};

export const getCalendarWeek = (date) => {
  const monday = addCalendarDays(date, -((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(monday, index));
};
