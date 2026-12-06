const collectMessages = (data) => {
  if (typeof data === 'string') {
    const message = data.trim();
    return message && !message.startsWith('<') ? [message] : [];
  }
  if (Array.isArray(data)) return data.flatMap(collectMessages);
  if (!data || typeof data !== 'object') return [];

  const { error, detail, non_field_errors, ...fields } = data;
  for (const value of [error, detail, non_field_errors]) {
    const messages = collectMessages(value);
    if (messages.length) return messages;
  }
  return Object.values(fields).flatMap(collectMessages);
};

export const getApiErrorMessage = (error, fallback) => {
  if (!error?.response && (error?.request || error?.code === 'ERR_NETWORK')) {
    return '網路連線異常，請確認網路後再試。';
  }
  return [...new Set(collectMessages(error?.response?.data))].join('、') || fallback;
};
