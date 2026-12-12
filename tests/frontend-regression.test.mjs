import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { getDashboardDateRange, getDashboardPeriodMetrics } from '../src/utils/adminDashboard.js';
import { getAdminPermissions, getAppointmentEditableFields, getShiftPermissions } from '../src/utils/adminPermissions.js';
import { buildAppointmentPatch, getAppointmentEditForm } from '../src/utils/appointmentEdit.js';
import { buildAppointmentReply } from '../src/utils/appointmentReply.js';
import { APPOINTMENT_STATUSES, getAppointmentStatus, isAppointmentStatus } from '../src/utils/appointmentStatus.js';
import { groupServiceItems, toggleBookingService } from '../src/utils/bookingServices.js';
import { getApiErrorMessage } from '../src/utils/error.js';
import {
  buildServiceReorderItems, getServiceCategoryLabel, getServiceMoveBounds, getServiceSections, startServiceReorder,
} from '../src/utils/serviceOrdering.js';
import {
  addCalendarMonths, formatDateKey, formatTaipeiTime, getCalendarWeek,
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

test('總營收卡片註明只計已確認預約，區間總筆數在另一張卡片呈現', async () => {
  const view = await readFile(new URL('../src/components/AdminCalendarView.jsx', import.meta.url), 'utf8');
  const revenueCard = view.match(/>總營收<\/h3>([\s\S]*?)<\/div>/)?.[1] ?? '';
  const countsCard = view.match(/>區間總預約<\/h3>([\s\S]*?)<\/div>/)?.[1] ?? '';
  assert.match(revenueCard, /\{totalRevenue\}/);
  assert.match(revenueCard, /僅計入已確認預約/);
  assert.doesNotMatch(revenueCard, /counts\./);
  assert.match(countsCard, /\{counts\.total\} 筆/);
  assert.doesNotMatch(countsCard, /僅計入已確認預約/);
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

  const startAppointmentManagement = async (testContext, viewer = user) => {
    const { createAppointmentManagement } = await import('../src/utils/appointmentManagement.js');
    session.startSession({ user: viewer, access: 'list-access', refresh: 'list-refresh' });
    const management = createAppointmentManagement(viewer, session.getSession().generation);
    testContext.after(management.start());
    return management;
  };

  const takeRequest = (url = paginatedPath) => {
    const request = requests.shift();
    assert.equal(request?.config.url, url);
    return request;
  };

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
    const management = await startAppointmentManagement(t, manager);
    takeRequest().respond(appointmentPage());
    const providers = takeRequest(providerOptionsPath);
    assert.equal(providers.authorization, 'Bearer list-access');
    providers.respond([{ id: 41, name: '小安' }]);
    await setImmediate();
    assert.equal(management.getSnapshot().canManageShop, true);
    assert.deepEqual(management.getSnapshot().providers, [{ id: 41, name: '小安' }]);

    for (const [field, value] of Object.entries({
      providerId: '41', status: 'PENDING', startDate: '2026-12-01', endDate: '2026-12-12',
    })) {
      const filter = management.setFilter(field, value);
      takeRequest().respond(appointmentPage());
      await filter;
    }
    const moved = management.goToPage(3);
    const thirdPage = takeRequest();
    const expected = {
      provider_id: '41', status: 'PENDING', start_date: '2026-12-01', end_date: '2026-12-12',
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

    const editor = await readFile(new URL('../src/components/AppointmentWithRecordEditor.jsx', import.meta.url), 'utf8');
    assert.match(editor, /<AppointmentEditModal[\s\S]*?onRefresh=\{refreshData\}/);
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
      const pending = adminService.getDashboardData(startDate, endDate, provider);
      assert.equal(requests.length, 2);
      const [calendar, stats] = requests.splice(0);
      assert.equal(calendar.config.url, 'admin/calendar/');
      assert.equal(stats.config.url, 'admin/stats/');
      assert.deepEqual(calendar.config.params, expected);
      assert.deepEqual(stats.config.params, expected);
      assert.equal(calendar.authorization, 'Bearer old-access');
      assert.equal(stats.authorization, 'Bearer old-access');
      const statsData = { period: { start_date: startDate, end_date: endDate } };
      stats.respond(statsData);
      calendar.respond([]);
      assert.deepEqual(await pending, [[], statsData]);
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
    for (const [method, url] of [['post', 'auth/login/'], ['get', 'providers/']]) {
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
