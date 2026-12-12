import { addCalendarDays, addCalendarMonths, formatDateKey, formatTaipeiDateTimeInput } from './taipeiDate.js';

export const getCalendarEventKey = event => {
  if (event?.kind === 'busy') return event.event_key;
  if (!Number.isInteger(event?.id)) return undefined;
  return `${event.kind === 'block' ? 'block' : 'appointment'}:${event.id}`;
};

export const getSelectedCalendarEvent = (events, key, autoSelect) => {
  if (key === undefined) return (autoSelect ? events[0] : null) ?? null;
  if (key === null) return null;
  return events.find(event => getCalendarEventKey(event) === key) ?? null;
};

export const getCalendarProviderLabel = provider => provider.is_manager ? `${provider.name}（店長）` : provider.name;

export const getBusyTimeRange = ({ start_time, end_time }) => {
  const [startDate, start] = formatTaipeiDateTimeInput(start_time).split('T');
  const [endDate, end] = formatTaipeiDateTimeInput(end_time).split('T');
  return `${start} ～ ${startDate === endDate ? '' : '次日 '}${end}`;
};

export const getDashboardDateRange = (viewMode, currentDate, weekDays) => {
  const isMonth = viewMode === 'month';
  return {
    startDate: formatDateKey(isMonth ? addCalendarMonths(currentDate, 0) : weekDays[0]),
    endDate: formatDateKey(isMonth ? addCalendarDays(addCalendarMonths(currentDate, 1), -1) : weekDays[6])
  };
};

const currency = new Intl.NumberFormat('zh-TW', {
  style: 'currency', currency: 'TWD', maximumFractionDigits: 0
});
const asNumber = (value) => Number.isFinite(value) ? value : 0;
const formatMoney = (amount) => currency.format(asNumber(amount));

export const getDashboardPeriodMetrics = (stats) => {
  const { revenue, counts } = stats?.period ?? {};
  const payment = revenue?.by_payment_method;
  const service = revenue?.by_service_category;
  return {
    totalRevenue: formatMoney(revenue?.total),
    paymentBreakdown: [
      { label: '現金', amount: formatMoney(payment?.CASH) },
      { label: '匯款', amount: formatMoney(payment?.TRANSFER) },
      { label: '未分類', amount: formatMoney(payment?.UNCLASSIFIED) }
    ],
    serviceBreakdown: [
      { label: '美甲', amount: formatMoney(service?.NAIL) },
      { label: '采耳', amount: formatMoney(service?.EAR) }
    ],
    counts: {
      total: asNumber(counts?.total),
      pending: asNumber(counts?.pending),
      confirmed: asNumber(counts?.confirmed)
    }
  };
};
