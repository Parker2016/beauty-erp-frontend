import { getTaipeiDate, serializeTaipeiDateTimeInput } from './taipeiDate.js';

export const buildAppointmentReply = (appointment, startTimeInput) => {
  // 使用表單上的預約時間，讓改期後的回覆範本即時更新。
  let formattedTime = '預約時段確認中';
  const startTime = serializeTaipeiDateTimeInput(startTimeInput);
  if (startTime) {
    const [date, time] = startTimeInput.split('T');
    const [year, month, day] = date.split('-').map(Number);
    const dayName = ['日', '一', '二', '三', '四', '五', '六'][getTaipeiDate(new Date(startTime)).getDay()];
    formattedTime = `${year}/${month}/${day} (${dayName}) ${time}`;
  }

  // 施作項目
  const mainServiceNames = appointment.services?.map(s => s.name) || [];
  const addonServiceNames = appointment.addons?.map(a => `加購:${a.name}`) || [];
  const allServices = [...mainServiceNames, ...addonServiceNames].join(' ＋ ') || (appointment.service_name || '美甲服務項目');
  const providerName = appointment.provider_name?.trim();
  const providerLine = providerName ? `👤 服務人員：${providerName}\n` : '';

  return `您好，已為您確認並保留預約時段\n\n` +
    `📅 預約時間：${formattedTime}\n` +
    providerLine +
    `💅 施作項目：${allServices}\n\n` +
    `📍 工作室地址：\n臺南市東區林森路一段145號\n\n` +
    `【交通與停車資訊】\n` +
    `🛵 機車：可停在店前騎樓，不擋到出入口有位子即可停放\n` +
    `🚗 汽車：附近有兩個收費停車場\n` +
    `🅿️ https://maps.app.goo.gl/kZbFrpWMhmABUMKa8?g_st=ic\n` +
    `🅿️ https://maps.app.goo.gl/XcofuVypc1USiZeb8?g_st=ic\n\n` +
    `⚠️ 溫馨提醒：\n` +
    `・當日預約保留 10 分鐘，若超時將自動取消\n` +
    `・若需更改時間請提前 2–3 天告知\n\n` +
    `期待當天為您服務 ♡`;
};
