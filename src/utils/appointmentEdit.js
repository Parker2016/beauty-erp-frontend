import { isAppointmentStatus } from './appointmentStatus.js';
import { formatTaipeiDateTimeInput, serializeTaipeiDateTimeInput } from './taipeiDate.js';

export const getAppointmentEditForm = (appointment) => ({
  status: appointment.status,
  start_time: formatTaipeiDateTimeInput(appointment.start_time),
  final_price: appointment.final_price ?? '',
  payment_method: appointment.payment_method ?? '',
  materials_note: appointment.record?.materials_note ?? '',
  image_url: appointment.record?.image_url ?? ''
});

const normalizePrice = (value) => value === '' ? null : Number(value);

export const buildAppointmentPatch = (initial, form, editableFields) => {
  const payload = {};
  for (const field of ['status', 'start_time', 'final_price', 'payment_method']) {
    if (!editableFields.includes(field)) continue;
    if (field === 'final_price') {
      const price = normalizePrice(form.final_price);
      if (price === normalizePrice(initial.final_price)) continue;
      if (price !== null && !Number.isSafeInteger(price)) return null;
      payload.final_price = price;
    } else if (form[field] !== initial[field]) {
      if (field === 'start_time') {
        const startTime = serializeTaipeiDateTimeInput(form.start_time);
        if (!startTime) return null;
        payload.start_time = startTime;
      } else if (field === 'status') {
        if (!isAppointmentStatus(form.status)) return null;
        payload.status = form.status;
      } else {
        payload[field] = form[field] || null;
      }
    }
  }

  if (editableFields.includes('record')) {
    const record = {};
    for (const field of ['materials_note', 'image_url']) {
      const value = form[field].trim();
      if (value !== initial[field].trim()) record[field] = value;
    }
    if (Object.keys(record).length) payload.record = record;
  }

  return Object.keys(payload).length ? payload : null;
};
