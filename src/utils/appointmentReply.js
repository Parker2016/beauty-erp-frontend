import { getTaipeiDate, serializeTaipeiDateTimeInput } from './taipeiDate.js';

export const APPOINTMENT_CONFIRMATION_KEY = 'appointment_confirmation';

export const APPOINTMENT_REPLY_VARIABLES = Object.freeze({
  customer_name: '顧客姓名',
  appointment_datetime: '預約日期與時間',
  appointment_date: '預約日期',
  appointment_time: '預約時間',
  provider_name: '服務人員',
  service_items: '施作項目及加購',
  final_price: '實收金額',
  shop_name: '店家名稱',
  customer_note: '顧客預約備註',
});

const DEFAULT_APPOINTMENT_REPLY = [
  '您好，已為您確認並保留預約時段',
  '',
  '📅 預約時間：{{appointment_datetime}}',
  '👤 服務人員：{{provider_name}}',
  '💅 施作項目：{{service_items}}',
  '',
  '📍 工作室地址：',
  '臺南市東區林森路一段145號',
  '',
  '【交通與停車資訊】',
  '🛵 機車：可停在店前騎樓，不擋到出入口有位子即可停放',
  '🚗 汽車：附近有兩個收費停車場',
  '🅿️ https://maps.app.goo.gl/kZbFrpWMhmABUMKa8?g_st=ic',
  '🅿️ https://maps.app.goo.gl/XcofuVypc1USiZeb8?g_st=ic',
  '',
  '⚠️ 溫馨提醒：',
  '・當日預約保留 10 分鐘，若超時將自動取消',
  '・若需更改時間請提前 2–3 天告知',
  '',
  '期待當天為您服務 ♡',
].join('\n');

const variablePattern = /\{\{([a-z][a-z0-9_]*)\}\}(?!\})/g;
const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
const amountFormat = new Intl.NumberFormat('zh-TW');
const textValue = (value) => typeof value === 'string' ? value.trim() : '';
export const normalizeReplyContent = (text) => text.replace(/\r\n?/g, '\n');

const isAllowedVariable = (key, variables) => Object.hasOwn(APPOINTMENT_REPLY_VARIABLES, key) && Object.hasOwn(variables, key);

export const insertReplyVariable = (content, key, start, end) => {
  const token = '{{' + key + '}}';
  return { content: content.slice(0, start) + token + content.slice(end), caret: start + token.length };
};

export const getUnknownReplyVariables = (content, variables = APPOINTMENT_REPLY_VARIABLES) => [
  ...new Set([...content.matchAll(variablePattern)]
    .filter(match => content[match.index - 1] !== '{' && !isAllowedVariable(match[1], variables))
    .map(([, key]) => key)),
];

const formatAppointmentTime = (input) => {
  const startTime = serializeTaipeiDateTimeInput(input);
  if (!startTime) return { date: '', time: '', datetime: '預約時段確認中' };

  const [day, time] = input.split('T');
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const weekday = weekdays[getTaipeiDate(new Date(startTime)).getDay()];
  const date = [year, month, dayOfMonth].join('/') + ' (' + weekday + ')';
  return { date, time, datetime: date + ' ' + time };
};

const formatPrice = (value) => {
  if (typeof value !== 'number' && !/^[+.\de-]+$/i.test(textValue(value))) return '';
  const amount = Number(value);
  return Number.isSafeInteger(amount) ? 'NT$ ' + amountFormat.format(amount) : '';
};

const getCustomerNote = (memo) => {
  // 預約留言同時包含聯絡資料，只擷取標示的客製備註區段。
  const sections = normalizeReplyContent(textValue(memo)).split(/^\[([^\]\n]+)\][ \t]*$/m);
  const headings = sections.flatMap((section, index) => index % 2 === 1 && section === '客人客製備註' ? [index] : []);
  if (headings.length !== 1) return '';

  const note = sections[headings[0] + 1].split('\n')
    .filter(line => !/^\s*(姓名|LINE 暱稱|電話|Email|生日)\s*[:：]/i.test(line)).join('\n').trim();
  return note === '無' ? '' : note;
};

export const getAppointmentReplyValues = (appointment, startTimeInput, {
  finalPrice = appointment.final_price, shopName,
} = {}) => {
  const { date, time, datetime } = formatAppointmentTime(startTimeInput);
  const services = appointment.services?.map(service => service.name) || [];
  const addons = appointment.addons?.map(addon => '加購:' + addon.name) || [];

  return {
    customer_name: textValue(appointment.customer?.name) || textValue(appointment.customer_name),
    appointment_datetime: datetime,
    appointment_date: date,
    appointment_time: time,
    provider_name: textValue(appointment.provider_name),
    service_items: [...services, ...addons].join(' ＋ ') || appointment.service_name || '美甲服務項目',
    final_price: formatPrice(finalPrice),
    shop_name: textValue(shopName),
    customer_note: getCustomerNote(appointment.memo),
  };
};

export const renderReplyTemplate = (content, values, variables = APPOINTMENT_REPLY_VARIABLES) => (
  normalizeReplyContent(content).split('\n').flatMap(line => {
    let hasMissingValue = false;
    let keepLine = false;
    const rendered = line.replace(variablePattern, (token, key, offset) => {
      if (line[offset - 1] === '{') return token;
      if (!isAllowedVariable(key, variables)) {
        keepLine = true;
        return token;
      }
      const value = Object.hasOwn(values, key) ? values[key] : '';
      if (value == null || value === '') {
        hasMissingValue = true;
        return '';
      }
      keepLine = true;
      return value;
    });
    return hasMissingValue && !keepLine ? [] : [rendered];
  }).join('\n')
);

export const buildAppointmentReply = (appointment, startTimeInput, { template, ...options } = {}) => {
  const values = getAppointmentReplyValues(appointment, startTimeInput, options);
  if (template) {
    const content = renderReplyTemplate(template.content, values, template.variables);
    if (content.trim()) return content;
    const defaultContent = renderReplyTemplate(template.default_content, values, template.variables);
    if (defaultContent.trim()) return defaultContent;
  }
  return renderReplyTemplate(DEFAULT_APPOINTMENT_REPLY, values);
};
