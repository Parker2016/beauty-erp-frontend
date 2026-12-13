import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Children, createElement, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { runnerImport } from 'vite';
import { getCalendarEventKey, getCalendarProviderLabel, getDashboardDateRange, getDashboardPeriodMetrics, getSelectedCalendarEvent } from '../src/utils/adminDashboard.js';
import { canEditCalendarAppointment, canEditCalendarScheduleBlock, getAdminPermissions, getAppointmentEditableFields, getShiftPermissions } from '../src/utils/adminPermissions.js';
import { buildAppointmentPatch, getAppointmentEditForm } from '../src/utils/appointmentEdit.js';
import {
  APPOINTMENT_CONFIRMATION_KEY, APPOINTMENT_REPLY_VARIABLES, buildAppointmentReply, getAppointmentReplyValues,
  getUnknownReplyVariables, insertReplyVariable, renderReplyTemplate,
} from '../src/utils/appointmentReply.js';
import { APPOINTMENT_STATUSES, getAppointmentStatus, isAppointmentStatus } from '../src/utils/appointmentStatus.js';
import { bookingNoticeLimits, defaultBookingNotice } from '../src/utils/bookingNotice.js';
import { groupServiceItems, toggleBookingService } from '../src/utils/bookingServices.js';
import { getApiErrorMessage } from '../src/utils/error.js';
import { buildScheduleBlockPayload, getScheduleBlockForm } from '../src/utils/scheduleBlockForm.js';
import {
  buildServiceReorderItems, getServiceCategoryLabel, getServiceMoveBounds, getServiceSections, startServiceReorder,
} from '../src/utils/serviceOrdering.js';
import {
  addCalendarDays, addCalendarMonths, formatDateKey, formatTaipeiTime, getCalendarWeek,
  getMillisecondsUntilTaipeiMidnight, getTaipeiDate, isFutureTaipeiDate,
  serializeTaipeiDateTimeInput,
} from '../src/utils/taipeiDate.js';

const handService = { id: 1, category: 'HAND' };
const anotherHandService = { id: 2, category: 'HAND' };
const footService = { id: 3, category: 'FOOT' };

test('不同服務分類可同時選取', () => {
  const selected = toggleBookingService([], handService);
  assert.deepEqual(toggleBookingService(selected, footService), [handService, footService]);
});

test('點選同分類的另一項目時，只替換該分類的選項', () => {
  const selected = [handService, footService];
  assert.deepEqual(toggleBookingService(selected, anotherHandService), [footService, anotherHandService]);
  assert.deepEqual(selected, [handService, footService]);
});

test('再點已選服務只取消該項，保留其他分類', () => {
  const remaining = toggleBookingService([handService, footService], { ...handService });
  assert.deepEqual(remaining, [footService]);
  assert.deepEqual(toggleBookingService(remaining, footService), []);
});

test('同分類排序都是零時，上下移均會重編且只送出該分類的變更', () => {
  const first = { id: 1, category: 'HAND', sort_order: 0 };
  const second = { id: 3, category: 'HAND', sort_order: 0 };
  const third = { id: 5, category: 'HAND', sort_order: 0 };
  const foot = { id: 2, category: 'FOOT', sort_order: 0 };
  const ear = { id: 4, category: 'EAR', sort_order: 0 };
  const rows = [first, foot, second, ear, third];
  const groups = groupServiceItems(rows);
  const hand = groups.get('HAND');
  const expected = [{ id: 3, sort_order: 1 }, { id: 1, sort_order: 2 }, { id: 5, sort_order: 3 }];

  assert.deepEqual(buildServiceReorderItems(hand, first.id, 1), expected);
  assert.deepEqual(buildServiceReorderItems(hand, second.id, -1), expected);
  assert.deepEqual(hand, [first, second, third]);
  assert.deepEqual(groups.get('FOOT'), [foot]);
  assert.deepEqual(groups.get('EAR'), [ear]);
  assert.ok(rows.every(service => service.sort_order === 0));

  const numbered = hand.map((service, index) => ({ ...service, sort_order: index + 1 }));
  assert.deepEqual(buildServiceReorderItems(numbered, second.id, -1), expected.slice(0, 2));
});

test('同分類的首尾限制也適用於兩種標記的加購', () => {
  const addOnFlag = { id: 7, category: 'HAND', is_addon: true, sort_order: 0 };
  const addOnCategory = { id: 8, category: 'ADDON', is_addon: false, sort_order: 0 };
  const groups = groupServiceItems([handService, addOnFlag, footService, addOnCategory]);
  const addons = groups.get('ADDON');
  assert.deepEqual(addons, [addOnFlag, addOnCategory]);
  assert.deepEqual(getServiceMoveBounds(addons, 7), { canMoveUp: false, canMoveDown: true });
  assert.deepEqual(getServiceMoveBounds(addons, 8), { canMoveUp: true, canMoveDown: false });
  assert.deepEqual(getServiceMoveBounds(groups.get('HAND'), 1), { canMoveUp: false, canMoveDown: false });
  assert.deepEqual(buildServiceReorderItems(addons, 7, -1), []);
  assert.deepEqual(buildServiceReorderItems(addons, 8, 1), []);
  assert.deepEqual(buildServiceReorderItems(addons, 8, -1), [{ id: 8, sort_order: 1 }, { id: 7, sort_order: 2 }]);
});

test('顧客預約主服務及加購分組保留後端的排序與同分順序', () => {
  const rows = [
    { id: 11, name: 'Z 款', category: 'HAND', sort_order: 0 },
    { id: 12, name: 'Z 加購', category: 'ADDON', sort_order: 0 },
    { id: 2, name: '足部 Z', category: 'FOOT', sort_order: 1 },
    { id: 3, name: 'Z 卸甲', category: 'PURE_REMOVAL', sort_order: 1 },
    { id: 4, name: '采耳 Z', category: 'EAR', sort_order: 1 },
    { id: 5, name: 'A 款', category: 'HAND', sort_order: 1 },
    { id: 6, name: 'B 款', category: 'HAND', sort_order: 1 },
    { id: 1, name: 'A 加購', category: 'HAND', is_addon: true, sort_order: 2 },
    { id: 13, name: '足部 A', category: 'FOOT', sort_order: 2 },
    { id: 14, name: 'A 卸甲', category: 'PURE_REMOVAL', sort_order: 2 },
    { id: 15, name: '采耳 A', category: 'EAR', sort_order: 2 },
  ];
  const groups = groupServiceItems(rows);
  for (const [category, ids] of [
    ['HAND', [11, 5, 6]], ['FOOT', [2, 13]], ['PURE_REMOVAL', [3, 14]], ['EAR', [4, 15]], ['ADDON', [12, 1]],
  ]) {
    assert.deepEqual(groups.get(category).map(service => service.id), ids);
  }
});

test('服務管理區塊按固定分類順序呈現並將未知分類放在最後', () => {
  const rows = [
    { id: 1, category: 'NEW_GROUP', sort_order: 0 },
    { id: 2, category: 'FOOT', sort_order: 0 },
    { id: 3, category: 'EAR', sort_order: 0 },
    { id: 4, category: 'PURE_REMOVAL', sort_order: 0 },
    { id: 5, category: 'HAND', is_addon: true, sort_order: 0 },
    { id: 6, category: 'HAND', sort_order: 0 },
    { id: 7, category: 'NEW_GROUP', sort_order: 0 },
    { id: 8, category: 'ANOTHER_GROUP', sort_order: 0 },
    { id: 9, category: 'ADDON', sort_order: 0 },
    { id: 10, category: 'HAND', sort_order: 0 },
    { id: 4_000, category: 'HAND', sort_order: 0 },
    { id: 12, category: 'HAND', sort_order: 1 },
  ];
  const sections = getServiceSections(groupServiceItems(rows));
  assert.deepEqual(sections.map(({ category, title, items }) => [category, title, items.map(item => item.id)]), [
    ['HAND', '手部美甲', [6, 10, 4_000, 12]],
    ['FOOT', '足部美甲', [2]],
    ['PURE_REMOVAL', '純保養／純卸甲', [4]],
    ['EAR', '采耳', [3]],
    ['ADDON', '加購項目', [5, 9]],
    ['NEW_GROUP', '其他分類（NEW_GROUP）', [1, 7]],
    ['ANOTHER_GROUP', '其他分類（ANOTHER_GROUP）', [8]],
  ]);
  assert.deepEqual(getServiceSections(new Map()), []);
});

test('依分類渲染後只移動畫面上相鄰的項目，區塊首尾不可越界', () => {
  const rows = [
    { id: 1, category: 'HAND', sort_order: 0 },
    { id: 2, category: 'FOOT', sort_order: 0 },
    { id: 3, category: 'HAND', sort_order: 0 },
    { id: 4, category: 'FOOT', sort_order: 0 },
    { id: 5, category: 'HAND', sort_order: 0 },
  ];
  const [hand, foot] = getServiceSections(groupServiceItems(rows));
  for (const { items } of [hand, foot]) {
    assert.deepEqual(getServiceMoveBounds(items, items[0].id), { canMoveUp: false, canMoveDown: true });
    assert.deepEqual(getServiceMoveBounds(items, items.at(-1).id), { canMoveUp: true, canMoveDown: false });
    assert.deepEqual(buildServiceReorderItems(items, items[0].id, -1), []);
    assert.deepEqual(buildServiceReorderItems(items, items.at(-1).id, 1), []);
  }
  assert.deepEqual(buildServiceReorderItems(hand.items, 3, 1), [
    { id: 1, sort_order: 1 }, { id: 5, sort_order: 2 }, { id: 3, sort_order: 3 },
  ]);
  assert.deepEqual(foot.items.map(item => item.id), [2, 4]);
});

test('店長、已指派員工與訪客使用各自的權限範圍', () => {
  assert.deepEqual(getAdminPermissions({ role: 'MANAGER', shop_id: 18, provider_id: 41 }), {
    shopId: 18, canAccessBackOffice: true, canManageShop: true, staffProviderId: null,
  });
  assert.deepEqual(getAdminPermissions({ role: 'STAFF', shop_id: 18, provider_id: 41 }), {
    shopId: 18, canAccessBackOffice: true, canManageShop: false, staffProviderId: 41,
  });
  for (const user of [null, { role: 'STAFF', shop_id: 18 }, { role: 'CUSTOMER', shop_id: 18, provider_id: 41 }]) {
    const permissions = getAdminPermissions(user);
    assert.equal(permissions.canAccessBackOffice, false);
    assert.equal(permissions.canManageShop, false);
    assert.equal(permissions.staffProviderId, null);
  }
});

test('排班對象只由店長切換，美甲師固定為本人，未綁定者停用寫入', () => {
  const manager = { role: 'MANAGER', shop_id: 18 };
  assert.deepEqual(getShiftPermissions(manager), {
    shopId: 18, providerId: 'all', canAccessShifts: true, canSwitchProvider: true, canWriteShifts: false,
  });
  for (const providerId of [41, '42']) {
    assert.deepEqual(getShiftPermissions(manager, providerId), {
      shopId: 18, providerId, canAccessShifts: true, canSwitchProvider: true, canWriteShifts: true,
    });
  }
  const bound = { role: 'STAFF', shop_id: 18, provider_id: 41 };
  for (const attemptedTarget of ['all', 42]) {
    assert.deepEqual(getShiftPermissions(bound, attemptedTarget), {
      shopId: 18, providerId: 41, canAccessShifts: true, canSwitchProvider: false, canWriteShifts: true,
    });
  }
  assert.deepEqual(getShiftPermissions({ ...bound, provider_id: null }, 42), {
    shopId: 18, providerId: null, canAccessShifts: false, canSwitchProvider: false, canWriteShifts: false,
  });
  assert.equal(getShiftPermissions({ ...bound, shop_id: null }).canWriteShifts, false);
});

test('營運看板以所選區間顯示營收、拆帳與預約數', () => {
  const stats = {
    revenue: { today: 300, week: 900, month: 2400 },
    today_counts: { total: 10, pending: 5, confirmed: 5 },
    period: {
      start_date: '2026-11-01', end_date: '2026-11-30',
      revenue: {
        total: 1200,
        by_payment_method: { CASH: 500, TRANSFER: 600, UNCLASSIFIED: 100 },
        by_service_category: { NAIL: 800, EAR: 400 },
      },
      counts: { total: 4, pending: 1, confirmed: 2 },
    },
  };
  assert.deepEqual(getDashboardPeriodMetrics(stats), {
    totalRevenue: '$1,200',
    paymentBreakdown: [
      { label: '現金', amount: '$500' }, { label: '匯款', amount: '$600' }, { label: '未分類', amount: '$100' },
    ],
    serviceBreakdown: [{ label: '美甲', amount: '$800' }, { label: '采耳', amount: '$400' }],
    counts: { total: 4, pending: 1, confirmed: 2 },
  });

  const emptyMetrics = {
    totalRevenue: '$0',
    paymentBreakdown: [
      { label: '現金', amount: '$0' }, { label: '匯款', amount: '$0' }, { label: '未分類', amount: '$0' },
    ],
    serviceBreakdown: [{ label: '美甲', amount: '$0' }, { label: '采耳', amount: '$0' }],
    counts: { total: 0, pending: 0, confirmed: 0 },
  };
  assert.deepEqual(getDashboardPeriodMetrics(undefined), emptyMetrics);
  assert.deepEqual(getDashboardPeriodMetrics({ ...stats, period: undefined }), emptyMetrics);
  assert.deepEqual(getDashboardPeriodMetrics({ period: {
    revenue: { total: 0, by_payment_method: { CASH: 0, TRANSFER: 0, UNCLASSIFIED: 0 },
      by_service_category: { NAIL: 0, EAR: 0 } },
    counts: { total: 0, pending: 0, confirmed: 0 },
  } }), emptyMetrics);
});

test('預約編輯彈窗逐筆顯示服務與加購的中文分類，未知分類省略標籤', async () => {
  for (const [item, expected] of [
    [{ category: 'HAND' }, '手部美甲'],
    [{ category: 'FOOT' }, '足部美甲'],
    [{ category: 'PURE_REMOVAL' }, '純保養／純卸甲'],
    [{ category: 'EAR' }, '采耳'],
    [{ category: 'ADDON' }, '加購項目'],
    [{ category: 'HAND', is_addon: true }, '加購項目'],
    [{ is_addon: true }, '加購項目'],
    [{ category: 'UNKNOWN' }, null],
    [{ category: null }, null],
    [{ category: '' }, null],
    [{}, null],
  ]) {
    assert.equal(getServiceCategoryLabel(item), expected);
  }

  const modal = await readFile(new URL('../src/components/AppointmentEditModal.jsx', import.meta.url), 'utf8');
  assert.match(modal, /<AppointmentServiceItems items=\{appointment\.services\} \/>/);
  assert.match(modal, /<AppointmentServiceItems items=\{appointment\.addons\} \/>/);
  assert.match(modal, /items\.map\(item => \{\s*const categoryLabel = getServiceCategoryLabel\(item\);/);
  assert.match(modal, /\{item\.name\}<\/span>\s*\{categoryLabel && \([\s\S]*?\{categoryLabel\}/);
});

test('預約回覆範本在表單時間與施作項目之間帶出服務人員', () => {
  const reply = buildAppointmentReply({
    provider_name: ' 小安 ',
    services: [{ name: '手部單色' }],
    addons: [{ name: '延甲' }],
  }, '2030-02-15T13:30');

  assert.equal(reply.split('\n\n')[1], [
    '📅 預約時間：2030/2/15 (五) 13:30',
    '👤 服務人員：小安',
    '💅 施作項目：手部單色 ＋ 加購:延甲',
  ].join('\n'));
});

test('預約回覆範本在服務人員名稱缺漏時省略該行，不留下多餘空行', () => {
  for (const detail of [{}, { provider_name: null }, { provider_name: '  ' }]) {
    const reply = buildAppointmentReply(detail, '2030-02-15T13:30');
    assert.doesNotMatch(reply, /服務人員|undefined|null/);
    assert.equal(reply.split('\n\n')[1], '📅 預約時間：2030/2/15 (五) 13:30\n💅 施作項目：美甲服務項目');
  }
});

test('預約確認系統預設逐字保留地址、停車連結、換行及表單時間', () => {
  const expected = [
    '您好，已為您確認並保留預約時段',
    '',
    '📅 預約時間：2030/2/15 (五) 13:30',
    '👤 服務人員：小安',
    '💅 施作項目：手部單色 ＋ 加購:延甲',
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

  assert.equal(buildAppointmentReply({
    start_time: '2030-02-14T13:30:00+08:00', provider_name: ' 小安 ',
    services: [{ name: '手部單色' }], addons: [{ name: '延甲' }],
  }, '2030-02-15T13:30'), expected);

  assert.equal(buildAppointmentReply({ service_name: '舊版服務' }, ''), expected
    .replace('2030/2/15 (五) 13:30', '預約時段確認中')
    .replace('👤 服務人員：小安\n', '')
    .replace('手部單色 ＋ 加購:延甲', '舊版服務'));
});

test('回覆變數只做單輪字面替換，保留未知變數、一般大括號與原有空行', () => {
  const values = getAppointmentReplyValues({
    customer: { name: '<林$&{{shop_name}}>' },
    provider_name: '',
    memo: '[客人客製備註]\n無',
    final_price: 0,
  }, '2030-02-15T13:30', { shopName: '範例工作室' });
  const content = [
    '{{customer_name}} {{customer_name}} {店內用} {{{shop_name}}}',
    '人員：{{provider_name}}',
    '實收：{{final_price}}',
    '日期：{{appointment_date}} 上午標記 {{appointment_time}} {{provider_name}}',
    '備註：{{customer_note}}',
    '',
    '{{custmer_name}} {{constructor}} {{provider_name}}',
    '{{shop_name}}',
  ].join('\r\n');
  assert.equal(renderReplyTemplate(content, values), [
    '<林$&{{shop_name}}> <林$&{{shop_name}}> {店內用} {{{shop_name}}}',
    '實收：NT$ 0',
    '日期：2030/2/15 (五) 上午標記 13:30 ',
    '',
    '{{custmer_name}} {{constructor}} ',
    '範例工作室',
  ].join('\n'));
  assert.deepEqual(getUnknownReplyVariables(content + ' {{custmer_name}}'), ['custmer_name', 'constructor']);
  assert.equal(renderReplyTemplate('{{shop_name}} {{customer_name}}', values, {
    customer_name: '顧客姓名',
  }), '{{shop_name}} <林$&{{shop_name}}>');
});

test('回覆備註只使用可辨識的顧客備註區段，省略聯絡資料與缺值', () => {
  const contact = '[客戶聯絡資料]\r\n姓名: 林小姐\r\nLINE 暱稱: 林\r\n電話: 0912345678\r\nEmail: lin@example.test\r\n生日: 1990-02-15';
  const memo = contact + '\r\n\r\n[客人客製備註]\r\n希望保留短方形\r\n\r\n第二段';
  assert.equal(getAppointmentReplyValues({ memo }, '').customer_note, '希望保留短方形\n\n第二段');
  assert.equal(getAppointmentReplyValues({ memo: '[客人客製備註]\n保留短方形\n' + contact }, '').customer_note, '保留短方形');
  assert.equal(getAppointmentReplyValues({ memo: '[客人客製備註]\n電話: 0912345678\nEmail: lin@example.test' }, '').customer_note, '');
  for (const oldMemo of [undefined, '', contact, '舊版自由格式\n電話: 0912345678', contact + '\n\n[客人客製備註]\n 無 ']) {
    assert.equal(getAppointmentReplyValues({ memo: oldMemo }, '').customer_note, '');
  }
  for (const finalPrice of [null, '', '  ', 'foo', '1.5', false, Infinity, '0x60']) {
    assert.equal(getAppointmentReplyValues({ final_price: 200 }, '', { finalPrice }).final_price, '');
  }
});

test('只含缺值的客製回覆改用系統預設，預設也無法渲染時使用前端內建文字', () => {
  const template = {
    content: '備註：{{customer_note}}\n金額：{{final_price}}',
    default_content: '本店預設 {{customer_name}}',
    variables: APPOINTMENT_REPLY_VARIABLES,
  };
  const detail = { customer_name: '林小姐' };
  assert.equal(buildAppointmentReply(detail, '', { template }), '本店預設 林小姐');
  assert.equal(buildAppointmentReply(detail, '', { template, finalPrice: '0' }), '金額：NT$ 0');
  assert.equal(buildAppointmentReply(detail, '', {
    template: { ...template, default_content: '{{provider_name}}' },
  }), buildAppointmentReply(detail, ''));
});

test('插入變數保留文字，並回傳插入或取代選取範圍後的游標', () => {
  assert.deepEqual(insertReplyVariable('💅你好', 'customer_name', 2, 2), {
    content: '💅{{customer_name}}你好', caret: '💅{{customer_name}}'.length,
  });
  assert.deepEqual(insertReplyVariable('你好 小姐\n歡迎', 'customer_name', 3, 5), {
    content: '你好 {{customer_name}}\n歡迎', caret: '你好 {{customer_name}}'.length,
  });
});

test('共用預約狀態只提供三種選項，未知值一律使用中性標籤與樣式', () => {
  const options = Object.entries(APPOINTMENT_STATUSES).map(([value, { label }]) => [value, label]);
  assert.deepEqual(options, [
    ['PENDING', '待確認'], ['CONFIRMED', '已確認'], ['CANCELLED', '已取消'],
  ]);
  for (const [value, label] of options) {
    assert.equal(isAppointmentStatus(value), true);
    assert.equal(getAppointmentStatus(value).label, label);
  }
  for (const value of ['COMPLETED', 'UNKNOWN', 'constructor', null, undefined]) {
    assert.equal(isAppointmentStatus(value), false);
    assert.equal(getAppointmentStatus(value).label, '狀態未識別');
    assert.match(getAppointmentStatus(value).className, /text-gray-600/);
  }
});

const staff = { role: 'STAFF', shop_id: 18, provider_id: 41 };
const appointment = {
  id: 73, shop_id: 18, provider_id: 41, status: 'PENDING',
  start_time: '2030-02-15T05:30:00Z', final_price: 1200, payment_method: null,
  record: { materials_note: '原色號', image_url: 'https://example.test/nail.jpg' },
};

test('後台權限依明細的店別與設計師歸屬開放預約欄位', () => {
  const manager = { role: 'MANAGER', shop_id: 18 };
  const coworkerAppointment = { ...appointment, provider_id: 42 };
  const sharedFields = ['status', 'start_time', 'final_price', 'payment_method', 'record'];
  assert.deepEqual(getAppointmentEditableFields(staff, appointment), sharedFields);
  assert.deepEqual(getAppointmentEditableFields(staff, coworkerAppointment), []);
  for (const detail of [appointment, coworkerAppointment]) {
    assert.deepEqual(getAppointmentEditableFields(manager, detail), [...sharedFields, 'memo', 'service_ids']);
  }
  for (const detail of [null, { ...appointment, shop_id: null }, { ...appointment, provider_id: null },
    { ...appointment, shop_id: 19 }]) {
    assert.deepEqual(getAppointmentEditableFields(manager, detail), []);
    assert.deepEqual(getAppointmentEditableFields(staff, detail), []);
  }
  assert.deepEqual(getAppointmentEditableFields({ ...staff, provider_id: null }, appointment), []);
});

test('預約 PATCH 只包含正規化後有變更的欄位，保留 0 與清除的 null', () => {
  const fields = getAppointmentEditableFields(staff, appointment);
  const initial = getAppointmentEditForm({ ...appointment, payment_method: 'CASH' });
  for (const [changes, expected] of [
    [{ payment_method: 'TRANSFER' }, { payment_method: 'TRANSFER' }],
    [{ payment_method: '' }, { payment_method: null }],
    [{ final_price: '0' }, { final_price: 0 }],
    [{ final_price: '' }, { final_price: null }],
    [{ status: 'CONFIRMED' }, { status: 'CONFIRMED' }],
    [{ materials_note: '新色號' }, { record: { materials_note: '新色號' } }],
    [{ image_url: '' }, { record: { image_url: '' } }],
    [{}, null],
    [{ final_price: '1200', materials_note: ' 原色號 ', payment_method: 'CASH' }, null],
    [{ final_price: '1.5' }, null],
    [{ start_time: '' }, null],
  ]) {
    assert.deepEqual(buildAppointmentPatch(initial, { ...initial, ...changes }, fields), expected);
  }
  const deniedFields = getAppointmentEditableFields(staff, { ...appointment, provider_id: 42 });
  assert.equal(buildAppointmentPatch(initial, { ...initial, status: 'CONFIRMED' }, deniedFields), null);
  assert.equal(buildAppointmentPatch(initial, { ...initial, memo: '新備註' }, fields), null);
});

test('預約 PATCH 只允許三種合法狀態，既有未知狀態不干擾其他欄位', () => {
  const fields = getAppointmentEditableFields(staff, appointment);
  const initial = getAppointmentEditForm(appointment);
  const unknown = { ...initial, status: 'COMPLETED' };

  for (const status of ['PENDING', 'CONFIRMED', 'CANCELLED']) {
    assert.deepEqual(buildAppointmentPatch(unknown, { ...unknown, status }, fields), { status });
  }
  for (const status of ['COMPLETED', 'UNKNOWN', 'constructor', '', null, undefined]) {
    assert.equal(buildAppointmentPatch(initial, { ...initial, status, final_price: 0 }, fields), null);
  }
  assert.equal(buildAppointmentPatch(unknown, unknown, fields), null);
  assert.deepEqual(buildAppointmentPatch(unknown, { ...unknown, final_price: 0 }, fields), { final_price: 0 });
});

test('預約改期使用台北牆鐘時間，與瀏覽器時區無關', (t) => {
  const previous = process.env.TZ;
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });

  const fields = getAppointmentEditableFields(staff, appointment);
  for (const timeZone of ['America/Los_Angeles', 'Asia/Taipei']) {
    process.env.TZ = timeZone;
    const form = getAppointmentEditForm(appointment);
    assert.equal(form.start_time, '2030-02-15T13:30', timeZone);
    assert.equal(buildAppointmentPatch(form, form, fields), null, timeZone);
    assert.deepEqual(buildAppointmentPatch(form, { ...form, start_time: '2030-02-16T00:15' }, fields), {
      start_time: '2030-02-16T00:15:00+08:00',
    }, timeZone);
    assert.equal(serializeTaipeiDateTimeInput('2030-02-30T13:30'), null, timeZone);
  }
});

test('DRF 錯誤解析保留主要訊息、欄位陣列與網路錯誤', () => {
  const fallback = '請稍後再試';
  const cases = [
    [{ response: { data: { error: '最多 90 天', detail: '次要訊息' } } }, '最多 90 天'],
    [{ response: { data: { detail: ['沒有權限'] } } }, '沒有權限'],
    [{ response: { data: { non_field_errors: ['時段衝突'] } } }, '時段衝突'],
    [{ response: { data: { service_ids: ['必填'], record: { image_url: ['格式錯誤', '必填'] } } } }, '必填、格式錯誤'],
    [{ response: { data: '找不到預約' } }, '找不到預約'],
    [{ response: { data: '<html>Proxy error</html>' } }, fallback],
    [{ code: 'ERR_NETWORK' }, '網路連線異常，請確認網路後再試。'],
  ];
  for (const [error, expected] of cases) assert.equal(getApiErrorMessage(error, fallback), expected);
});

test('台北凌晨的週界與月底切月不受瀏覽器時區影響', (t) => {
  const previous = process.env.TZ;
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });

  const midnight = new Date('2026-02-02T00:30:00+08:00');
  for (const timeZone of ['Asia/Taipei', 'America/Los_Angeles']) {
    process.env.TZ = timeZone;
    const week = getCalendarWeek(getTaipeiDate(midnight)).map(formatDateKey);
    assert.equal(week[0], '2026-02-02', timeZone);
    assert.equal(week[6], '2026-02-08', timeZone);
    assert.equal(formatTaipeiTime('2026-02-01T16:30:00Z'), '00:30', timeZone);
    assert.equal(formatDateKey(addCalendarMonths(new Date(2026, 0, 31), 1)), '2026-02-01', timeZone);
    assert.equal(formatDateKey(addCalendarMonths(new Date(2026, 11, 31), 1)), '2027-01-01', timeZone);
  }
});

test('台北 23:59 能預約隔日，00:00 起該日立即失效', (t) => {
  const previous = process.env.TZ;
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });

  const sameDay = '2026-12-31';
  const selectedDate = '2027-01-01';
  const nextDate = '2027-01-02';
  const beforeMidnight = new Date('2026-12-31T15:59:59.999Z');
  const midnight = new Date('2026-12-31T16:00:00.000Z');

  for (const timeZone of ['Asia/Taipei', 'America/Los_Angeles']) {
    process.env.TZ = timeZone;
    const dates = [sameDay, selectedDate, nextDate];
    assert.deepEqual(dates.filter(date => isFutureTaipeiDate(date, beforeMidnight)), [selectedDate, nextDate], timeZone);
    assert.deepEqual(dates.filter(date => isFutureTaipeiDate(date, midnight)), [nextDate], timeZone);
    assert.equal(getMillisecondsUntilTaipeiMidnight(beforeMidnight), 1, timeZone);
    assert.equal(getMillisecondsUntilTaipeiMidnight(midnight), 86_400_000, timeZone);
  }
});

test('行程表單以台北日期換算分鐘精度與次日午夜', (t) => {
  const originalTZ = process.env.TZ;
  t.after(() => {
    if (originalTZ === undefined) delete process.env.TZ;
    else process.env.TZ = originalTZ;
  });
  for (const timeZone of ['America/Los_Angeles', 'Asia/Taipei']) {
    process.env.TZ = timeZone;
    const form = {
      ...getScheduleBlockForm({ date: '2026-12-31', providerId: 99 }),
      start_time: '23:41', end_time: '24:00', title: ' 去銀行辦事 ', memo: ' 帶印章 ',
    };
    const { payload } = buildScheduleBlockPayload(form);
    assert.deepEqual(payload, {
      provider_id: 99, start_time: '2026-12-31T23:41:00+08:00', end_time: '2027-01-01T00:00:00+08:00',
      title: '去銀行辦事', memo: ' 帶印章 ',
    }, timeZone);
    assert.deepEqual(getScheduleBlockForm({ block: { ...payload, end_time: '2026-12-31T16:00:00Z' } }), {
      ...form, title: '去銀行辦事',
    }, timeZone);
    assert.equal(buildScheduleBlockPayload(form, 41).payload.provider_id, 41);
    assert.ok(buildScheduleBlockPayload({ ...form, start_time: '23:41:01' }).fieldErrors.start_time);
    assert.ok(buildScheduleBlockPayload({ ...form, start_time: '24:00' }).fieldErrors.start_time);
    assert.ok(buildScheduleBlockPayload({ ...form, end_time: '23:41' }).fieldErrors.end_time);
    assert.ok(buildScheduleBlockPayload({ ...form, end_time: '23:40' }).fieldErrors.end_time);
    assert.ok(buildScheduleBlockPayload({ ...form, date: '2026-02-30' }).fieldErrors.date);
    assert.ok(buildScheduleBlockPayload({ ...form, title: '事'.repeat(121) }).fieldErrors.title);
    assert.ok(buildScheduleBlockPayload({ ...form, memo: '事'.repeat(2001) }).fieldErrors.memo);
  }
});

describe('JWT 請求與工作階段', () => {
  const user = { id: 5, role: 'STAFF', shop_id: 18, provider_id: 41 };
  const keys = ['access_token', 'refresh_token', 'user_profile'];
  const storage = new Map();
  let http;
  let session;
  let requests;
  let originalAdapter;
  let originalStorage;

  before(async () => {
    originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: key => storage.delete(key),
      },
    });
    ({ default: http } = await import('../src/utils/http.js'));
    session = await import('../src/utils/session.js');
    originalAdapter = http.defaults.adapter;
  });

  after(() => {
    if (http) http.defaults.adapter = originalAdapter;
    session?.clearSession();
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });

  beforeEach(() => {
    requests = [];
    session.startSession({ user, access: 'old-access', refresh: 'old-refresh' });
    http.defaults.adapter = config => new Promise((resolve, reject) => {
      const response = (status, data) => ({ config, status, data, headers: {} });
      requests.push({
        config,
        authorization: config.headers.get('Authorization'),
        respond: data => resolve(response(200, data)),
        reject: (status, data = {}) => reject(Object.assign(new Error(`HTTP ${status}`), { config, response: response(status, data) })),
        timeout: () => reject(Object.assign(new Error('Mock timeout'), { code: 'ECONNABORTED', config })),
        networkError: () => reject(Object.assign(new Error('Mock network error'), { code: 'ERR_NETWORK', config })),
      });
    });
  });

  const refreshRequests = () => requests.filter(({ config }) => config.url === 'auth/refresh/');

  const manager = { id: 9, role: 'MANAGER', shop_id: 18 };
  const paginatedPath = 'admin/appointments-records/paginated/';
  const providerOptionsPath = 'admin/services/provider_options/';

  const appointmentPage = ({ page = 1, total_pages = 3, count = 41, results = [{ id: 70 }], page_size = 20 } = {}) => ({
    count, page, page_size, total_pages, next: null, previous: null, results,
  });

  const startAppointmentManagement = async (testContext, viewer = user, initialPendingCount = 0) => {
    const { createAppointmentManagement } = await import('../src/utils/appointmentManagement.js');
    session.startSession({ user: viewer, access: 'list-access', refresh: 'list-refresh' });
    const management = createAppointmentManagement(viewer, session.getSession().generation, initialPendingCount);
    testContext.after(management.start());
    return management;
  };

  const takeRequest = (url = paginatedPath) => {
    const request = requests.shift();
    assert.equal(request?.config.url, url);
    return request;
  };

  const replyTemplatesPath = 'admin/reply-templates/';
  const replyTemplatePath = replyTemplatesPath + APPOINTMENT_CONFIRMATION_KEY + '/';
  const defaultReplyTemplate = {
    template_key: APPOINTMENT_CONFIRMATION_KEY,
    label: '顧客確認回覆範本',
    content: '系統原文 {{customer_name}}',
    default_content: '系統原文 {{customer_name}}',
    is_customized: false,
    updated_at: null,
    max_length: 2000,
    variables: APPOINTMENT_REPLY_VARIABLES,
  };
  const updatedAt = '2030-02-15T13:30:00+08:00';
  const customReplyTemplate = (content) => ({
    ...defaultReplyTemplate, content, is_customized: true, updated_at: updatedAt,
  });
  const startTemplateSession = (viewer) => {
    session.startSession({ user: viewer, access: 'template-' + viewer.id, refresh: 'template-refresh' });
  };
  const replyList = (template, shopId = manager.shop_id) => ({ shop_id: shopId, templates: [template] });

  test('兩個範本讀取者共用同店 GET，店長寫入成功即更新快取並丟棄較舊讀取', async () => {
    const { replyTemplates } = await import('../src/utils/replyTemplates.js');
    startTemplateSession(manager);
    const { scopeKey } = replyTemplates.getSnapshot();

    const initial = replyTemplates.reload();
    assert.equal(replyTemplates.reload(), initial);
    const initialRequest = takeRequest(replyTemplatesPath);
    assert.equal(initialRequest.authorization, 'Bearer template-' + manager.id);
    assert.equal(initialRequest.config.params, undefined);
    assert.equal(replyTemplates.getSnapshot().isLoading, true);
    initialRequest.respond(replyList(defaultReplyTemplate));
    await initial;

    const staleLoad = replyTemplates.reload();
    const staleRequest = takeRequest(replyTemplatesPath);
    const saving = replyTemplates.save(scopeKey, APPOINTMENT_CONFIRMATION_KEY, '本店 {{customer_name}}');
    assert.equal(replyTemplates.getSnapshot().pendingKey, APPOINTMENT_CONFIRMATION_KEY);
    assert.equal(await replyTemplates.save(scopeKey, APPOINTMENT_CONFIRMATION_KEY, '重複寫入'), false);
    const put = takeRequest(replyTemplatePath);
    assert.equal(put.config.method, 'put');
    assert.deepEqual(JSON.parse(put.config.data), { content: '本店 {{customer_name}}' });
    assert.equal(requests.length, 0);
    put.respond({
      template_key: APPOINTMENT_CONFIRMATION_KEY, shop_id: manager.shop_id,
      content: '本店 {{customer_name}}', is_customized: true, updated_at: updatedAt,
    });
    assert.equal(await saving, true);
    assert.equal(staleRequest.config.signal.aborted, true);
    staleRequest.respond(replyList(defaultReplyTemplate));
    await staleLoad;
    let [template] = replyTemplates.getSnapshot().templates;
    assert.deepEqual(template, customReplyTemplate('本店 {{customer_name}}'));

    const staleResetLoad = replyTemplates.reload();
    const staleResetGet = takeRequest(replyTemplatesPath);
    const resetting = replyTemplates.reset(scopeKey, APPOINTMENT_CONFIRMATION_KEY);
    const reset = takeRequest(replyTemplatePath);
    assert.equal(reset.config.method, 'delete');
    assert.equal(reset.config.data, undefined);
    reset.respond('');
    assert.equal(await resetting, true);
    assert.equal(staleResetGet.config.signal.aborted, true);
    [template] = replyTemplates.getSnapshot().templates;
    assert.deepEqual(template, defaultReplyTemplate);
    assert.equal(replyTemplates.getSnapshot().isLoading, true);
    const refreshing = replyTemplates.reload();
    takeRequest(replyTemplatesPath).respond(replyList(defaultReplyTemplate));
    await refreshing;
    staleResetGet.respond(replyList(customReplyTemplate('較舊客製文案')));
    await staleResetLoad;
    assert.deepEqual(replyTemplates.getSnapshot().templates, [defaultReplyTemplate]);
  });

  test('範本快取在登出及換店時清除，舊店讀寫回應和舊頁面操作均失效', async () => {
    const { replyTemplates } = await import('../src/utils/replyTemplates.js');
    startTemplateSession(manager);
    const initial = replyTemplates.reload();
    takeRequest(replyTemplatesPath).respond(replyList(customReplyTemplate('舊店文案')));
    await initial;
    const { scopeKey } = replyTemplates.getSnapshot();
    const oldLoad = replyTemplates.reload();
    const oldGet = takeRequest(replyTemplatesPath);
    const oldSave = replyTemplates.save(scopeKey, APPOINTMENT_CONFIRMATION_KEY, '舊店儲存');
    const oldPut = takeRequest(replyTemplatePath);
    session.clearSession();
    assert.equal(replyTemplates.getSnapshot().scopeKey, null);
    assert.deepEqual(replyTemplates.getSnapshot().templates, []);
    assert.equal(oldGet.config.signal.aborted, true);

    const otherShop = { ...manager, shop_id: 99 };
    startTemplateSession(otherShop);
    const currentLoad = replyTemplates.reload();
    takeRequest(replyTemplatesPath).respond(replyList(customReplyTemplate('新店文案'), otherShop.shop_id));
    await currentLoad;
    oldGet.respond(replyList(customReplyTemplate('逾時舊店')));
    oldPut.respond({
      template_key: APPOINTMENT_CONFIRMATION_KEY, shop_id: manager.shop_id,
      content: '舊店儲存', is_customized: true, updated_at: updatedAt,
    });
    await oldLoad;
    assert.equal(await oldSave, false);
    assert.equal(await replyTemplates.reset(scopeKey, APPOINTMENT_CONFIRMATION_KEY), false);
    assert.deepEqual(replyTemplates.getSnapshot().templates, [customReplyTemplate('新店文案')]);
    assert.equal(requests.length, 0);

    startTemplateSession({ ...user, shop_id: otherShop.shop_id });
    assert.deepEqual(replyTemplates.getSnapshot().templates, []);
  });

  test('員工可載入店長文案，錯誤標示可供 Modal 降級、重試後恢復客製範本', async () => {
    const { replyTemplates } = await import('../src/utils/replyTemplates.js');
    startTemplateSession(user);
    const { scopeKey } = replyTemplates.getSnapshot();
    const initial = replyTemplates.reload();
    takeRequest(replyTemplatesPath).respond(replyList(customReplyTemplate('員工可複製')));
    await initial;
    assert.equal(await replyTemplates.save(scopeKey, APPOINTMENT_CONFIRMATION_KEY, '不允許'), false);
    assert.equal(await replyTemplates.reset(scopeKey, APPOINTMENT_CONFIRMATION_KEY), false);
    assert.equal(requests.length, 0);

    for (const respond of [
      request => request.timeout(),
      request => request.networkError(),
      request => request.reject(404),
      request => request.reject(500),
      request => request.respond(replyList(customReplyTemplate('跨店格式'), 99)),
      request => request.respond({ shop_id: user.shop_id, templates: [{ bad: 'shape' }] }),
      request => request.respond(replyList({ ...defaultReplyTemplate, variables: {} })),
    ]) {
      const reloading = replyTemplates.reload();
      respond(takeRequest(replyTemplatesPath));
      await reloading;
      assert.ok(replyTemplates.getSnapshot().error);
      assert.equal(replyTemplates.getSnapshot().isLoading, false);
      assert.deepEqual(replyTemplates.getSnapshot().templates, [customReplyTemplate('員工可複製')]);
    }
    const recovering = replyTemplates.reload();
    takeRequest(replyTemplatesPath).respond(replyList(customReplyTemplate('更新的店長文案')));
    await recovering;
    assert.equal(replyTemplates.getSnapshot().error, null);
    assert.deepEqual(replyTemplates.getSnapshot().templates, [customReplyTemplate('更新的店長文案')]);
  });

  test('待確認計數只送狀態與最小頁大小，並安全解析 count', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const { signal } = new AbortController();
    for (const viewer of [user, manager]) {
      session.startSession({ user: viewer, access: `count-${viewer.id}`, refresh: 'count-refresh' });
      for (const [count, expected] of [[3, 3], ['101', 101], [0, 0], [-1, 0], [2.5, 0], [true, 0], ['無效', 0], [undefined, 0]]) {
        const result = adminService.getPendingAppointmentCount({ signal });
        const request = takeRequest();
        assert.equal(request.authorization, `Bearer count-${viewer.id}`);
        assert.deepEqual(request.config.params, { status: 'PENDING', page_size: 1 });
        assert.equal(request.config.signal, signal);
        request.respond({ count });
        assert.equal(await result, expected);
      }
    }
  });

  test('切頁與預約寫入重新取得計數，較舊的回應和請求失敗保留最新數字', async (t) => {
    const { createPendingAppointmentCount } = await import('../src/hooks/usePendingAppointmentCount.js');
    const counter = createPendingAppointmentCount(session.getSession().generation);
    t.after(counter.start());
    assert.equal(counter.getSnapshot(), 0);
    takeRequest().respond({ count: 101 });
    await setImmediate();
    assert.equal(counter.getSnapshot(), 101);

    const switchingTab = counter.refresh();
    const oldRequest = takeRequest();
    const afterSaving = counter.refresh();
    const latestRequest = takeRequest();
    assert.equal(oldRequest.config.signal.aborted, true);
    latestRequest.respond({ count: 99 });
    await afterSaving;
    oldRequest.respond({ count: 101 });
    await switchingTab;
    assert.equal(counter.getSnapshot(), 99);

    const failingRefresh = counter.refresh();
    takeRequest().reject(500);
    await failingRefresh;
    assert.equal(counter.getSnapshot(), 99);

    const afterCheckout = counter.refresh();
    takeRequest().respond({ count: 0 });
    await afterCheckout;
    assert.equal(counter.getSnapshot(), 0);
    assert.equal(requests.length, 0);
  });

  test('待確認計數在切帳號和登出時立即歸零，取消並丟棄舊工作階段回應', async (t) => {
    const { createPendingAppointmentCount } = await import('../src/hooks/usePendingAppointmentCount.js');
    const counter = createPendingAppointmentCount(session.getSession().generation);
    t.after(counter.start());
    takeRequest().respond({ count: 7 });
    await setImmediate();
    const previousRefresh = counter.refresh();
    const oldRequest = takeRequest();
    assert.equal(counter.getSnapshot(), 7);

    session.startSession({ user: manager, access: 'manager-access', refresh: 'manager-refresh' });
    assert.equal(counter.getSnapshot(), 0);
    assert.equal(oldRequest.config.signal.aborted, true);
    await counter.refresh();
    assert.equal(requests.length, 0);

    const managerCounter = createPendingAppointmentCount(session.getSession().generation);
    t.after(managerCounter.start());
    assert.equal(managerCounter.getSnapshot(), 0);
    const managerRequest = takeRequest();
    assert.equal(managerRequest.authorization, 'Bearer manager-access');
    managerRequest.respond({ count: 4 });
    await setImmediate();
    oldRequest.respond({ count: 200 });
    await previousRefresh;
    assert.equal(counter.getSnapshot(), 0);
    assert.equal(managerCounter.getSnapshot(), 4);

    const managerRefresh = managerCounter.refresh();
    const beforeLogout = takeRequest();
    session.clearSession();
    assert.equal(managerCounter.getSnapshot(), 0);
    assert.equal(beforeLogout.config.signal.aborted, true);
    beforeLogout.respond({ count: 4 });
    await managerRefresh;
    assert.equal(managerCounter.getSnapshot(), 0);
  });

  test('進入預約列表時以待確認計數決定初始狀態，仍可清除預設篩選', async (t) => {
    for (const [pendingCount, status] of [[0, ''], [3, 'PENDING']]) {
      const management = await startAppointmentManagement(t, user, pendingCount);
      assert.equal(management.getSnapshot().filters.status, status);
      const request = takeRequest();
      assert.deepEqual(request.config.params, { page: 1, page_size: 20, ...(status && { status }) });
      request.respond(appointmentPage());
      await setImmediate();
      const cleared = management.clearFilters();
      const allStatuses = takeRequest();
      assert.deepEqual(allStatuses.config.params, { page: 1, page_size: 20 });
      allStatuses.respond(appointmentPage());
      await cleared;
      assert.equal(management.getSnapshot().filters.status, '');
    }
  });

  test('分頁服務傳遞條件、頁碼、頁大小與 signal，並回傳完整分頁資料', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const controller = new AbortController();
    const params = {
      provider_id: 41,
      status: 'CANCELLED',
      start_date: '2026-12-01',
      end_date: '2026-12-12',
      page: 2,
      page_size: 30,
    };
    const pending = adminService.getPaginatedAppointmentsWithRecords(params, controller.signal);
    const request = takeRequest();
    assert.equal(request.config.method, 'get');
    assert.equal(request.authorization, 'Bearer old-access');
    assert.equal(request.config.signal, controller.signal);
    assert.deepEqual(request.config.params, params);
    const response = {
      ...appointmentPage(params),
      next: 'https://example.com/api/admin/appointments-records/paginated/?page=3',
      previous: 'https://example.com/api/admin/appointments-records/paginated/',
    };
    request.respond(response);
    assert.deepEqual(await pending, response);

    const defaults = adminService.getPaginatedAppointmentsWithRecords({
      provider_id: 'all', status: '', start_date: '', end_date: null,
    });
    const emptyFilterRequest = takeRequest();
    assert.deepEqual(emptyFilterRequest.config.params, { page: 1, page_size: 20 });
    emptyFilterRequest.respond(appointmentPage());
    await defaults;

    const unexpected = adminService.getPaginatedAppointmentsWithRecords();
    takeRequest().respond([]);
    await assert.rejects(unexpected, /分頁資料格式錯誤/);
  });

  test('美甲師隱藏人員選單、略過人員選項請求且列表省略 provider_id', async (t) => {
    const management = await startAppointmentManagement(t);
    assert.equal(management.getSnapshot().canManageShop, false);
    const initial = takeRequest();
    assert.equal(requests.length, 0);
    assert.deepEqual(initial.config.params, { page: 1, page_size: 20 });
    initial.respond(appointmentPage());
    await setImmediate();

    const pending = management.setFilter('providerId', '99');
    const request = takeRequest();
    assert.deepEqual(request.config.params, { page: 1, page_size: 20 });
    assert.equal(requests.length, 0);
    request.respond(appointmentPage());
    await pending;

    const editor = await readFile(new URL('../src/components/AppointmentWithRecordEditor.jsx', import.meta.url), 'utf8');
    assert.match(editor, /\{canManageShop && \([\s\S]*?<select[\s\S]*?>\s*<option value="">全部人員<\/option>/);
  });

  test('切換或清除篩選將條件與第 1 頁一起更新', async (t) => {
    const management = await startAppointmentManagement(t);
    takeRequest().respond(appointmentPage());
    await setImmediate();
    const secondPage = management.goToPage(2);
    takeRequest().respond(appointmentPage({ page: 2 }));
    await secondPage;

    const changes = [];
    const unsubscribe = management.subscribe(() => {
      const { filters, page } = management.getSnapshot();
      changes.push({ filters, page });
    });
    t.after(unsubscribe);
    const filter = management.setFilter('status', 'CONFIRMED');
    assert.equal(changes[0].page, 1);
    assert.equal(changes[0].filters.status, 'CONFIRMED');
    const filtered = takeRequest();
    assert.deepEqual(filtered.config.params, { page: 1, page_size: 20, status: 'CONFIRMED' });
    filtered.respond(appointmentPage());
    await filter;

    const thirdPage = management.goToPage(3);
    takeRequest().respond(appointmentPage({ page: 3 }));
    await thirdPage;
    changes.length = 0;
    const cleared = management.clearFilters();
    assert.deepEqual(changes[0], {
      page: 1, filters: { providerId: '', status: '', startDate: '', endDate: '' },
    });
    const request = takeRequest();
    assert.deepEqual(request.config.params, { page: 1, page_size: 20 });
    request.respond(appointmentPage());
    await cleared;
  });

  test('反轉日期中止舊請求並暫停查詢，修正後使用單邊或雙邊日期', async (t) => {
    const management = await startAppointmentManagement(t);
    takeRequest().respond(appointmentPage());
    await setImmediate();
    const starting = management.setFilter('startDate', '2026-12-12');
    const old = takeRequest();
    assert.deepEqual(old.config.params, { page: 1, page_size: 20, start_date: '2026-12-12' });

    await management.setFilter('endDate', '2026-12-11');
    assert.equal(old.config.signal.aborted, true);
    assert.equal(requests.length, 0);
    assert.equal(management.getSnapshot().loading, false);
    assert.equal(management.getSnapshot().dateError, '結束日期不可早於開始日期。');
    old.respond(appointmentPage());
    await starting;
    assert.equal(management.getSnapshot().dateError, '結束日期不可早於開始日期。');

    const fixed = management.setFilter('endDate', '2026-12-12');
    const days = takeRequest();
    assert.deepEqual(days.config.params, {
      page: 1, page_size: 20, start_date: '2026-12-12', end_date: '2026-12-12',
    });
    days.respond(appointmentPage());
    await fixed;
    const endOnly = management.setFilter('startDate', '');
    const ending = takeRequest();
    assert.deepEqual(ending.config.params, { page: 1, page_size: 20, end_date: '2026-12-12' });
    ending.respond(appointmentPage());
    await endOnly;
    assert.equal(management.getSnapshot().dateError, null);
  });

  test('編輯及結帳使用當下條件與原頁刷新，越界時直接退到最後有效頁', async (t) => {
    const management = await startAppointmentManagement(t, manager, 3);
    takeRequest().respond(appointmentPage());
    const providers = takeRequest(providerOptionsPath);
    assert.equal(providers.authorization, 'Bearer list-access');
    providers.respond([{ id: 41, name: '小安' }]);
    await setImmediate();
    assert.equal(management.getSnapshot().canManageShop, true);
    assert.deepEqual(management.getSnapshot().providers, [{ id: 41, name: '小安' }]);

    for (const [field, value] of Object.entries({
      providerId: '41', status: 'CONFIRMED', startDate: '2026-12-01', endDate: '2026-12-12',
    })) {
      const filter = management.setFilter(field, value);
      takeRequest().respond(appointmentPage());
      await filter;
    }
    const moved = management.goToPage(3);
    const thirdPage = takeRequest();
    const expected = {
      provider_id: '41', status: 'CONFIRMED', start_date: '2026-12-01', end_date: '2026-12-12',
      page: 3, page_size: 20,
    };
    assert.deepEqual(thirdPage.config.params, expected);
    thirdPage.respond(appointmentPage({ page: 3 }));
    await moved;

    const afterSave = management.refreshData();
    const updated = takeRequest();
    assert.deepEqual(updated.config.params, expected);
    updated.respond(appointmentPage({ page: 3, results: [{ id: 70, final_price: 1200 }] }));
    await afterSave;
    assert.equal(management.getSnapshot().page, 3);
    assert.equal(management.getSnapshot().appointments[0].final_price, 1200);

    const afterEdit = management.refreshData();
    const outOfRange = takeRequest();
    assert.deepEqual(outOfRange.config.params, expected);
    outOfRange.reject(404, { code: 'page_out_of_range', count: 20, total_pages: 1 });
    await setImmediate();
    const lastValid = takeRequest();
    assert.deepEqual(lastValid.config.params, { ...expected, page: 1 });
    lastValid.respond(appointmentPage({ count: 20, total_pages: 1 }));
    await afterEdit;
    assert.equal(management.getSnapshot().count, 20);
    assert.equal(management.getSnapshot().page, 1);
    assert.equal(requests.length, 0);
  });

  test('遇到空末頁會逐頁往前，全部清空就回第 1 頁', async (t) => {
    const management = await startAppointmentManagement(t);
    takeRequest().respond(appointmentPage());
    await setImmediate();
    const moved = management.goToPage(3);
    takeRequest().respond(appointmentPage({ page: 3 }));
    await moved;

    const refreshed = management.refreshData();
    takeRequest().respond(appointmentPage({ page: 3, results: [] }));
    await setImmediate();
    const previous = takeRequest();
    assert.equal(previous.config.params.page, 2);
    previous.respond(appointmentPage({ page: 2, total_pages: 2, count: 21 }));
    await refreshed;
    assert.equal(management.getSnapshot().page, 2);

    const cleared = management.refreshData();
    takeRequest().respond(appointmentPage({ page: 2, count: 0, total_pages: 1, results: [] }));
    await setImmediate();
    const first = takeRequest();
    assert.equal(first.config.params.page, 1);
    first.respond(appointmentPage({ count: 0, total_pages: 1, results: [] }));
    await cleared;
    const { page, count, totalPages, appointments } = management.getSnapshot();
    assert.deepEqual({ page, count, totalPages, appointments }, { page: 1, count: 0, totalPages: 1, appointments: [] });
    assert.equal(requests.length, 0);
  });

  test('列表查詢失敗可用當前條件重試，人員選單獨立取消及重試', async (t) => {
    const management = await startAppointmentManagement(t, manager);
    takeRequest().respond(appointmentPage());
    const firstProviders = takeRequest(providerOptionsPath);
    firstProviders.reject(500, { detail: '人員查詢失敗' });
    await setImmediate();
    assert.equal(management.getSnapshot().providersError, '人員查詢失敗');
    assert.equal(management.getSnapshot().error, null);

    const filter = management.setFilter('status', 'CANCELLED');
    const failed = takeRequest();
    failed.reject(503, { detail: '列表查詢失敗' });
    await filter;
    assert.equal(management.getSnapshot().error, '列表查詢失敗');
    assert.equal(management.getSnapshot().filters.status, 'CANCELLED');

    const retried = management.refreshData();
    const listing = takeRequest();
    assert.deepEqual(listing.config.params, failed.config.params);
    const firstRetry = management.retryProviders();
    const slowProviders = takeRequest(providerOptionsPath);
    const secondRetry = management.retryProviders();
    const currentProviders = takeRequest(providerOptionsPath);
    assert.equal(slowProviders.config.signal.aborted, true);
    assert.equal(listing.config.signal.aborted, false);
    currentProviders.respond([{ id: 41, name: '小安' }]);
    await secondRetry;
    slowProviders.respond([{ id: 99, name: '舊人員' }]);
    await firstRetry;
    assert.deepEqual(management.getSnapshot().providers, [{ id: 41, name: '小安' }]);
    assert.equal(management.getSnapshot().providersError, null);
    listing.respond(appointmentPage());
    await retried;
    assert.equal(management.getSnapshot().error, null);
    assert.equal(management.getSnapshot().loading, false);
  });

  test('舊列表回應與錯誤不覆蓋最新結果，切換工作階段後忽略舊回應', async (t) => {
    const management = await startAppointmentManagement(t, manager);
    const oldPage = takeRequest();
    const oldProviders = takeRequest(providerOptionsPath);
    const oldFilter = management.setFilter('status', 'PENDING');
    const oldFiltered = takeRequest();
    const current = management.setFilter('status', 'CONFIRMED');
    const active = takeRequest();
    assert.equal(oldPage.config.signal.aborted, true);
    assert.equal(oldFiltered.config.signal.aborted, true);
    assert.equal(oldProviders.config.signal.aborted, false);
    active.respond(appointmentPage({ results: [{ id: 71 }] }));
    await current;
    oldPage.respond(appointmentPage({ results: [{ id: 12 }] }));
    oldFiltered.reject(500, { detail: '上一個篩選的錯誤' });
    await oldFilter;
    assert.deepEqual(management.getSnapshot().appointments, [{ id: 71 }]);
    assert.equal(management.getSnapshot().error, null);

    const reloading = management.refreshData();
    const oldSessionPage = takeRequest();
    const oldState = management.getSnapshot();
    const nextManagement = await startAppointmentManagement(t);
    const newSessionPage = takeRequest();
    newSessionPage.respond(appointmentPage({ results: [{ id: 89 }] }));
    oldSessionPage.respond(appointmentPage({ results: [{ id: 31 }] }));
    oldProviders.respond([{ id: 41, name: '上一個帳號的人員' }]);
    await reloading;
    await setImmediate();
    assert.equal(management.getSnapshot(), oldState);
    assert.deepEqual(nextManagement.getSnapshot().appointments, [{ id: 89 }]);
  });

  test('卸載時中止列表及人員請求，越界回應也不會無限重查', async (t) => {
    const { createAppointmentManagement } = await import('../src/utils/appointmentManagement.js');
    const unmounted = createAppointmentManagement(manager, session.getSession().generation);
    const stop = unmounted.start();
    const initial = takeRequest();
    const providers = takeRequest(providerOptionsPath);
    stop();
    assert.equal(initial.config.signal.aborted, true);
    assert.equal(providers.config.signal.aborted, true);
    initial.respond(appointmentPage());
    providers.respond([]);

    const management = await startAppointmentManagement(t);
    takeRequest().respond(appointmentPage());
    await setImmediate();
    const moved = management.goToPage(2);
    takeRequest().respond(appointmentPage({ page: 2 }));
    await moved;
    const reload = management.refreshData();
    takeRequest().reject(404, { code: 'page_out_of_range', total_pages: 2, detail: '頁碼超出範圍。' });
    await reload;
    assert.equal(requests.length, 0);
    assert.equal(management.getSnapshot().error, '頁碼超出範圍。');
  });

  test('批次排序防連點，寫入失敗保留原列表，成功才重新查詢', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const original = [{ ...handService, sort_order: 0 }, { ...anotherHandService, sort_order: 0 }];
    const items = buildServiceReorderItems(original, anotherHandService.id, -1);
    const lock = { current: false };
    const start = () => startServiceReorder(items, lock, adminService.reorderServices, adminService.getServices);
    let displayed = original;
    const showServices = (services) => { displayed = services; };

    const failed = start().then(showServices);
    assert.equal(start(), null);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].config.method, 'post');
    assert.equal(requests[0].config.url, 'admin/services/reorder/');
    assert.equal(requests[0].authorization, 'Bearer old-access');
    assert.deepEqual(JSON.parse(requests[0].config.data), { items: [
      { id: anotherHandService.id, sort_order: 1 }, { id: handService.id, sort_order: 2 },
    ] });
    const message = '無法更新排序';
    requests[0].reject(400, { error: message });
    await assert.rejects(failed, error => getApiErrorMessage(error, '排序失敗') === message);
    assert.equal(displayed, original);
    assert.equal(requests.length, 1);
    assert.equal(lock.current, false);

    const saved = start().then(showServices);
    requests[1].respond({ items });
    await setImmediate();
    assert.equal(requests[2].config.method, 'get');
    assert.equal(requests[2].config.url, 'admin/services/');
    assert.equal(start(), null);
    assert.equal(displayed, original);
    const fresh = [{ ...anotherHandService, sort_order: 1 }, { ...handService, sort_order: 2 }];
    requests[2].respond(fresh);
    await saved;
    assert.deepEqual(displayed, fresh);
    assert.equal(lock.current, false);
  });

  const mockDownload = (t) => {
    const calls = [];
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: tag => {
          assert.equal(tag, 'a');
          return {
            click() { calls.push(['click', this.download, this.href]); },
            remove() { calls.push(['remove', this.href]); },
          };
        },
        body: { append: link => calls.push(['append', link.href]) },
      },
    });
    t.mock.method(URL, 'createObjectURL', blob => {
      calls.push(['create', blob]);
      return 'blob:appointment-export';
    });
    t.mock.method(URL, 'revokeObjectURL', url => calls.push(['revoke', url]));
    t.after(() => {
      if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
      else delete globalThis.document;
    });
    return calls;
  };

  test('匯出沿用週月篩選與 JWT，使用區間檔名並立即釋放 Object URL', async (t) => {
    const { adminService } = await import('../src/services/admin.js');
    const calls = mockDownload(t);
    const day = getTaipeiDate(new Date('2026-11-29T16:00:00Z'));
    for (const [mode, options, expected] of [
      ['month', { provider_id: 'all' }, { start_date: '2026-11-01', end_date: '2026-11-30', file_format: 'xlsx' }],
      ['week', { provider_id: '41', file_format: 'csv' }, {
        start_date: '2026-11-30', end_date: '2026-12-06', provider_id: '41', file_format: 'csv',
      }],
    ]) {
      const { startDate, endDate } = getDashboardDateRange(mode, day, getCalendarWeek(day));
      const params = { start_date: startDate, end_date: endDate, ...options };
      const pending = adminService.exportAppointments(params);
      params.end_date = '2027-01-01';
      assert.equal(requests.length, 1);
      const request = requests.shift();
      assert.equal(request.config.method, 'get');
      assert.equal(request.config.url, 'admin/appointments/export/');
      assert.equal(request.config.responseType, 'blob');
      assert.deepEqual(request.config.params, expected);
      assert.equal(request.authorization, 'Bearer old-access');

      const blob = new Blob(['檔案']);
      request.respond(blob);
      await pending;
      const url = 'blob:appointment-export';
      assert.deepEqual(calls.splice(0), [
        ['create', blob], ['append', url],
        ['click', `預約總表_${startDate}_${endDate}.${expected.file_format}`, url],
        ['remove', url], ['revoke', url],
      ]);
    }
  });

  test('重複點擊匯出共用同一下載，刷新 JWT 後仍以 Blob 重試', async (t) => {
    const { adminService } = await import('../src/services/admin.js');
    const calls = mockDownload(t);
    const params = { start_date: '2026-12-01', end_date: '2026-12-31', provider_id: '41' };
    const pending = adminService.exportAppointments(params);
    assert.equal(adminService.exportAppointments({ ...params, file_format: 'csv' }), pending);
    assert.equal(requests.length, 1);

    requests[0].reject(401, new Blob(['{"detail":"token expired"}'], { type: 'application/json' }));
    await setImmediate();
    assert.equal(refreshRequests().length, 1);
    refreshRequests()[0].respond({ access: 'new-access' });
    await setImmediate();
    assert.equal(requests.length, 3);
    assert.equal(requests[2].authorization, 'Bearer new-access');
    assert.equal(requests[2].config.responseType, 'blob');
    assert.deepEqual(requests[2].config.params, requests[0].config.params);
    requests[2].respond(new Blob(['Excel']));
    await pending;
    assert.deepEqual(calls.filter(([action]) => action === 'click').map(([, filename]) => filename), [
      '預約總表_2026-12-01_2026-12-31.xlsx',
    ]);
  });

  test('匯出解析 JSON 錯誤 Blob，失敗後可改用 CSV 重試', async (t) => {
    const { adminService } = await import('../src/services/admin.js');
    const calls = mockDownload(t);
    const params = { start_date: '2026-12-01', end_date: '2026-12-31' };
    const pending = adminService.exportAppointments(params);
    const message = '預約 #42 的「顧客備註」超過 Excel 單格字數上限，請改用 CSV 匯出。';
    requests[0].reject(400, new Blob([JSON.stringify({ error: message })], { type: 'application/json; charset=utf-8' }));
    await assert.rejects(pending, error => getApiErrorMessage(error, '匯出失敗') === message);
    assert.deepEqual(calls, []);

    const retry = adminService.exportAppointments({ ...params, file_format: 'csv' });
    assert.equal(requests.length, 2);
    requests[1].respond(new Blob(['CSV'], { type: 'text/csv' }));
    await retry;
    assert.equal(calls.at(-1)[0], 'revoke');
  });

  test('切換帳號後捨棄先前的下載，且舊回應不解除新帳號的匯出鎖', async (t) => {
    const { adminService } = await import('../src/services/admin.js');
    const calls = mockDownload(t);
    const params = { start_date: '2026-12-01', end_date: '2026-12-31', provider_id: '41' };
    const previous = adminService.exportAppointments(params);
    session.startSession({ user: { ...user, id: 6, provider_id: 42 }, access: 'other-access', refresh: 'other-refresh' });
    const nextParams = { ...params, provider_id: '42', file_format: 'csv' };
    const current = adminService.exportAppointments(nextParams);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].authorization, 'Bearer other-access');

    requests[0].respond(new Blob(['前一個帳號的檔案']));
    await previous;
    assert.deepEqual(calls, []);
    assert.equal(adminService.exportAppointments(nextParams), current);
    const blob = new Blob(['目前帳號的檔案']);
    requests[1].respond(blob);
    await current;
    assert.deepEqual(calls[0], ['create', blob]);
    assert.equal(calls.filter(([action]) => action === 'click').length, 1);
  });

  test('查詢、批次寫入與刪除班表使用本人範圍和既有 API 契約', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const { providerId } = getShiftPermissions(user, 'all');
    const params = { provider_id: providerId, start_date: '2026-12-14', end_date: '2026-12-20' };
    const shifts = [
      { date: '2026-12-15', start_time: '11:00', end_time: '19:00', is_off: false, break_times: [] },
      { date: '2026-12-16', start_time: null, end_time: null, is_off: true, break_times: [] },
    ];
    const row = { id: 12, provider: providerId, ...shifts[0] };

    const read = adminService.getShifts(params);
    const save = adminService.batchSaveShifts({ provider_id: providerId, shifts });
    const remove = adminService.deleteShift(row.id);
    assert.equal(requests.length, 3);
    const [listRequest, batchRequest, deleteRequest] = requests;
    assert.equal(listRequest.config.method, 'get');
    assert.equal(listRequest.config.url, 'admin/shifts/');
    assert.deepEqual(listRequest.config.params, params);
    assert.equal(batchRequest.config.method, 'post');
    assert.equal(batchRequest.config.url, 'admin/shifts/batch/');
    assert.deepEqual(JSON.parse(batchRequest.config.data), { provider_id: 41, shifts });
    assert.equal(deleteRequest.config.method, 'delete');
    assert.equal(deleteRequest.config.url, 'admin/shifts/12/');
    assert.equal(deleteRequest.config.data, undefined);
    for (const request of requests) assert.equal(request.authorization, 'Bearer old-access');

    const conflict = '排班異動與既有預約衝突：2026-12-15。請先調整預約。';
    batchRequest.reject(400, { error: conflict });
    deleteRequest.reject(400, { error: conflict });
    for (const written of [save, remove]) {
      await assert.rejects(written, (error) => getApiErrorMessage(error, '儲存失敗') === conflict);
    }
    listRequest.respond([row]);
    assert.deepEqual(await read, [row]);
  });

  test('週月切換、翻頁與設計師篩選使行事曆及統計送出相同的查詢參數', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const november = getTaipeiDate(new Date('2026-11-29T16:00:00Z'));
    const december = addCalendarMonths(november, 1);
    for (const [mode, day, provider, expected] of [
      ['month', november, 'all', { start_date: '2026-11-01', end_date: '2026-11-30' }],
      ['week', november, 'all', { start_date: '2026-11-30', end_date: '2026-12-06' }],
      ['week', november, '41', { start_date: '2026-11-30', end_date: '2026-12-06', provider_id: '41' }],
      ['month', december, '41', { start_date: '2026-12-01', end_date: '2026-12-31', provider_id: '41' }],
    ]) {
      const { startDate, endDate } = getDashboardDateRange(mode, day, getCalendarWeek(day));
      const pending = Promise.all([
        adminService.getCalendarAppointments(startDate, endDate, provider),
        adminService.getDashboardStats(startDate, endDate, provider),
      ]);
      assert.equal(requests.length, 2);
      const [calendar, stats] = requests.splice(0);
      assert.equal(calendar.config.url, 'admin/calendar/');
      assert.equal(stats.config.url, 'admin/stats/');
      assert.deepEqual(calendar.config.params, { ...expected, include_blocks: '1' });
      assert.deepEqual(stats.config.params, expected);
      assert.equal(calendar.authorization, 'Bearer old-access');
      assert.equal(stats.authorization, 'Bearer old-access');
      const statsData = { period: { start_date: startDate, end_date: endDate } };
      stats.respond(statsData);
      calendar.respond([]);
      assert.deepEqual(await pending, [[], statsData]);
    }
  });

  const calendarPath = 'admin/calendar/';
  const statsPath = 'admin/stats/';
  const range = ['2026-12-01', '2026-12-31'];
  const dateParams = { start_date: range[0], end_date: range[1] };
  const busy = {
    kind: 'busy', event_key: 'busy:99:2026-12-08T23:30:00+08:00', provider_id: 99, provider_name: '小林',
    start_time: '2026-12-08T23:30:00+08:00', end_time: '2026-12-09T00:00:00+08:00', can_edit: false,
    final_price: null, payment_method: null, memo: null, customer: null, services: [], addons: [],
  };
  const own = { ...appointment, kind: 'appointment', provider_id: user.provider_id, can_edit: true };
  const blockPath = 'admin/schedule-blocks/';
  const block = {
    id: own.id, kind: 'block', event_key: `block:${own.id}`,
    provider_id: 41, provider_name: '小美', can_edit: true,
    start_time: '2026-12-08T13:10:00+08:00', end_time: '2026-12-08T13:40:00+08:00',
    title: '去銀行辦事', memo: '帶印章',
  };
  const blockDetailPath = `${blockPath}${block.id}/`;
  const options = [
    { id: user.provider_id, name: '小美', is_manager: false },
    { id: 99, name: '小林', is_manager: true },
  ];

  const startDashboard = async (t, viewer = user) => {
    const { createAdminDashboardRequests } = await import('../src/utils/adminDashboardRequests.js');
    session.startSession({ user: viewer, access: 'dashboard-access', refresh: 'dashboard-refresh' });
    const dashboard = createAdminDashboardRequests(viewer, session.getSession().generation);
    const stop = dashboard.start();
    t.after(stop);
    return { dashboard, stop };
  };

  test('員工預設查本人，切人只更新日曆且個人營收和 CSV／Excel 匯出維持本人', async t => {
    const { dashboard } = await startDashboard(t);
    const download = mockDownload(t);
    assert.equal(dashboard.getSnapshot().selectedProviderId, '41');
    const providers = takeRequest(providerOptionsPath);
    assert.deepEqual(providers.config.params, { view: 'availability' });
    assert.equal(providers.authorization, 'Bearer dashboard-access');
    providers.respond(options);

    const initial = dashboard.setDateRange(...range);
    const calendar = takeRequest(calendarPath);
    const stats = takeRequest(statsPath);
    assert.deepEqual(calendar.config.params, { ...dateParams, include_blocks: '1', provider_id: '41', view: 'availability' });
    assert.deepEqual(stats.config.params, { ...dateParams, provider_id: '41' });
    const personalStats = { period: { revenue: { total: 1680 }, counts: { confirmed: 1, total: 2, pending: 1 } } };
    calendar.respond([own]);
    stats.respond(personalStats);
    await initial;
    const savedStats = dashboard.getSnapshot().stats;
    assert.deepEqual(savedStats.data, personalStats);
    assert.deepEqual(dashboard.getSnapshot().providers.data.map(getCalendarProviderLabel), ['小美', '小林（店長）']);

    for (const [provider, events] of [['all', [own, busy]], ['99', [busy]]]) {
      const changed = dashboard.setSelectedProviderId(provider);
      const onlyCalendar = takeRequest(calendarPath);
      assert.deepEqual(onlyCalendar.config.params, { ...dateParams, include_blocks: '1', provider_id: provider, view: 'availability' });
      assert.equal(requests.length, 0);
      assert.equal(dashboard.getSnapshot().stats, savedStats);
      assert.equal(dashboard.getSnapshot().calendar.data, undefined);
      onlyCalendar.respond(events);
      await changed;
      assert.equal(dashboard.getSnapshot().stats, savedStats);
      assert.deepEqual(dashboard.getSnapshot().calendar.data, events);
    }

    for (const fileFormat of ['csv', 'xlsx']) {
      const exported = dashboard.exportAppointments(fileFormat);
      const request = takeRequest('admin/appointments/export/');
      assert.deepEqual(request.config.params, { ...dateParams, provider_id: '41', file_format: fileFormat });
      request.respond(new Blob(['個人預約']));
      await exported;
    }
    assert.equal(download.filter(([action]) => action === 'click').length, 2);
  });

  test('店長看板預設全店並沿用人員篩選與完整預約編輯', async t => {
    const { dashboard } = await startDashboard(t, manager);
    mockDownload(t);
    const providers = takeRequest(providerOptionsPath);
    assert.deepEqual(providers.config.params, { view: 'availability' });
    assert.equal(providers.authorization, 'Bearer dashboard-access');
    providers.respond(options);
    assert.equal(dashboard.getSnapshot().selectedProviderId, 'all');
    const full = { ...appointment };
    const first = dashboard.setDateRange(...range);
    const calendar = takeRequest(calendarPath);
    const stats = takeRequest(statsPath);
    assert.deepEqual(calendar.config.params, { ...dateParams, include_blocks: '1' });
    assert.deepEqual(stats.config.params, dateParams);
    calendar.respond([full]);
    stats.respond({ period: { revenue: { total: 5400 } } });
    await first;
    dashboard.openEditModal(full);
    assert.equal(dashboard.getSnapshot().editing.appointment.id, full.id);

    const filtered = dashboard.setSelectedProviderId('99');
    const filteredCalendar = takeRequest(calendarPath);
    const filteredStats = takeRequest(statsPath);
    assert.deepEqual(filteredCalendar.config.params, { ...dateParams, include_blocks: '1', provider_id: '99' });
    assert.deepEqual(filteredStats.config.params, { ...dateParams, provider_id: '99' });
    filteredCalendar.respond([]);
    filteredStats.respond({});
    await filtered;
    assert.equal(dashboard.getSnapshot().editing.appointment.id, full.id);
    const exported = dashboard.exportAppointments();
    const request = takeRequest('admin/appointments/export/');
    assert.deepEqual(request.config.params, { ...dateParams, provider_id: '99', file_format: 'xlsx' });
    request.respond(new Blob(['指定人員預約']));
    await exported;
  });

  test('快速切換人員、週月區間與帳號時捨棄舊回應，編輯維持原單號', async t => {
    const { dashboard, stop } = await startDashboard(t);
    const oldProviders = takeRequest(providerOptionsPath);
    const initial = dashboard.setDateRange(...range);
    takeRequest(calendarPath).respond([own]);
    takeRequest(statsPath).respond({ period: { revenue: { total: 1680 } } });
    await initial;
    for (const denied of [busy, { ...own, provider_id: 99 }, { ...own, can_edit: false }, { ...own, kind: undefined }]) {
      dashboard.openEditModal(denied);
      assert.equal(dashboard.getSnapshot().editing, null);
    }
    dashboard.openEditModal(own);
    const originalEdit = dashboard.getSnapshot().editing;
    assert.equal(originalEdit.appointment.id, own.id);

    const switched = dashboard.setSelectedProviderId('99');
    const oldCalendar = takeRequest(calendarPath);
    const week = dashboard.setDateRange('2026-12-07', '2026-12-13');
    const weekCalendar = takeRequest(calendarPath);
    const weekStats = takeRequest(statsPath);
    const nextWeek = dashboard.setDateRange('2026-12-14', '2026-12-20');
    const nextCalendar = takeRequest(calendarPath);
    const nextStats = takeRequest(statsPath);
    assert.equal(oldCalendar.config.signal.aborted, true);
    assert.equal(weekCalendar.config.signal.aborted, true);
    assert.equal(weekStats.config.signal.aborted, true);
    const differentAppointment = { ...own, id: own.id + 1 };
    nextCalendar.respond([differentAppointment, busy]);
    nextStats.respond({ period: { revenue: { total: 2020 } } });
    await nextWeek;
    oldCalendar.respond([busy]);
    weekCalendar.respond([own]);
    weekStats.respond({ period: { revenue: { total: 111 } } });
    await Promise.all([switched, week]);
    assert.equal(dashboard.getSnapshot().calendar.data[0].id, differentAppointment.id);
    assert.equal(dashboard.getSnapshot().stats.data.period.revenue.total, 2020);
    assert.equal(dashboard.getSnapshot().editing.appointment.id, own.id);

    dashboard.closeEditModal(originalEdit);
    dashboard.openEditModal(own);
    dashboard.closeEditModal(originalEdit);
    assert.equal(dashboard.getSnapshot().editing.appointment.id, own.id);
    const pendingOldSession = dashboard.refreshData();
    const oldSessionCalendar = takeRequest(calendarPath);
    const oldSessionStats = takeRequest(statsPath);
    const { dashboard: next } = await startDashboard(t, { ...user, id: 6, provider_id: 52 });
    const newProviders = takeRequest(providerOptionsPath);
    newProviders.respond([{ id: 52, name: '新帳號', is_manager: false }]);
    assert.equal(next.getSnapshot().editing, null);
    assert.equal(next.getSnapshot().selectedProviderId, '52');
    const nextSession = next.setDateRange(...range);
    const newCalendar = takeRequest(calendarPath);
    const newStats = takeRequest(statsPath);
    assert.deepEqual(newCalendar.config.params, { ...dateParams, include_blocks: '1', provider_id: '52', view: 'availability' });
    assert.deepEqual(newStats.config.params, { ...dateParams, provider_id: '52' });
    newCalendar.respond([]);
    newStats.respond({ period: { revenue: { total: 52 } } });
    await nextSession;
    oldSessionCalendar.respond([own, busy]);
    oldSessionStats.respond({ period: { revenue: { total: 100000 } } });
    oldProviders.respond(options);
    await pendingOldSession;
    await setImmediate();
    assert.deepEqual(next.getSnapshot().calendar.data, []);
    assert.equal(next.getSnapshot().stats.data.period.revenue.total, 52);
    assert.deepEqual(next.getSnapshot().providers.data, [{ id: 52, name: '新帳號', is_manager: false }]);
    assert.equal(dashboard.getSnapshot().calendar.data, undefined);
    assert.equal(dashboard.getSnapshot().providers.data, undefined);
    stop();
    assert.equal(oldProviders.config.signal.aborted, true);
    assert.equal(oldSessionCalendar.config.signal.aborted, true);
    assert.equal(oldSessionStats.config.signal.aborted, true);
  });

  const loadBoard = async (t, viewer = user, events = [own, block]) => {
    const board = await startDashboard(t, viewer);
    takeRequest(providerOptionsPath).respond(options);
    const initial = board.dashboard.setDateRange(...range);
    takeRequest(calendarPath).respond(events);
    takeRequest(statsPath).respond({ period: { revenue: { total: 1680 } } });
    await initial;
    return board;
  };

  test('新增行程驗證欄位、保留 400／409 的輸入，刷新失敗只重試日曆', async t => {
    const { dashboard } = await loadBoard(t, manager);
    assert.equal(dashboard.getSnapshot().selectedProviderId, 'all');
    dashboard.openScheduleBlockCreate('2026-12-08');
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.form.provider_id, '');
    dashboard.closeScheduleBlockDialog();

    const filter = dashboard.setSelectedProviderId('99');
    takeRequest(calendarPath).respond([]);
    takeRequest(statsPath).respond({ period: { revenue: { total: 4500 } } });
    await filter;
    const stats = dashboard.getSnapshot().stats;
    dashboard.openScheduleBlockCreate('2026-12-09');
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.form.provider_id, '99');
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.form.date, '2026-12-09');
    await dashboard.submitScheduleBlock();
    assert.match(dashboard.getSnapshot().scheduleBlockDialog.fieldErrors.title, /事由/);
    assert.equal(requests.length, 0);

    for (const [field, value] of Object.entries({ start_time: '13:11', end_time: '24:00', title: block.title, memo: block.memo })) {
      dashboard.changeScheduleBlockField(field, value);
    }
    const form = dashboard.getSnapshot().scheduleBlockDialog.form;
    for (const [status, body] of [
      [400, { end_time: ['結束時間必須晚於開始時間。'] }],
      [409, { code: 'appointment_conflict', detail: '此時段與既有預約重疊，請調整開始或結束時間。' }],
      [409, { code: 'schedule_block_conflict', detail: '此時段與既有個人行程重疊，請調整開始或結束時間。' }],
    ]) {
      const writing = dashboard.submitScheduleBlock();
      await dashboard.submitScheduleBlock();
      dashboard.changeScheduleBlockField('title', '不應寫入');
      dashboard.closeScheduleBlockDialog();
      assert.equal(dashboard.getSnapshot().scheduleBlockDialog.pending, true);
      const request = takeRequest(blockPath);
      assert.equal(request.config.method, 'post');
      assert.equal(request.authorization, 'Bearer dashboard-access');
      assert.deepEqual(JSON.parse(request.config.data), {
        provider_id: 99, start_time: '2026-12-09T13:11:00+08:00', end_time: '2026-12-10T00:00:00+08:00',
        title: block.title, memo: block.memo,
      });
      assert.equal(requests.length, 0);
      request.reject(status, body);
      await writing;
      const dialog = dashboard.getSnapshot().scheduleBlockDialog;
      assert.equal(dialog.pending, false);
      assert.equal(dialog.form, form);
      if (status === 400) assert.equal(dialog.fieldErrors.end_time, body.end_time[0]);
      else assert.equal(dialog.error, body.detail);
    }
    dashboard.changeScheduleBlockField('start_time', '14:03');
    const saving = dashboard.submitScheduleBlock();
    const write = takeRequest(blockPath);
    const created = { ...block, ...JSON.parse(write.config.data) };
    write.respond(created);
    await setImmediate();
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog, null);
    const refresh = takeRequest(calendarPath);
    assert.deepEqual(refresh.config.params, { ...dateParams, provider_id: '99', include_blocks: '1' });
    assert.equal(requests.length, 0);
    refresh.reject(500, { detail: '請稍後重試。' });
    await saving;
    assert.match(dashboard.getSnapshot().calendar.error, /行程已變更。請稍後重試/);
    assert.equal(dashboard.getSnapshot().stats, stats);
    const retry = dashboard.refreshCalendar();
    takeRequest(calendarPath).respond([created]);
    await retry;
    assert.equal(requests.length, 0);
    assert.deepEqual(dashboard.getSnapshot().calendar.data, [created]);
    assert.equal(dashboard.getSnapshot().stats, stats);
  });

  test('員工行程表單與操作鎖定本人，同事占用與不可編輯事件沒有寫入入口', async t => {
    const { dashboard } = await loadBoard(t);
    const teammate = { ...block, provider_id: 99 };
    for (const invalid of [busy, own, teammate, { ...block, can_edit: false }, { ...block, shop_id: 19 }]) {
      assert.equal(canEditCalendarScheduleBlock(user, invalid), false);
      dashboard.openScheduleBlockEdit(invalid);
      dashboard.openScheduleBlockDelete(invalid);
      assert.equal(dashboard.getSnapshot().scheduleBlockDialog, null);
    }
    assert.equal(canEditCalendarScheduleBlock(user, block), true);
    assert.equal(canEditCalendarScheduleBlock(manager, teammate), true);
    assert.equal(canEditCalendarAppointment(manager, block), false);
    dashboard.openEditModal(block);
    assert.equal(dashboard.getSnapshot().editing, null);
    dashboard.openScheduleBlockCreate('2026-12-08');
    dashboard.changeScheduleBlockField('provider_id', '99');
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.form.provider_id, '41');
    dashboard.closeScheduleBlockDialog();
    dashboard.openScheduleBlockEdit(block);
    dashboard.changeScheduleBlockField('provider_id', '99');
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.form.provider_id, '41');
    assert.equal(requests.length, 0);
  });

  test('編輯行程只刷新當下日期及人員，維持仍可見的選取並清除移出範圍的詳情', async t => {
    const { dashboard } = await loadBoard(t, manager);
    dashboard.selectCalendarEvent(own);
    assert.equal(dashboard.getSnapshot().selectedEventKey, `appointment:${own.id}`);
    dashboard.selectCalendarEvent(block);
    dashboard.openScheduleBlockEdit(block);
    dashboard.changeScheduleBlockField('provider_id', '99');
    dashboard.changeScheduleBlockField('date', '2026-12-17');
    const saving = dashboard.submitScheduleBlock();
    const write = takeRequest(blockDetailPath);
    assert.equal(write.config.method, 'patch');
    assert.deepEqual(JSON.parse(write.config.data), {
      provider_id: 99, start_time: '2026-12-17T13:10:00+08:00', end_time: '2026-12-17T13:40:00+08:00',
      title: block.title, memo: block.memo,
    });
    const providerChange = dashboard.setSelectedProviderId('99');
    takeRequest(calendarPath).respond([]);
    takeRequest(statsPath).respond({});
    await providerChange;
    assert.equal(dashboard.getSnapshot().selectedEventKey, block.event_key);
    const changed = dashboard.setDateRange('2026-12-14', '2026-12-20');
    const supersededRead = takeRequest(calendarPath);
    takeRequest(statsPath).respond({ period: { revenue: { total: 99 } } });
    const moved = { ...block, ...JSON.parse(write.config.data), provider_name: '小林' };
    write.respond(moved);
    await setImmediate();
    const refreshed = takeRequest(calendarPath);
    assert.equal(supersededRead.config.signal.aborted, true);
    assert.deepEqual(refreshed.config.params, {
      start_date: '2026-12-14', end_date: '2026-12-20', provider_id: '99', include_blocks: '1',
    });
    assert.equal(requests.length, 0);
    refreshed.respond([moved, own]);
    await saving;
    supersededRead.respond([block]);
    await changed;
    const state = dashboard.getSnapshot();
    assert.equal(getSelectedCalendarEvent(state.calendar.data, state.selectedEventKey, true), moved);
    assert.equal(state.stats.data.period.revenue.total, 99);

    dashboard.openScheduleBlockEdit(moved);
    dashboard.changeScheduleBlockField('provider_id', '41');
    const movedAway = dashboard.submitScheduleBlock();
    takeRequest(blockDetailPath).respond({ ...moved, provider_id: 41 });
    await setImmediate();
    takeRequest(calendarPath).respond([own]);
    await movedAway;
    assert.equal(dashboard.getSnapshot().selectedEventKey, null);
    assert.equal(getSelectedCalendarEvent([own], dashboard.getSnapshot().selectedEventKey, true), null);
    assert.equal(requests.length, 0);
  });

  test('行程確認刪除前不送請求，防連點並在成功後清除詳情', async t => {
    const { dashboard } = await loadBoard(t);
    dashboard.selectCalendarEvent(block);
    dashboard.openScheduleBlockDelete(block);
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.block, block);
    assert.equal(requests.length, 0);
    dashboard.closeScheduleBlockDialog();
    assert.equal(requests.length, 0);
    assert.equal(dashboard.getSnapshot().selectedEventKey, block.event_key);
    dashboard.openScheduleBlockDelete(block);
    const deleting = dashboard.submitScheduleBlock();
    await dashboard.submitScheduleBlock();
    dashboard.closeScheduleBlockDialog();
    const request = takeRequest(blockDetailPath);
    assert.equal(request.config.method, 'delete');
    assert.equal(request.config.data, undefined);
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog.pending, true);
    assert.equal(requests.length, 0);
    request.respond('');
    await setImmediate();
    assert.equal(dashboard.getSnapshot().scheduleBlockDialog, null);
    assert.equal(dashboard.getSnapshot().selectedEventKey, null);
    takeRequest(calendarPath).respond([own]);
    await deleting;
    assert.equal(requests.length, 0);
    assert.equal(dashboard.getSnapshot().stats.data.period.revenue.total, 1680);
  });

  test('切換帳號後舊行程寫入回應不刷新新帳號，也不能覆蓋新表單', async t => {
    const { dashboard, stop } = await loadBoard(t);
    dashboard.openScheduleBlockEdit(block);
    dashboard.changeScheduleBlockField('title', '先前帳號的行程');
    const oldWrite = dashboard.submitScheduleBlock();
    const oldRequest = takeRequest(blockDetailPath);
    const newUser = { ...user, id: 8, provider_id: 52 };
    const { dashboard: next } = await loadBoard(t, newUser, []);
    stop();
    assert.equal(oldRequest.config.signal.aborted, true);
    next.openScheduleBlockCreate('2026-12-16');
    next.changeScheduleBlockField('title', '新帳號表單');
    const newForm = next.getSnapshot().scheduleBlockDialog.form;
    oldRequest.respond(block);
    await oldWrite;
    await dashboard.submitScheduleBlock();
    assert.equal(requests.length, 0);
    assert.equal(next.getSnapshot().scheduleBlockDialog.form, newForm);
    assert.equal(newForm.provider_id, '52');
    assert.deepEqual(next.getSnapshot().calendar.data, []);
  });

  const componentRunnerConfig = {
    root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false, envFile: false, oxc: { jsx: { runtime: 'automatic' } }, logLevel: 'silent',
  };

  const loadComponent = async path => {
    const result = await runnerImport(fileURLToPath(new URL(`../src/components/${path}`, import.meta.url)), componentRunnerConfig);
    return result.module.default;
  };

  const findElements = (tree, match) => {
    const found = [];
    Children.forEach(tree, element => {
      if (!isValidElement(element)) return;
      if (match(element)) found.push(element);
      found.push(...findElements(element.props.children, match));
    });
    return found;
  };

  const loadReplyComponents = async () => {
    const entry = 'virtual:reply-components';
    const hooks = 'virtual:reply-component-hooks';
    const components = {
      '/AdminManagement.jsx': 'AdminManagement',
      '/settings/ReplyTemplateSettings.jsx': 'ReplyTemplateEditor',
      '/AppointmentEditModal.jsx': 'AppointmentEditor',
    };
    const result = await runnerImport(entry, {
      ...componentRunnerConfig,
      plugins: [{
        name: 'test-reply-component-events',
        enforce: 'pre',
        resolveId: id => id === entry || id === hooks ? '\0' + id : undefined,
        load: id => {
          if (id === '\0' + hooks) {
            return 'export const testHooks = {};\n'
              + ['useState', 'useRef', 'useId', 'useEffect', 'useLayoutEffect', 'useReplyTemplates', 'useAuth']
                .map(name => 'export const ' + name + ' = (...args) => testHooks.' + name + '(...args);').join('\n');
          }
          if (id === '\0' + entry) return [
            'export { testHooks } from "' + hooks + '";',
            'export { adminService } from "/src/services/admin.js";',
            'export { replyTemplates } from "/src/utils/replyTemplates.js";',
            'export { default as ReplyTemplateSettings } from "/src/components/settings/ReplyTemplateSettings.jsx";',
            ...Object.entries(components).map(([path, name]) =>
              'export { ' + name + ' } from "/src/components' + path + '";',
            ),
          ].join('\n');
        },
        transform: (source, id) => {
          const match = Object.entries(components).find(([path]) => id.endsWith('/components' + path));
          if (!match) return;
          return source.replace("from 'react';", "from '" + hooks + "';")
            .replace(/from '[^']+\/useReplyTemplates';/, "from '" + hooks + "';")
            .replace(/from '[^']+\/useAuth';/, "from '" + hooks + "';")
            + '\nexport { ' + match[1] + ' };\n';
        },
      }],
    });
    return result.module;
  };

  // 直接執行元件的事件處理器，以測試替身提供 hook。
  const mountHookComponent = (t, Component, hooks) => {
    const slots = [];
    let nextSlot = 0;
    let effects = [];

    const useEffect = (effect, deps) => {
      const index = nextSlot++;
      const previous = slots[index];
      if (previous && deps.every((value, i) => Object.is(value, previous.deps[i]))) return;
      effects.push(() => {
        previous?.cleanup?.();
        slots[index] = { deps, cleanup: effect() };
      });
    };
    const hookMocks = {
      useState: (initial) => {
        const index = nextSlot++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
      },
      useRef: (current) => {
        const index = nextSlot++;
        return slots[index] ?? (slots[index] = { current });
      },
      useId: () => 'reply-input',
      useEffect,
      useLayoutEffect: useEffect,
      useMemo: (compute, deps) => {
        const index = nextSlot++;
        const previous = slots[index];
        if (!previous || !deps.every((value, i) => Object.is(value, previous.deps[i]))) {
          slots[index] = { deps, value: compute() };
        }
        return slots[index].value;
      },
    };
    const unmount = () => {
      slots.forEach(slot => slot?.cleanup?.());
      slots.length = 0;
      effects = [];
    };
    t.after(unmount);
    return {
      render: (props) => {
        Object.assign(hooks, hookMocks);
        nextSlot = 0;
        effects = [];
        return Component(props);
      },
      flushEffects: () => effects.splice(0).forEach(run => run()),
      unmount,
    };
  };

  test('資料管理只在店長選取回覆範本時掛載設定，切到員工立即隱藏', async t => {
    const { AdminManagement, testHooks } = await loadReplyComponents();
    const page = mountHookComponent(t, AdminManagement, testHooks);
    const props = { pendingCount: 0, refreshPendingCount: () => {} };
    testHooks.useAuth = () => ({ user: manager });
    const tab = findElements(page.render(props), element => element.type === 'button' && element.props.children === '回覆範本')[0];
    assert.ok(tab);
    tab.props.onClick();
    const isSettings = element => element.type?.name === 'ReplyTemplateSettings';
    assert.equal(findElements(page.render(props), isSettings).length, 1);

    testHooks.useAuth = () => ({ user });
    const staffPage = page.render(props);
    assert.equal(findElements(staffPage, element => element.props.children === '回覆範本').length, 0);
    assert.equal(findElements(staffPage, isSettings).length, 0);
  });

  test('範本編輯器在游標處插入並還原焦點，儲存失敗保留草稿，還原須確認', async t => {
    const { ReplyTemplateEditor, replyTemplates, testHooks } = await loadReplyComponents();
    const editor = mountHookComponent(t, ReplyTemplateEditor, testHooks);
    let template = customReplyTemplate('你好 林小姐');
    const textarea = {
      selectionStart: 3, selectionEnd: 6, focused: false,
      focus() { this.focused = true; },
      setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    };
    const render = (pendingKey = null) => {
      const tree = editor.render({ scopeKey: 'test-store', template, pendingKey });
      const input = findElements(tree, element => element.type === 'textarea')[0];
      input.props.ref.current = textarea;
      textarea.value = input.props.value;
      editor.flushEffects();
      return tree;
    };
    const save = t.mock.method(replyTemplates, 'save', async () => {
      throw { response: { data: { content: ['範本寫入失敗'] } } };
    });
    const reset = t.mock.method(replyTemplates, 'reset', async () => {
      template = defaultReplyTemplate;
      return true;
    });
    const byText = (tree, text) => findElements(tree, element => element.type === 'button' && element.props.children === text)[0];
    const tree = render();
    const buttons = findElements(tree, element => element.type === 'button');
    buttons.find(button => Array.isArray(button.props.children) && button.props.children.join('') === '插入顧客姓名').props.onClick();
    let current = render();
    assert.equal(textarea.value, '你好 {{customer_name}}');
    assert.equal(textarea.focused, true);
    assert.equal(textarea.selectionStart, textarea.value.length);
    assert.equal(textarea.selectionEnd, textarea.value.length);
    assert.match(renderToStaticMarkup(current), /即時預覽（範例預約）[\s\S]*你好 林小姐/);
    assert.equal(byText(current, '儲存變更').props.disabled, false);
    current.props.onSubmit({ preventDefault() {} });
    await setImmediate();
    current = render();
    assert.equal(textarea.value, '你好 {{customer_name}}');
    assert.match(renderToStaticMarkup(current), /role="alert"[^>]*>範本寫入失敗/);
    assert.deepEqual(save.mock.calls[0].arguments, ['test-store', APPOINTMENT_CONFIRMATION_KEY, textarea.value]);
    const writing = render(APPOINTMENT_CONFIRMATION_KEY);
    assert.equal(byText(writing, '處理中…').props.disabled, true);
    assert.equal(byText(writing, '恢復系統預設').props.disabled, true);

    const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    let confirm = false;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { confirm: (message) => {
        assert.match(message, /刪除本店的客製文案.*放棄此範本未儲存的草稿/);
        return confirm;
      } },
    });
    t.after(() => {
      if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
      else delete globalThis.window;
    });
    byText(current, '恢復系統預設').props.onClick();
    assert.equal(reset.mock.callCount(), 0);
    confirm = true;
    byText(current, '恢復系統預設').props.onClick();
    await setImmediate();
    assert.match(renderToStaticMarkup(render()), /已恢復系統預設/);
    assert.equal(textarea.value, defaultReplyTemplate.default_content);

    const changeDraft = (value) => findElements(render(), element => element.type === 'textarea')[0]
      .props.onChange({ target: { value } });
    changeDraft('{{custmer_name}}');
    current = render();
    assert.match(renderToStaticMarkup(current), /請修正未知變數.*{{custmer_name}}/);
    assert.equal(byText(current, '儲存變更').props.disabled, true);
    const limit = '💅'.repeat(1999) + '\n';
    changeDraft(limit);
    current = render();
    assert.match(renderToStaticMarkup(current), /2,000 \/ 2,000 字/);
    assert.equal(byText(current, '儲存變更').props.disabled, false);
    changeDraft(limit + '字');
    current = render();
    assert.match(renderToStaticMarkup(current), /2,001 \/ 2,000 字/);
    assert.equal(byText(current, '儲存變更').props.disabled, true);
  });

  test('設定頁首次讀取失敗時顯示重試，重新載入期間停用按鈕', async t => {
    const { ReplyTemplateSettings, replyTemplates, testHooks } = await loadReplyComponents();
    const settings = mountHookComponent(t, ReplyTemplateSettings, testHooks);
    const reload = t.mock.method(replyTemplates, 'reload', async () => {});
    const state = { scopeKey: 'test-store', templates: [], isLoading: false, error: new Error('首次載入失敗') };
    testHooks.useReplyTemplates = () => state;
    const failed = settings.render();
    assert.match(renderToStaticMarkup(failed), /無法載入回覆範本/);
    const retry = findElements(failed, element => element.type === 'button' && element.props.children === '重試')[0];
    assert.equal(retry.props.disabled, false);
    await retry.props.onClick();
    assert.equal(reload.mock.callCount(), 1);
    state.isLoading = true;
    const pending = findElements(settings.render(), element => element.type === 'button')[0];
    assert.equal(pending.props.disabled, true);
  });

  test('共用預約 Modal 在兩種角色下複製目前預覽，範本未就緒或失敗時仍可複製內建預設', async t => {
    const { AppointmentEditor, adminService, testHooks } = await loadReplyComponents();
    const detail = {
      id: 70, shop_id: user.shop_id, provider_id: user.provider_id, provider_name: '安',
      customer: { name: '林小姐' }, status: 'CONFIRMED', record: null, final_price: 0,
      start_time: '2030-02-15T13:30:00+08:00', services: [{ id: 5, name: '手部單色' }],
    };
    t.mock.method(adminService, 'getAppointmentWithRecord', async () => detail);
    const clipboard = [];
    const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const navigator = { clipboard: { writeText: async text => { clipboard.push(text); } } };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
    t.after(() => {
      if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
      else delete globalThis.navigator;
    });

    for (const viewer of [manager, user]) {
      const modal = mountHookComponent(t, AppointmentEditor, testHooks);
      const props = { appointmentId: detail.id, user: viewer, onClose() {}, onRefresh() {} };
      let state = { templates: [], error: null };
      testHooks.useReplyTemplates = () => state;
      modal.render(props);
      modal.flushEffects();
      await setImmediate();
      const preview = () => {
        const tree = modal.render(props);
        modal.flushEffects();
        const panel = findElements(tree, element => element.type?.name === 'AppointmentReplyPreview')[0];
        return panel.type(panel.props);
      };
      const copy = async (panel) => {
        const text = findElements(panel, element => element.props.className?.includes('select-all'))[0];
        const button = findElements(panel, element => element.type === 'button')[0];
        await button.props.onClick();
        assert.equal(clipboard.at(-1), text.props.children);
        return text.props.children;
      };
      assert.match(await copy(preview()), /臺南市東區林森路一段145號/);
      state = { templates: [customReplyTemplate('{{customer_name}}您好\n金額：{{final_price}}')], error: null };
      assert.equal(await copy(preview()), '林小姐您好\n金額：NT$ 0');
      state = { ...state, error: new Error('範本逾時') };
      assert.match(await copy(preview()), /臺南市東區林森路一段145號/);
      navigator.clipboard = undefined;
      const button = findElements(preview(), element => element.type === 'button')[0];
      await button.props.onClick();
      const manual = renderToStaticMarkup(preview());
      assert.match(manual, /whitespace-pre-wrap[\s\S]*臺南市東區林森路一段145號/);
      assert.match(manual, /請手動選取文字複製/);
      navigator.clipboard = { writeText: async text => { clipboard.push(text); } };
    }
  });

  const loadBookingNoticeComponents = async () => {
    const entry = 'virtual:booking-notice-components';
    const hooks = 'virtual:booking-notice-hooks';
    const pairedHooks = ['useState', 'useId', 'useEffect', 'useRef', 'useMemo', 'useLiffAuth', 'useAuth', 'RouteBookingPage'];
    const { module } = await runnerImport(entry, {
      ...componentRunnerConfig,
      plugins: [{
        name: 'test-booking-notice-components',
        enforce: 'pre',
        resolveId: id => id === entry || id === hooks ? '\0' + id : undefined,
        load: id => {
          if (id === '\0' + hooks) return 'export const testHooks = {};\n' + pairedHooks
            .map(name => 'export const ' + name + ' = (...args) => testHooks.' + name + '(...args);').join('\n');
          if (id === '\0' + entry) return [
            'export { testHooks } from "' + hooks + '";',
            'export { default as bookingHttp } from "/src/utils/http.js";',
            'export { AppRoutes } from "/src/routes/AppRoutes.jsx";',
            'export { BookingFlow, default as BookingPage } from "/src/pages/BookingPage.jsx";',
            'export { BookingNoticeModal } from "/src/components/modals/BookingNoticeModal.jsx";',
            'export { BookingNoticeContent } from "/src/components/booking/BookingNoticeContent.jsx";',
            'export { default as BookingNoticeSettings } from "/src/components/settings/BookingNoticeSettings.jsx";',
          ].join('\n');
        },
        transform: (source, id) => {
          if (id.endsWith('/routes/AppRoutes.jsx')) {
            return source.replace(/from '[^']+\/useAuth';/, "from '" + hooks + "';")
              .replace("const BookingPage = lazy(() => import('../pages/BookingPage'));",
                'import { RouteBookingPage as BookingPage } from "' + hooks + '";');
          }
          if (!/\/(BookingPage\.jsx|BookingNoticeModal\.jsx|BookingNoticeSettings\.jsx|useBookingNoticeSettings\.js|useBookingFlow\.js|usePublicBookingNotice\.js)$/.test(id)) return;
          const transformed = source.replace("from 'react';", "from '" + hooks + "';")
            .replace(/from '[^']+\/useLiffAuth';/, "from '" + hooks + "';");
          return id.endsWith('/pages/BookingPage.jsx') ? transformed + '\nexport { BookingFlow };\n' : transformed;
        },
      }],
    });
    module.bookingHttp.defaults.adapter = http.defaults.adapter;
    return module;
  };

  const mockBrowserProperty = (t, key, value) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  };

  const componentNamed = (tree, name) => findElements(tree, element => element.type?.name === name)[0];
  const buttonText = (tree, text) => findElements(tree, element => element.type === 'button' && element.props.children === text)[0];

  const findRenderedElements = (tree, match) => {
    const found = [];
    Children.forEach(tree, element => {
      if (!isValidElement(element)) return;
      if (match(element)) found.push(element);
      const children = typeof element.type === 'function' ? element.type(element.props) : element.props.children;
      found.push(...findRenderedElements(children, match));
    });
    return found;
  };

  const bookingNotice = (title, text = '請準時抵達。') => ({
    title,
    sections: [{
      tone: 'accent', title: '提醒',
      blocks: [{ type: 'paragraph', segments: [{ text }] }],
    }],
  });

  test('通知備援與核定後端 v1 資料逐位元組一致，原有四卡及強調樣式完整渲染', async () => {
    const backup = await readFile(new URL('../src/data/booking_notice_v1.json', import.meta.url));
    assert.equal(createHash('sha256').update(backup).digest('hex'), '87d15b81bfe745ae488c25d5589d077ad2294610b68e241551591cac8f580eb8');
    const { BookingNoticeContent } = await loadBookingNoticeComponents();
    const markup = renderToStaticMarkup(createElement(BookingNoticeContent, { content: defaultBookingNotice }));
    for (const text of ['晚間加班時段說明', '預約變更相關', '攜伴小提醒', '攜帶外食', '19:30', '20:00', '1000／項目']) {
      assert.ok(markup.includes(text));
    }
    assert.equal((markup.match(/<section/g) ?? []).length, 4);
    assert.equal((markup.match(/bg-\[#FFF8F8\]/g) ?? []).length, 2);
    assert.equal((markup.match(/bg-gray-50/g) ?? []).length, 2);
    assert.match(markup, /font-bold text-gray-900 underline">提前 2–3 天/);
    assert.match(markup, /font-bold text-red-500">當日改時間/);
    assert.match(markup, /font-medium text-red-500">無故放鳥/);

    const literal = bookingNotice('<b>文字標題</b>', '<img src=x onerror=alert(1)>\n<em>正文</em>');
    const safe = renderToStaticMarkup(createElement(BookingNoticeContent, { content: literal }));
    assert.match(safe, /&lt;b&gt;文字標題&lt;\/b&gt;/);
    assert.match(safe, /&lt;img src=x onerror=alert\(1\)&gt;\n&lt;em&gt;正文&lt;\/em&gt;/);
    assert.doesNotMatch(safe, /<img\s|<b>|<em>/);
  });

  test('資料管理店長可開啟預約注意事項，員工沒有入口也不掛載編輯器', async t => {
    const { AdminManagement, testHooks } = await loadReplyComponents();
    const mounted = mountHookComponent(t, AdminManagement, testHooks);
    const props = { pendingCount: 0, refreshPendingCount() {} };
    testHooks.useAuth = () => ({ user: manager });
    assert.equal(componentNamed(mounted.render(props), 'BookingNoticeSettings'), undefined);
    buttonText(mounted.render(props), '預約注意事項').props.onClick();
    assert.ok(componentNamed(mounted.render(props), 'BookingNoticeSettings'));
    testHooks.useAuth = () => ({ user });
    assert.equal(buttonText(mounted.render(props), '預約注意事項'), undefined);
    assert.equal(componentNamed(mounted.render(props), 'BookingNoticeSettings'), undefined);
  });

  test('首頁和分店路由解析店別，無效與缺少 ID 不會進入預約流程', async () => {
    const { AppRoutes, testHooks } = await loadBookingNoticeComponents();
    testHooks.useAuth = () => ({ isAuthenticated: false, user: null });
    testHooks.RouteBookingPage = ({ shopId }) => createElement('p', null, '店別 ' + shopId);
    const render = pathname => renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [pathname] }, createElement(AppRoutes)));
    assert.match(render('/?liff.state=foo'), /店別 1/);
    assert.match(render('/appointment/18?code=foo'), /店別 18/);
    assert.match(render('/appointment/9223372036854775807'), /店別 9223372036854775807/);
    for (const pathname of ['/appointment', '/appointment/', '/appointment/no', '/appointment/0',
      '/appointment/-1', '/appointment/1.5', '/appointment/9223372036854775808', '/appointment/1/2']) {
      const markup = render(pathname);
      assert.match(markup, /找不到此預約門市/, pathname);
      assert.doesNotMatch(markup, /店別 /, pathname);
    }
    assert.equal(requests.length, 0);
  });

  test('店長編輯即時驗證字數與預覽，寫入失敗保留草稿，恢復需確認並使用已載入預設', async t => {
    const { BookingNoticeSettings, testHooks } = await loadBookingNoticeComponents();
    const editor = mountHookComponent(t, BookingNoticeSettings, testHooks);
    const published = bookingNotice('公告', '已發布文案');
    const original = bookingNotice('預設', '預設文案');
    const data = { content: published, default_content: original, limits: bookingNoticeLimits, is_customized: true, updated_at: updatedAt };
    const render = () => {
      const tree = editor.render();
      editor.flushEffects();
      return tree;
    };
    const fields = (tree, type) => findRenderedElements(tree, element => element.type === type);
    const edit = (type, value) => fields(render(), type)[0].props.onChange({ target: { value } });
    const path = 'admin/booking-notice/';
    assert.match(renderToStaticMarkup(render()), /載入預約注意事項中/);
    takeRequest(path).respond(data);
    await setImmediate();
    let tree = render();
    assert.match(renderToStaticMarkup(tree), /已自訂/);
    assert.equal(buttonText(tree, '儲存變更').props.disabled, true);

    edit('input', '草稿');
    edit('textarea', '💅'.repeat(1995) + '\r\n');
    tree = render();
    const preview = componentNamed(tree, 'BookingNoticeContent');
    assert.equal(preview.props.content.title, '草稿');
    assert.equal(componentNamed(tree, 'BookingNoticeConfirmation').props.onConfirm, undefined);
    assert.match(renderToStaticMarkup(tree), /2,000 \/ 2,000 字/);
    assert.equal(buttonText(tree, '儲存變更').props.disabled, false);
    edit('textarea', '💅'.repeat(1996) + '\r\n');
    assert.equal(buttonText(render(), '儲存變更').props.disabled, true);

    edit('textarea', '預覽草稿\r\n第二行');
    const submit = render().props.onSubmit;
    const saving = submit({ preventDefault() {} });
    await submit({ preventDefault() {} });
    const put = takeRequest(path);
    assert.equal(put.config.method, 'put');
    assert.deepEqual(JSON.parse(put.config.data), { content: bookingNotice('草稿', '預覽草稿\n第二行') });
    assert.equal(fields(render(), 'fieldset')[0].props.disabled, true);
    assert.equal(requests.length, 0);
    put.reject(400, { content: { sections: [{ blocks: [{ segments: [{ text: ['後端欄位錯誤'] }] }] }] } });
    await saving;
    tree = render();
    assert.equal(fields(tree, 'textarea')[0].props.value, '預覽草稿\r\n第二行');
    assert.equal(fields(tree, 'textarea')[0].props['aria-invalid'], true);
    assert.match(renderToStaticMarkup(tree), /後端欄位錯誤/);
    assert.equal(componentNamed(tree, 'BookingNoticeContent').props.content.title, '草稿');

    const savedContent = bookingNotice('草稿', '預覽草稿\n第二行');
    const retrySave = tree.props.onSubmit({ preventDefault() {} });
    takeRequest(path).respond({ ...data, content: savedContent });
    await retrySave;
    assert.match(renderToStaticMarkup(render()), /已儲存預約注意事項/);
    assert.equal(buttonText(render(), '儲存變更').props.disabled, true);

    let confirm = false;
    mockBrowserProperty(t, 'window', { confirm(message) {
      assert.match(message, /移除已發布的本店自訂文案.*清除未儲存的草稿/);
      return confirm;
    } });
    edit('input', '還原前草稿');
    await buttonText(render(), '恢復系統預設').props.onClick();
    assert.equal(requests.length, 0);
    assert.equal(fields(render(), 'input')[0].props.value, '還原前草稿');
    confirm = true;
    const failedReset = buttonText(render(), '恢復系統預設').props.onClick();
    assert.equal(fields(render(), 'fieldset')[0].props.disabled, true);
    const deletion = takeRequest(path);
    assert.equal(deletion.config.method, 'delete');
    deletion.reject(500);
    await failedReset;
    assert.equal(fields(render(), 'input')[0].props.value, '還原前草稿');
    assert.match(renderToStaticMarkup(render()), /無法恢復系統預設/);
    const reset = buttonText(render(), '恢復系統預設').props.onClick();
    takeRequest(path).respond('');
    await reset;
    const restored = render();
    assert.deepEqual(componentNamed(restored, 'BookingNoticeContent').props.content, original);
    assert.match(renderToStaticMarkup(restored), /使用系統預設/);
    assert.equal(buttonText(restored, '恢復系統預設').props.disabled, true);
    assert.equal(requests.length, 0);
  });

  test('結構化編輯器可新增、排序、移除卡片及編輯各種區塊', async () => {
    const fields = await loadComponent('settings/BookingNoticeEditorFields.jsx');
    let content = bookingNotice('公告');
    const render = () => createElement(fields, { content, onChange: value => { content = value; }, errors: {}, limits: bookingNoticeLimits });
    const by = match => findRenderedElements(render(), match);
    const click = text => by(element => element.type === 'button' && element.props.children === text)[0].props.onClick();
    click('新增區塊');
    by(element => element.type === 'input').at(-1).props.onChange({ target: { value: '第二區' } });
    by(element => element.type === 'select').at(-2).props.onChange({ target: { value: 'accent' } });
    by(element => element.props['aria-label'] === '區塊 2 上移')[0].props.onClick();
    assert.equal(content.sections[0].title, '第二區');
    assert.equal(content.sections[0].tone, 'accent');
    click('新增條列');
    click('新增條列項目');
    click('新增醒目提醒');
    const blocks = content.sections[0].blocks;
    assert.deepEqual(blocks.map(block => block.type), ['paragraph', 'list', 'callout']);
    assert.equal(blocks[1].items.length, 2);
    by(element => element.type === 'select')[1].props.onChange({ target: { value: 'underline' } });
    assert.equal(content.sections[0].blocks[0].segments[0].style, 'underline');
    by(element => element.props['aria-label'] === '移除 區塊 1')[0].props.onClick();
    assert.deepEqual(content, bookingNotice('公告'));
    assert.equal(by(element => element.props['aria-label'] === '移除 區塊 1')[0].props.disabled, true);
  });

  const openBooking = (t, BookingFlow, testHooks) => {
    const mounted = mountHookComponent(t, BookingFlow, testHooks);
    mockBrowserProperty(t, 'document', { addEventListener() {}, removeEventListener() {} });
    mockBrowserProperty(t, 'navigator', {});
    testHooks.useLiffAuth = () => ({
      isLiffLoading: false, liffError: null,
      liffUser: { isLoggedIn: true, lineUid: 'U-booking', lineDisplayName: '顧客', email: '' },
    });
    const render = (shopId, onRetry) => {
      const tree = mounted.render({ shopId, onRetry });
      mounted.flushEffects();
      return tree;
    };
    return { ...mounted, render };
  };

  test('公開注意事項逾時或格式錯誤時使用備援，缺店與無法確認分別提示', async t => {
    const { BookingFlow, BookingNoticeModal, testHooks } = await loadBookingNoticeComponents();
    const flow = openBooking(t, BookingFlow, testHooks);
    const modal = mountHookComponent(t, BookingNoticeModal, testHooks);
    const retry = t.mock.fn();
    for (const outcome of ['timeout', 'malformed', 'missing', 'unconfirmed', 'empty']) {
      flow.render('18', retry);
      const notice = takeRequest('public/shops/18/booking-notice/');
      const providers = takeRequest('providers/');
      assert.equal(notice.config.timeout, 3000);
      assert.equal(notice.authorization, undefined);
      if (outcome === 'timeout' || outcome === 'malformed') {
        providers.respond([{ id: 41, name: '設計師' }]);
        if (outcome === 'timeout') notice.timeout();
        else notice.respond({ content: { title: '無效結構', sections: [] } });
        await setImmediate();
        const element = componentNamed(flow.render('18', retry), 'BookingNoticeModal');
        assert.ok(element, outcome);
        assert.deepEqual(componentNamed(modal.render(element.props), 'BookingNoticeContent').props.content, defaultBookingNotice);
      } else {
        if (outcome === 'missing') notice.reject(404, { detail: '找不到指定的店家。', code: 'shop_not_found' });
        else if (outcome === 'unconfirmed') notice.reject(503);
        else notice.respond({ content: defaultBookingNotice });
        providers.respond([]);
        await setImmediate();
        const tree = flow.render('18', retry);
        const message = componentNamed(tree, 'BookingShopMessage');
        assert.equal(message.props.status, outcome);
        assert.equal(componentNamed(tree, 'BookingNoticeModal'), undefined);
        const markup = renderToStaticMarkup(tree);
        if (outcome === 'missing') {
          assert.match(markup, /找不到此預約門市/);
          assert.equal(message.props.onRetry, undefined);
        } else {
          assert.match(markup, outcome === 'empty' ? /此門市目前沒有可預約的服務人員/ : /無法確認門市，請重試/);
          assert.equal(message.props.onRetry, retry);
        }
      }
      assert.equal(requests.length, 0);
      flow.unmount();
      modal.unmount();
    }
  });

  test('晚到的注意事項不換版，預約 API 依同一店別查詢並在切店時重置與取消舊請求', async t => {
    const { BookingFlow, BookingPage, BookingNoticeModal, testHooks } = await loadBookingNoticeComponents();
    const flow = openBooking(t, BookingFlow, testHooks);
    const wrapper = mountHookComponent(t, BookingPage, testHooks);
    assert.notEqual(wrapper.render({ shopId: '18' }).key, wrapper.render({ shopId: '29' }).key);
    const modal = mountHookComponent(t, BookingNoticeModal, testHooks);
    const render = () => flow.render('18');
    const provider = { id: 41, name: '門市設計師' };
    const service = { id: 7, name: '服務', category: 'HAND' };
    const scopedRequest = path => {
      const request = takeRequest(path);
      assert.equal(request.config.params.shop_id, '18', path);
      assert.equal(request.authorization, undefined, path);
      return request;
    };

    render();
    const lateNotice = takeRequest('public/shops/18/booking-notice/');
    scopedRequest('providers/').respond([provider]);
    await setImmediate();
    let tree = render();
    assert.equal(findElements(tree, element => element.type === 'main')[0].props.inert, true);
    const view = () => modal.render(componentNamed(render(), 'BookingNoticeModal').props);
    let shown = view();
    assert.deepEqual(componentNamed(shown, 'BookingNoticeContent').props.content, defaultBookingNotice);
    assert.equal(componentNamed(shown, 'BookingNoticeConfirmation').props.agreed, false);
    componentNamed(shown, 'BookingNoticeConfirmation').props.onAgreementChange(true);
    lateNotice.respond({ content: bookingNotice('門市 18 文案') });
    await setImmediate();
    shown = view();
    assert.deepEqual(componentNamed(shown, 'BookingNoticeContent').props.content, defaultBookingNotice);
    assert.equal(componentNamed(shown, 'BookingNoticeConfirmation').props.agreed, true);
    componentNamed(shown, 'BookingNoticeConfirmation').props.onConfirm();

    const contact = () => componentNamed(render(), 'BookingContactStep').props;
    contact().onInputChange({ target: { name: 'name', value: '測試顧客' } });
    contact().onInputChange({ target: { name: 'phone', value: '0912345678' } });
    contact().onSubmit({ preventDefault() {} });
    const servicesPending = componentNamed(render(), 'BookingProviderStep').props.onSelectProvider(provider);
    scopedRequest('providers/41/services/').respond([service]);
    await servicesPending;
    const serviceStep = () => componentNamed(render(), 'BookingServiceStep').props;
    serviceStep().onToggle(service);
    serviceStep().onContinue();
    componentNamed(render(), 'BookingAddonStep').props.onContinue();
    render();

    const date = formatDateKey(addCalendarDays(getTaipeiDate(), 1));
    const start = date + 'T11:30:00+08:00';
    const month = scopedRequest('providers/41/month_availability/');
    assert.deepEqual(month.config.params['service_ids[]'], [service.id]);
    month.respond({ month_status: { [date]: 'AVAILABLE' } });
    await setImmediate();
    render();
    const slots = scopedRequest('providers/41/available_slots/');
    assert.equal(slots.config.params.date, date);
    slots.respond([{ start_time: start, end_time: date + 'T12:00:00+08:00' }]);
    await setImmediate();
    componentNamed(render(), 'BookingCalendarStep').props.onSelectSlot(start);
    const booking = componentNamed(render(), 'BookingSummary').props.onSubmit();
    const appointment = scopedRequest('appointments/');
    assert.equal(appointment.config.method, 'post');
    const payload = JSON.parse(appointment.config.data);
    assert.equal(payload.provider_id, provider.id);
    assert.equal(payload.customer_name, '測試顧客');
    assert.equal(payload.shop_id, undefined);
    flow.unmount();
    modal.unmount();
    assert.equal(appointment.config.signal.aborted, true);
    appointment.respond({ id: 73 });
    await booking;

    flow.render('29');
    const newNotice = takeRequest('public/shops/29/booking-notice/');
    const noProvidersYet = takeRequest('providers/');
    assert.equal(noProvidersYet.config.params.shop_id, '29');
    flow.unmount();
    assert.equal(newNotice.config.signal.aborted, true);
    assert.equal(noProvidersYet.config.signal.aborted, true);
    newNotice.respond({ content: bookingNotice('已取消的舊回應') });
    noProvidersYet.respond([{ id: 99 }]);

    flow.render('29');
    const content = bookingNotice('門市 29 文案');
    takeRequest('public/shops/29/booking-notice/').respond({ content });
    takeRequest('providers/').respond([{ id: 61, name: '另一門市設計師' }]);
    await setImmediate();
    tree = flow.render('29');
    const current = modal.render(componentNamed(tree, 'BookingNoticeModal').props);
    assert.deepEqual(componentNamed(current, 'BookingNoticeContent').props.content, content);
    assert.equal(componentNamed(current, 'BookingNoticeConfirmation').props.agreed, false);
    assert.equal(componentNamed(tree, 'BookingContactStep').props.localForm.name, '');
    assert.equal(componentNamed(tree, 'BookingContactStep').props.localForm.phone, '');
    assert.equal(componentNamed(tree, 'BookingServiceStep'), undefined);
    assert.equal(componentNamed(tree, 'BookingCalendarStep'), undefined);
    assert.equal(requests.length, 0);
  });

  test('待確認紅點 0 筆隱藏，1 至 99 筆顯示數字，100 筆起顯示 99+', async () => {
    const PendingAppointmentBadge = await loadComponent('PendingAppointmentBadge.jsx');
    assert.equal(renderToStaticMarkup(createElement(PendingAppointmentBadge, { count: 0 })), '');
    for (const [count, display] of [[1, '1'], [3, '3'], [99, '99'], [100, '99+'], [268, '99+']]) {
      const html = renderToStaticMarkup(createElement(PendingAppointmentBadge, { count }));
      assert.ok(html.includes(`aria-label="待確認預約 ${count} 筆"`));
      assert.ok(html.endsWith(`>${display}</span>`));
    }
  });

  test('桌機、手機與管理子頁籤共用待確認紅點，子頁籤呈現對應的預設篩選', async () => {
    const entry = 'virtual:admin-pending-badges';
    const [dashboard, { module: { AdminManagement, AuthContext } }] = await Promise.all([
      readFile(new URL('../src/pages/AdminDashboard.jsx', import.meta.url), 'utf8'),
      runnerImport(entry, {
        ...componentRunnerConfig,
        plugins: [{
          name: 'test-admin-pending-badges',
          resolveId: id => id === entry ? `\0${entry}` : undefined,
          load: id => id === `\0${entry}` ? `
            export { default as AdminManagement } from '/src/components/AdminManagement.jsx';
            export { AuthContext } from '/src/context/authState.js';
          ` : undefined,
        }],
      }),
    ]);
    const managerButtons = [...dashboard.matchAll(/<button\s+onClick=\{\(\) => selectAdminSubView\('management'\)\}([\s\S]*?)<\/button>/g)];
    assert.equal(managerButtons.length, 2);
    for (const [, button] of managerButtons) {
      assert.match(button, /<PendingAppointmentBadge count=\{pendingCount\}/);
    }
    assert.match(dashboard, /<AdminManagement pendingCount=\{pendingCount\}/);

    session.startSession({ user: manager, access: 'manager-access', refresh: 'manager-refresh' });
    for (const count of [0, 3, 100]) {
      const html = renderToStaticMarkup(createElement(AuthContext.Provider, { value: { user: manager } },
        createElement(AdminManagement, { pendingCount: count }),
      ));
      const appointmentTab = html.match(/預約單與服務紀錄([\s\S]*?)<\/button>/)?.[1];
      if (count === 0) {
        assert.equal(appointmentTab, '');
        assert.match(html, /<option value="" selected="">全部狀態<\/option>/);
      } else {
        assert.ok(appointmentTab?.includes(`aria-label="待確認預約 ${count} 筆"`));
        assert.ok(appointmentTab.endsWith(`>${count >= 100 ? '99+' : count}</span>`));
        assert.match(html, /<option value="PENDING" selected="">待確認<\/option>/);
      }
    }
  });

  test('主頁籤、管理子頁籤及日曆與列表的儲存和結帳成功回呼均刷新待確認數字', async () => {
    const [dashboard, management, calendar, list, modal, calculator] = await Promise.all([
      'pages/AdminDashboard.jsx', 'components/AdminManagement.jsx', 'components/AdminCalendarView.jsx',
      'components/AppointmentWithRecordEditor.jsx', 'components/AppointmentEditModal.jsx',
      'components/calculator/AppointmentCalculatorModal.jsx',
    ].map(path => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')));
    assert.match(dashboard, /setAdminSubView\(view\);\s*refreshPendingCount\(\);/);
    assert.match(dashboard, /<AdminCalendarView refreshPendingCount=\{refreshPendingCount\}/);
    assert.match(management, /setActiveTab\(tab\);\s*refreshPendingCount\(\);/);
    assert.match(management, /<AppointmentWithRecordEditor pendingCount=\{pendingCount\} refreshPendingCount=\{refreshPendingCount\}/);
    for (const view of [calendar, list]) {
      assert.match(view, /<AppointmentEditModal[\s\S]*?onRefresh=\{\(\) => \{\s*refreshPendingCount(?:\?\.)?\(\);\s*refreshData\(\);/);
    }
    assert.match(modal, /await adminService\.updateAppointmentWithRecord\(appointment\.id, payload\);\s*onRefresh\(\);/);
    assert.match(modal, /const handleCalculatorConfirm = [\s\S]*?onRefresh\(\);/);
    assert.match(modal, /<AppointmentCalculatorModal[\s\S]*?onConfirmPrice=\{handleCalculatorConfirm\}/);
    assert.match(calculator, /if \(success\) \{[\s\S]*?onConfirmPrice\(checkoutData\.total\);/);
  });

  test('員工看板顯示本人預設選項、個人營收與本人匯出文案', async () => {
    const AdminCalendarView = await loadComponent('AdminCalendarView.jsx');
    const html = renderToStaticMarkup(createElement(AdminCalendarView));
    assert.match(html, /<option value="41" selected="">本人<\/option>/);
    assert.match(html, /<option value="all">全部人員<\/option>/);
    assert.match(html, /個人營收（僅計入已確認預約）/);
    assert.match(html, /個人已確認預約/);
    assert.match(html, /匯出本人預約/);
    assert.match(html, /＋ 新增行程/);
  });

  test('店長總營收卡片註明只計已確認預約，區間總筆數另列', async () => {
    session.startSession({ user: manager, access: 'manager-access', refresh: 'manager-refresh' });
    const AdminCalendarView = await loadComponent('AdminCalendarView.jsx');
    const html = renderToStaticMarkup(createElement(AdminCalendarView));
    assert.match(html, /<option value="all" selected="">全店總覽<\/option>/);
    const revenueCard = html.match(/>總營收<\/h3>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const countsCard = html.match(/>區間總預約<\/h3>([\s\S]*?)<\/div>/)?.[1] ?? '';
    assert.match(revenueCard, /僅計入已確認預約/);
    assert.ok(countsCard);
    assert.doesNotMatch(countsCard, /僅計入已確認預約/);
    assert.match(html, /匯出總表/);
  });

  test('桌機與手機月週曆的占用卡和詳情只讀區段，點擊不讀取敏感資料或發出單筆請求', async () => {
    const [Month, Week, Details] = await Promise.all([
      loadComponent('calendar/CalendarMonthView.jsx'),
      loadComponent('calendar/CalendarWeekView.jsx'),
      loadComponent('calendar/CalendarAppointmentDetails.jsx'),
    ]);
    const protectedBusy = { ...busy };
    for (const field of ['customer', 'customer_name', 'final_price', 'services', 'addons', 'title', 'memo', 'payment_method']) {
      Object.defineProperty(protectedBusy, field, {
        get: () => assert.fail(`占用區段不應讀取 ${field}`),
      });
    }
    const laterBusy = { ...busy, event_key: 'busy:100:2026-12-08T23:30:00+08:00', provider_name: '小陳' };
    const date = getTaipeiDate(new Date(busy.start_time));
    const selected = [];
    const props = {
      monthDays: [date], weekDays: getCalendarWeek(date), todayStr: date.toDateString(),
      getAppointmentsForDay: day => day?.toDateString() === date.toDateString() ? [protectedBusy, laterBusy] : [],
      selectedMobileMonthDate: date, activeMobileDayIdx: 1, selectedAppointment: laterBusy,
      onSelectAppointment: event => selected.push(event),
    };
    for (const [View, cardSets] of [[Month, 2], [Week, 1]]) {
      const html = renderToStaticMarkup(createElement(View, props));
      assert.equal((html.match(/預約占用<\/span>/g) ?? []).length, cardSets * 2);
      assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, cardSets);
      assert.match(html, /小林/);
      assert.match(html, /23:30 ～ 次日 00:00/);
      const cards = findElements(View(props), element => element.props.event === protectedBusy);
      assert.equal(cards.length, cardSets);
      for (const card of cards) {
        card.type(card.props).props.onClick();
        assert.equal(selected.length, 1);
        assert.equal(selected[0], protectedBusy);
        const details = renderToStaticMarkup(createElement(Details, {
          selectedAppointment: selected.pop(), onEdit: () => assert.fail('占用區段不可編輯'),
          onDelete: () => assert.fail('占用區段不可刪除'),
        }));
        assert.match(details, /預約占用/);
        assert.match(details, /小林/);
        assert.match(details, /2026-12-08.*23:30 ～ 次日 00:00/);
        assert.doesNotMatch(details, /編輯|刪除|聯絡電話|LINE 暱稱|服務明細|備註|預估收費|實收|NT\$/);
        assert.equal(requests.length, 0);
      }
    }
  });

  test('月曆桌機與手機、週曆顯示個人行程，與相同 ID 的舊格式預約各自選取', async () => {
    const [Month, Week, Details] = await Promise.all([
      loadComponent('calendar/CalendarMonthView.jsx'),
      loadComponent('calendar/CalendarWeekView.jsx'),
      loadComponent('calendar/CalendarAppointmentDetails.jsx'),
    ]);
    const date = getTaipeiDate(new Date(block.start_time));
    const legacy = {
      ...appointment, start_time: block.start_time, end_time: block.end_time,
      customer: { name: '預約顧客' }, provider_name: '小美',
    };
    const events = [legacy, block];
    assert.equal(getCalendarEventKey(legacy), `appointment:${block.id}`);
    assert.equal(getCalendarEventKey(block), block.event_key);
    assert.equal(getCalendarEventKey(busy), busy.event_key);
    let selectedKey;
    const props = {
      monthDays: [date], weekDays: getCalendarWeek(date), todayStr: date.toDateString(),
      getAppointmentsForDay: day => day?.toDateString() === date.toDateString() ? events : [],
      selectedMobileMonthDate: date, activeMobileDayIdx: 1, selectedAppointment: block,
      onSelectAppointment: event => { selectedKey = getCalendarEventKey(event); },
    };
    for (const [View, cardSets] of [[Month, 2], [Week, 1]]) {
      const html = renderToStaticMarkup(createElement(View, props));
      assert.equal((html.match(/個人行程<\/span>/g) ?? []).length, cardSets);
      assert.match(html, /border-solid/);
      assert.match(html, /bg-indigo-100/);
      assert.match(html, /去銀行辦事/);
      assert.match(html, /13:10 ～ 13:40/);
      assert.match(html, /預約顧客/);
      const tree = View(props);
      const blockCards = findElements(tree, element => element.key === block.event_key);
      const appointmentCards = findElements(tree, element => element.key === getCalendarEventKey(legacy));
      assert.equal(blockCards.length, cardSets);
      assert.equal(appointmentCards.length, cardSets);
      for (const card of blockCards) {
        card.type(card.props).props.onClick();
        assert.equal(getSelectedCalendarEvent(events, selectedKey, true), block);
        const detail = renderToStaticMarkup(createElement(Details, {
          selectedAppointment: getSelectedCalendarEvent(events, selectedKey, true),
          onEdit: () => {}, onDelete: () => {},
        }));
        assert.match(detail, /個人行程/);
        assert.match(detail, /去銀行辦事/);
        assert.match(detail, /帶印章/);
        assert.match(detail, /小美/);
        assert.match(detail, /2026-12-08.*13:10 ～ 13:40/);
        assert.match(detail, />編輯<\/button>/);
        assert.match(detail, />刪除<\/button>/);
        assert.doesNotMatch(detail, /預約顧客|實收|服務明細/);
      }
      for (const card of appointmentCards) {
        card.props.onClick({ stopPropagation: () => {} });
        assert.equal(getSelectedCalendarEvent(events, selectedKey, true), legacy);
        const detail = renderToStaticMarkup(createElement(Details, {
          selectedAppointment: getSelectedCalendarEvent(events, selectedKey, true), onEdit: () => {},
        }));
        assert.match(detail, /預約顧客/);
        assert.match(detail, /編輯紀錄/);
        assert.doesNotMatch(detail, /去銀行辦事|帶印章/);
      }
    }
    const readOnly = renderToStaticMarkup(createElement(Details, {
      selectedAppointment: { ...block, can_edit: false }, onEdit: () => {}, onDelete: () => {},
    }));
    assert.doesNotMatch(readOnly, /編輯|刪除/);
  });

  test('行程彈窗顯示同店人員、本人鎖定、分鐘與午夜選項，以及欄位和刪除提示', async () => {
    const Dialog = await loadComponent('calendar/ScheduleBlockDialog.jsx');
    const form = { ...getScheduleBlockForm({ block }), end_time: '24:00', provider_id: '99' };
    const editing = { mode: 'edit', block, form, fieldErrors: { title: '事由錯誤' }, error: '此時段與既有預約重疊。' };
    const base = { providers: options, onChange: () => {}, onClose: () => {}, onSubmit: () => {} };
    const managerHtml = renderToStaticMarkup(createElement(Dialog, { ...base, dialog: editing }));
    assert.match(managerHtml, /編輯個人行程/);
    assert.match(managerHtml, /<option value="99" selected="">小林（店長）<\/option>/);
    assert.match(managerHtml, /name="date"[^>]*value="2026-12-08"/);
    assert.match(managerHtml, /<input(?=[^>]*name="start_time")(?=[^>]*step="60")[^>]*value="13:10"/);
    assert.match(managerHtml, /24:00（當日結束）/);
    assert.match(managerHtml, /type="checkbox"[^>]*checked=""/);
    assert.match(managerHtml, /此時段與既有預約重疊/);
    assert.match(managerHtml, /事由錯誤/);
    assert.match(managerHtml, /value="去銀行辦事"/);
    assert.match(managerHtml, /帶印章<\/textarea>/);

    const staffHtml = renderToStaticMarkup(createElement(Dialog, { ...base, staffProviderId: 41, dialog: editing }));
    assert.match(staffHtml, /<input[^>]*readOnly=""[^>]*value="小美"/);
    assert.doesNotMatch(staffHtml, /<select|小林（店長）/);
    const confirmation = renderToStaticMarkup(createElement(Dialog, { ...base, dialog: { mode: 'delete', block } }));
    assert.match(confirmation, /確定刪除.*去銀行辦事/);
    assert.match(confirmation, /2026-12-08 13:10 ～ 13:40/);
    assert.match(confirmation, /確認刪除/);
    const pending = renderToStaticMarkup(createElement(Dialog, {
      ...base, dialog: { mode: 'delete', block, pending: true },
    }));
    assert.match(pending, /<button type="submit" disabled=""[^>]*>刪除中…<\/button>/);
  });

  test('本人與店長可用完整詳情，編輯入口使用當次點開的預約 ID', async () => {
    const Details = await loadComponent('calendar/CalendarAppointmentDetails.jsx');
    const { adminService } = await import('../src/services/admin.js');
    for (const [viewer, event] of [[user, own], [manager, appointment]]) {
      assert.equal(canEditCalendarAppointment(viewer, event), true);
      const props = {
        selectedAppointment: event,
        onEdit: () => adminService.getAppointmentWithRecord(event.id),
      };
      const html = renderToStaticMarkup(createElement(Details, props));
      assert.match(html, /編輯紀錄/);
      assert.match(html, /實收 \/ 預估收費/);
      const [button] = findElements(Details(props), element => element.type === 'button' && element.props.children === '編輯紀錄');
      const detail = button.props.onClick();
      const request = takeRequest(`admin/appointments-records/${event.id}/`);
      request.respond({ ...event, record: null });
      assert.equal((await detail).id, event.id);
    }
  });

  test('編輯收款方式使用帶 JWT 的單欄 PATCH', async () => {
    const { adminService } = await import('../src/services/admin.js');
    const form = getAppointmentEditForm(appointment);
    const fields = getAppointmentEditableFields(user, appointment);
    const payload = buildAppointmentPatch(form, { ...form, payment_method: 'CASH' }, fields);
    const pending = adminService.updateAppointmentWithRecord(appointment.id, payload);
    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.equal(request.config.method, 'patch');
    assert.equal(request.config.url, 'admin/appointments-records/73/');
    assert.equal(request.authorization, 'Bearer old-access');
    assert.deepEqual(JSON.parse(request.config.data), { payment_method: 'CASH' });
    request.respond({ ...appointment, payment_method: 'CASH' });
    assert.equal((await pending).payment_method, 'CASH');
  });

  test('公開預約端點與認證端點移除 Authorization，同路徑的管理寫入仍帶 JWT', async () => {
    const anonymous = [
      ['get', 'providers/'],
      ['get', '/api/providers/41/services/'],
      ['get', 'providers/41/month_availability/?month=2'],
      ['get', 'providers/41/available_slots/'],
      ['get', 'public/shops/18/booking-notice/'],
      ['post', 'appointments/'],
      ['post', 'auth/login/'],
      ['post', 'auth/refresh/'],
    ];
    const secured = [
      ['post', 'providers/'],
      ['put', 'providers/41/'],
      ['patch', 'providers/41/'],
      ['delete', 'providers/41/'],
      ['get', 'appointments/'],
      ['get', 'admin/booking-notice/'],
      ['put', 'admin/booking-notice/'],
      ['delete', 'admin/booking-notice/'],
    ];
    const done = [...anonymous, ...secured].map(([method, url]) => http({
      method, url, headers: { authorization: 'Bearer caller-token' },
    }));
    assert.equal(requests.length, done.length);
    requests.forEach((request, index) => {
      assert.equal(request.authorization, index < anonymous.length ? undefined : 'Bearer old-access', request.config.url);
      request.respond({});
    });
    await Promise.all(done);
  });

  test('登入密碼錯誤與公開請求的 401 不觸發刷新', async () => {
    for (const [method, url] of [['post', 'auth/login/'], ['get', 'providers/'], ['get', 'public/shops/18/booking-notice/']]) {
      const result = http({ method, url });
      requests.at(-1).reject(401, { detail: '驗證失敗' });
      await assert.rejects(result, error => error.response?.status === 401);
    }
    assert.equal(refreshRequests().length, 0);
    assert.equal(storage.get('refresh_token'), 'old-refresh');
  });

  test('併發 401 共用刷新，重試請求保留方法和資料', async () => {
    const pending = [
      http.get('admin/calendar/'),
      http.get('admin/stats/'),
      http.patch('providers/41/', { name: '測試' }),
    ];
    requests.slice().forEach(request => request.reject(401));
    await setImmediate();

    assert.equal(refreshRequests().length, 1);
    const [refresh] = refreshRequests();
    assert.equal(refresh.config.timeout, http.defaults.timeout);
    assert.equal(refresh.authorization, undefined);
    assert.deepEqual(JSON.parse(refresh.config.data), { refresh: 'old-refresh' });
    refresh.respond({ access: 'new-access', refresh: 'rotated-refresh' });
    await setImmediate();

    const retries = requests.slice(4);
    assert.equal(retries.length, pending.length);
    assert.equal(retries[2].config.method, 'patch');
    assert.deepEqual(JSON.parse(retries[2].config.data), { name: '測試' });
    retries.forEach(request => {
      assert.equal(request.authorization, 'Bearer new-access');
      request.respond({ ok: true });
    });
    assert.deepEqual(await Promise.all(pending), [{ ok: true }, { ok: true }, { ok: true }]);
    assert.equal(storage.get('refresh_token'), 'rotated-refresh');
    assert.equal(session.getSession().token, 'new-access');
  });

  test('刷新後晚到的舊 401 使用新 Token，重試再遇 401 也會停止', async () => {
    const first = http.get('admin/calendar/');
    const late = http.get('admin/stats/');
    const [original, old] = requests;
    original.reject(401);
    await setImmediate();
    refreshRequests()[0].respond({ access: 'new-access' });
    await setImmediate();
    requests.at(-1).respond({ ok: true });
    await first;

    old.reject(401);
    await setImmediate();
    const retry = requests.at(-1);
    assert.equal(retry.config.url, 'admin/stats/');
    assert.equal(retry.authorization, 'Bearer new-access');
    retry.reject(401);
    await assert.rejects(late, error => error.response?.status === 401);
    assert.equal(refreshRequests().length, 1);
  });

  test('登出後才收到的刷新成功回應不會重新登入', async () => {
    const pending = http.get('admin/calendar/');
    requests[0].reject(401);
    await setImmediate();
    const generation = session.getSession().generation;
    session.clearSession();
    assert.equal(session.getSession().generation, generation + 1);
    assert.ok(keys.every(key => !storage.has(key)));

    refreshRequests()[0].respond({ access: 'late-access', refresh: 'late-refresh' });
    await assert.rejects(pending, { code: 'ERR_CANCELED' });
    assert.ok(keys.every(key => !storage.has(key)));
    assert.deepEqual(session.getSession(), { user: null, token: null, generation: generation + 1 });
    assert.equal(requests.length, 2);
  });

  test('刷新回 403 清除憑證並通知登入狀態變更', async (t) => {
    const changes = [];
    t.after(session.subscribeSession(() => changes.push(session.getSession())));
    const pending = http.get('admin/calendar/');
    requests[0].reject(401);
    await setImmediate();
    refreshRequests()[0].reject(403);
    await assert.rejects(pending, error => error.response?.status === 403);
    assert.equal(refreshRequests().length, 1);
    assert.ok(keys.every(key => !storage.has(key)));
    assert.equal(changes.length, 1);
    assert.equal(changes[0].user, null);
    assert.equal(changes[0].token, null);
  });

  test('刷新逾時保留憑證，下次受保護請求仍可刷新', async () => {
    const pending = http.get('admin/calendar/');
    requests[0].reject(401);
    await setImmediate();
    refreshRequests()[0].timeout();
    await assert.rejects(pending, { code: 'ECONNABORTED' });
    assert.equal(storage.get('refresh_token'), 'old-refresh');
    assert.equal(session.getSession().token, 'old-access');

    const next = http.get('admin/stats/');
    requests.at(-1).reject(401);
    await setImmediate();
    assert.equal(refreshRequests().length, 2);
    refreshRequests()[1].respond({ access: 'new-access' });
    await setImmediate();
    assert.equal(requests.at(-1).authorization, 'Bearer new-access');
    requests.at(-1).respond({ ok: true });
    assert.deepEqual(await next, { ok: true });
  });
});
