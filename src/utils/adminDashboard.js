import { addCalendarDays, addCalendarMonths, formatDateKey } from './taipeiDate.js';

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
