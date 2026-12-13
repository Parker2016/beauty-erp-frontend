export const defaultBookingShopId = '1';

export function parseBookingShopId(value) {
  if (typeof value !== 'string' || !/^\d{1,19}$/.test(value)) return null;
  const id = BigInt(value);
  return id > 0n && id <= 9223372036854775807n ? id.toString() : null;
}

export const bookingShopMessages = {
  missing: '找不到此預約門市',
  unconfirmed: '無法確認門市，請重試',
  empty: '此門市目前沒有可預約的服務人員',
};

export function getBookingShopStatus({ noticeStatus, isLoading, providers, providersError }) {
  if (noticeStatus === 'missing') return 'missing';
  if (isLoading) return 'loading';
  if (providers.length) return 'ready';
  if (noticeStatus === 'loading') return 'loading';
  if (noticeStatus === 'failed' || providersError) return 'unconfirmed';
  return 'empty';
}
