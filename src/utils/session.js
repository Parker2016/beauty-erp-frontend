const ACCESS_TOKEN = 'access_token';
const REFRESH_TOKEN = 'refresh_token';
const USER_PROFILE = 'user_profile';

export const getAccessToken = () => localStorage.getItem(ACCESS_TOKEN);
export const getRefreshToken = () => localStorage.getItem(REFRESH_TOKEN);

const clearStorage = () => {
  localStorage.removeItem(ACCESS_TOKEN);
  localStorage.removeItem(REFRESH_TOKEN);
  localStorage.removeItem(USER_PROFILE);
};

const restoreSession = () => {
  const token = getAccessToken();
  const profile = localStorage.getItem(USER_PROFILE);

  if (token && profile) {
    try {
      const user = JSON.parse(profile);
      if (user && typeof user === 'object' && !Array.isArray(user)) return { user, token, generation: 0 };
    } catch {
      console.error('本地使用者資料格式錯誤，已自動清除。');
    }
  }

  clearStorage();
  return { user: null, token: null, generation: 0 };
};

let session = restoreSession();
const listeners = new Set();

export const getSession = () => session;

export const subscribeSession = (listener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const notifySessionChange = () => {
  listeners.forEach(listener => listener());
};

export const startSession = ({ user, access, refresh }) => {
  localStorage.setItem(ACCESS_TOKEN, access);
  localStorage.setItem(REFRESH_TOKEN, refresh);
  localStorage.setItem(USER_PROFILE, JSON.stringify(user));
  session = { user, token: access, generation: session.generation + 1 };
  notifySessionChange();
};

export const updateSessionTokens = ({ access, refresh }) => {
  localStorage.setItem(ACCESS_TOKEN, access);
  if (refresh) localStorage.setItem(REFRESH_TOKEN, refresh);
  session = { ...session, token: access };
  notifySessionChange();
};

export const clearSession = () => {
  session = { user: null, token: null, generation: session.generation + 1 };
  clearStorage();
  notifySessionChange();
};
