import defaultBookingNotice from '../data/booking_notice_v1.json' with { type: 'json' };

export { defaultBookingNotice };

export const bookingNoticeLimits = {
  max_length: 2000,
  max_title_length: 40,
  max_sections: 6,
  max_blocks: 8,
  max_list_items: 8,
};

export const bookingNoticeStyles = {
  strong: '粗體',
  alert: '紅字粗體',
  underline: '加底線',
  warning: '紅字提醒',
  muted: '灰字',
  muted_strong: '灰字粗體',
};

const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
// Match Python's whitespace and splitlines rules for the server's text validation.
// eslint-disable-next-line no-control-regex
const blankText = /^[\p{White_Space}\u001c-\u001f]*$/u;
// eslint-disable-next-line no-control-regex
const lineBreak = /[\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u;

export function validateBookingNotice(value, limits = bookingNoticeLimits) {
  const errors = {};
  let count = 0;

  const object = (input, keys, path) => {
    if (!isObject(input)) {
      errors[path] = '請輸入有效的內容。';
      return null;
    }
    for (const key of Object.keys(input)) {
      if (!keys.includes(key)) errors[path + '.' + key] = '此欄位不可寫入。';
    }
    return input;
  };

  const list = (input, max, path, visit) => {
    if (!Array.isArray(input) || input.length < 1 || input.length > max) {
      errors[path] = max === Infinity ? '請至少加入一段文字。' : `請保留 1 至 ${max} 項。`;
      return [];
    }
    return input.map((item, index) => visit(item, path + '.' + index));
  };

  const text = (input, path, isTitle = false) => {
    if (typeof input !== 'string') {
      errors[path] = '請輸入文字。';
      return '';
    }
    const normalized = input.replace(/\r\n?/g, '\n');
    const length = [...normalized].length;
    count += length;
    if (blankText.test(normalized)) errors[path] = '請輸入文字。';
    else if (normalized.includes('\0') || /[\uD800-\uDFFF]/u.test(normalized)) errors[path] = '文字含有無效字元。';
    else if (isTitle && lineBreak.test(normalized)) errors[path] = '標題只能有一行。';
    else if (isTitle && length > limits.max_title_length) errors[path] = `標題最多 ${limits.max_title_length} 字。`;
    return normalized;
  };

  const segments = (input, path) => list(input, Infinity, path, (value, key) => {
    const segment = object(value, ['text', 'style'], key);
    if (!segment) return null;
    const normalized = { text: text(segment.text, key + '.text') };
    if (Object.hasOwn(segment, 'style')) {
      if (typeof segment.style !== 'string' || !Object.hasOwn(bookingNoticeStyles, segment.style)) {
        errors[key + '.style'] = '未知的文字樣式。';
      }
      normalized.style = segment.style;
    }
    return normalized;
  });

  const block = (value, path) => {
    const keys = value?.type === 'list' ? ['type', 'items'] : ['type', 'segments'];
    const input = object(value, keys, path);
    if (!input) return null;
    if (input.type === 'list') {
      return { type: 'list', items: list(input.items, limits.max_list_items, path + '.items', segments) };
    }
    if (input.type !== 'paragraph' && input.type !== 'callout') errors[path + '.type'] = '未知的區塊類型。';
    return { type: input.type, segments: segments(input.segments, path + '.segments') };
  };

  const section = (value, path) => {
    const input = object(value, ['title', 'tone', 'blocks'], path);
    if (!input) return null;
    if (input.tone !== 'accent' && input.tone !== 'neutral') errors[path + '.tone'] = '未知的卡片樣式。';
    return {
      title: text(input.title, path + '.title', true),
      tone: input.tone,
      blocks: list(input.blocks, limits.max_blocks, path + '.blocks', block),
    };
  };

  const input = object(value, ['title', 'sections'], 'content');
  const content = input && {
    title: text(input.title, 'content.title', true),
    sections: list(input.sections, limits.max_sections, 'content.sections', section),
  };
  if (count > limits.max_length) errors.content = `注意事項最多 ${limits.max_length} 字。`;
  return { content, count, errors };
}

export function readAdminBookingNotice(data) {
  const limits = data?.limits;
  if (!isObject(limits) || !Object.keys(bookingNoticeLimits).every(key => Number.isSafeInteger(limits[key]) && limits[key] > 0)
    || typeof data.is_customized !== 'boolean' || (data.updated_at !== null && typeof data.updated_at !== 'string')
    || Object.keys(validateBookingNotice(data.content, limits).errors).length
    || Object.keys(validateBookingNotice(data.default_content, limits).errors).length) {
    throw new Error('預約注意事項格式錯誤。');
  }
  return data;
}

export function getBookingNoticeFieldErrors(data, path = '', fields = {}) {
  if (typeof data === 'string') {
    if (path) fields[path] = fields[path] ? fields[path] + '、' + data : data;
  } else if (Array.isArray(data) && data.every(message => typeof message === 'string')) {
    for (const message of data) getBookingNoticeFieldErrors(message, path, fields);
  } else if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      const nextPath = key === 'non_field_errors' ? path : [path, key].filter(Boolean).join('.');
      getBookingNoticeFieldErrors(value, nextPath, fields);
    }
  }
  return fields;
}
