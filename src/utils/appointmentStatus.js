export const APPOINTMENT_STATUSES = {
  PENDING: { label: '待確認', className: 'bg-amber-50 text-amber-600 border-amber-100' },
  CONFIRMED: { label: '已確認', className: 'bg-emerald-50 text-emerald-600 border-emerald-100' },
  CANCELLED: { label: '已取消', className: 'bg-gray-50 text-gray-400 border-gray-100' },
};

const unknownStatus = { label: '狀態未識別', className: 'bg-gray-50 text-gray-600 border-gray-200' };

export const isAppointmentStatus = (status) =>
  typeof status === 'string' && Object.hasOwn(APPOINTMENT_STATUSES, status);

export const getAppointmentStatus = (status) =>
  isAppointmentStatus(status) ? APPOINTMENT_STATUSES[status] : unknownStatus;
