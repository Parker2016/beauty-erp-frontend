import { adminService } from '../services/admin.js';
import { APPOINTMENT_CONFIRMATION_KEY, APPOINTMENT_REPLY_VARIABLES } from './appointmentReply.js';
import { getSession, subscribeSession } from './session.js';

const getScopeKey = ({ token, user, generation }) => (
  token && user?.shop_id ? [generation, user.id, user.shop_id].join(':') : null
);

const emptySnapshot = (scopeKey) => ({
  scopeKey, templates: [], isLoading: false, error: null, pendingKey: null,
});

const hasText = (value) => typeof value === 'string' && Boolean(value.trim()) && !value.includes('\0');
const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const isTimestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

const hasValidVariables = ({ template_key, variables }) => {
  if (!isObject(variables)) return false;
  const entries = Object.entries(variables);
  return entries.every(([key, label]) => Object.hasOwn(APPOINTMENT_REPLY_VARIABLES, key) && hasText(label))
    && (template_key !== APPOINTMENT_CONFIRMATION_KEY || entries.length === Object.keys(APPOINTMENT_REPLY_VARIABLES).length);
};

const isTemplate = (item) => (
  isObject(item) && hasText(item.template_key) && hasText(item.label)
  && hasText(item.content) && hasText(item.default_content)
  && typeof item.is_customized === 'boolean'
  && (item.is_customized ? isTimestamp(item.updated_at) : item.updated_at === null)
  && Number.isSafeInteger(item.max_length) && item.max_length > 0
  && hasValidVariables(item)
);

const validateList = (data, shopId) => {
  if (data?.shop_id !== shopId || !Array.isArray(data.templates) || !data.templates.length
      || !data.templates.every(isTemplate)
      || new Set(data.templates.map(item => item.template_key)).size !== data.templates.length) {
    throw new Error('回覆範本清單格式錯誤。');
  }
  return data.templates;
};

let snapshot = emptySnapshot(getScopeKey(getSession()));
let readInFlight = null;
const listeners = new Set();

const publish = (changes) => {
  snapshot = { ...snapshot, ...changes };
  listeners.forEach(listener => listener());
};

const cancelRead = () => {
  const read = readInFlight;
  readInFlight = null;
  read?.controller.abort();
};

subscribeSession(() => {
  const scopeKey = getScopeKey(getSession());
  if (scopeKey === snapshot.scopeKey) return;
  cancelRead();
  publish(emptySnapshot(scopeKey));
});

const reload = () => {
  if (!snapshot.scopeKey) return Promise.resolve();
  if (readInFlight) return readInFlight.promise;

  const shopId = getSession().user.shop_id;
  const read = { controller: new AbortController() };
  read.promise = adminService.getReplyTemplates(read.controller.signal).then(data => {
    if (readInFlight !== read) return;
    const templates = validateList(data, shopId);
    publish({ templates, error: null, isLoading: false });
  }).catch(error => {
    if (readInFlight === read) publish({ error, isLoading: false });
  }).finally(() => {
    if (readInFlight === read) readInFlight = null;
  });

  readInFlight = read;
  publish({ isLoading: true });
  return read.promise;
};

const mutate = async (scopeKey, templateKey, write) => {
  const { user } = getSession();
  const original = snapshot.templates.find(item => item.template_key === templateKey);
  if (!scopeKey || !original || snapshot.scopeKey !== scopeKey || snapshot.pendingKey || user?.role !== 'MANAGER') {
    return false;
  }

  publish({ pendingKey: templateKey });
  try {
    const changes = await write(user.shop_id, original);
    if (snapshot.scopeKey !== scopeKey) return false;

    cancelRead();
    const templates = snapshot.templates.map(item =>
      item.template_key === templateKey ? { ...item, ...changes } : item,
    );
    if (!templates.some(item => item.template_key === templateKey)) templates.push({ ...original, ...changes });
    publish({ templates, error: null, isLoading: false });
    return true;
  } catch (error) {
    if (snapshot.scopeKey !== scopeKey) return false;
    throw error;
  } finally {
    if (snapshot.scopeKey === scopeKey) publish({ pendingKey: null });
  }
};

export const replyTemplates = {
  subscribe: (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot: () => snapshot,
  reload,
  save: (scopeKey, templateKey, content) => mutate(scopeKey, templateKey, async (shopId) => {
    const saved = await adminService.saveReplyTemplate(templateKey, content);
    if (saved?.shop_id !== shopId || saved.template_key !== templateKey
        || saved.is_customized !== true || !hasText(saved.content) || !isTimestamp(saved.updated_at)) {
      throw new Error('儲存回應格式錯誤。');
    }
    return { content: saved.content, is_customized: true, updated_at: saved.updated_at };
  }),
  reset: async (scopeKey, templateKey) => {
    const success = await mutate(scopeKey, templateKey, async (_, template) => {
      await adminService.resetReplyTemplate(templateKey);
      return { content: template.default_content, is_customized: false, updated_at: null };
    });
    if (success && snapshot.scopeKey === scopeKey) void reload();
    return success;
  },
};
