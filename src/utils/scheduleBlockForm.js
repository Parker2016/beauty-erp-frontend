import { addCalendarDays, formatDateKey, formatTaipeiDateTimeInput, getTaipeiDate, serializeTaipeiDateTimeInput } from './taipeiDate.js';
import { getApiErrorMessage } from './error.js';

const midnightOption = '24:00';

const getScheduleBlockTimeFields = block => {
  const [startDate, startTime] = formatTaipeiDateTimeInput(block?.start_time).split('T');
  const [endDate, endTime] = formatTaipeiDateTimeInput(block?.end_time).split('T');
  return {
    date: startDate,
    start_time: startTime ?? '',
    end_time: endDate !== startDate && endTime === '00:00' ? midnightOption : endTime ?? '',
  };
};

export const getScheduleBlockForm = ({ block, date, providerId }) => {
  const timeFields = getScheduleBlockTimeFields(block);
  return {
    ...timeFields,
    date: timeFields.date || date,
    provider_id: String(block?.provider_id ?? providerId ?? ''),
    title: block?.title ?? '',
    memo: block?.memo ?? '',
  };
};

export const getScheduleBlockTimeRange = block => {
  const { start_time, end_time } = getScheduleBlockTimeFields(block);
  return `${start_time} ～ ${end_time}`;
};

export const buildScheduleBlockPayload = (form, staffProviderId) => {
  const fieldErrors = {};
  const providerId = Number(staffProviderId ?? form.provider_id);
  const title = form.title.trim();
  const midnight = serializeTaipeiDateTimeInput(`${form.date}T00:00`);
  const start = serializeTaipeiDateTimeInput(`${form.date}T${form.start_time}`);
  const end = form.end_time === midnightOption && midnight
    ? serializeTaipeiDateTimeInput(`${formatDateKey(addCalendarDays(getTaipeiDate(new Date(midnight)), 1))}T00:00`)
    : serializeTaipeiDateTimeInput(`${form.date}T${form.end_time}`);

  if (!Number.isSafeInteger(providerId) || providerId <= 0) fieldErrors.provider_id = '請選擇服務人員。';
  if (!midnight) fieldErrors.date = '請選擇有效日期。';
  if (midnight && !start) fieldErrors.start_time = '請輸入有效的開始時間，精確到分鐘。';
  if (midnight && !end) fieldErrors.end_time = '請輸入有效的結束時間，精確到分鐘。';
  if (start && end && end <= start) fieldErrors.end_time = '結束時間必須晚於開始時間。';
  if (!title || [...title].length > 120) fieldErrors.title = '請輸入 1 至 120 字的事由。';
  if ([...form.memo].length > 2000) fieldErrors.memo = '備註最多 2000 字。';

  if (Object.keys(fieldErrors).length) return { fieldErrors };
  return { payload: { provider_id: providerId, start_time: start, end_time: end, title, memo: form.memo } };
};

export const getScheduleBlockWriteError = (error, form, fallback) => {
  if (error?.response?.status !== 400 || !form) return { error: getApiErrorMessage(error, fallback) };

  const data = error.response.data;
  const fieldErrors = {};
  for (const field of Object.keys(form)) {
    const message = getApiErrorMessage({ response: { data: data?.[field] } });
    if (message) fieldErrors[field] = message;
  }
  if (!Object.keys(fieldErrors).length) return { error: getApiErrorMessage(error, fallback) };
  const { detail, error: generalError, non_field_errors } = data;
  return {
    fieldErrors,
    error: getApiErrorMessage({ response: { data: { detail, error: generalError, non_field_errors } } }),
  };
};
