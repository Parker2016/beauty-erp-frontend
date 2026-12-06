import { useState, useEffect } from 'react';
import liff from '@line/liff';

const useMockLiff = import.meta.env.DEV && import.meta.env.VITE_LIFF_MOCK === 'true';
const liffId = import.meta.env.VITE_LIFF_ID?.trim() || '2010936171-7Xd34Q7R';
const validLiffId = /^\d+-[A-Za-z0-9_-]+$/.test(liffId);
const loginPendingKey = `booking:liff-login:${liffId}`;
const signedOutUser = { lineUid: '', lineDisplayName: '', email: '', isLoggedIn: false };
let initialization;

const initializeLiff = () => {
  if (!initialization) {
    initialization = Promise.resolve()
      .then(() => liff.init({ liffId }))
      .finally(() => { initialization = undefined; });
  }
  return initialization;
};

const hasPendingLogin = () => {
  try {
    return window.sessionStorage.getItem(loginPendingKey) === '1';
  } catch {
    return false;
  }
};

const setPendingLogin = (pending) => {
  try {
    if (pending) window.sessionStorage.setItem(loginPendingKey, '1');
    else window.sessionStorage.removeItem(loginPendingKey);
    return true;
  } catch {
    return false;
  }
};

const getLoginReturn = () => {
  const query = new URL(window.location.href).searchParams;
  const error = query.get('error');
  return { error, returned: Boolean(error || (query.has('code') && query.has('state'))) };
};

const loginNotCompleted = 'LINE 登入已取消或尚未完成，請重試 LINE 登入。';

export const useLiffAuth = () => {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(() => useMockLiff ? {
    attempt: 0,
    user: {
      lineUid: 'local_test_uid_999',
      lineDisplayName: '小美',
      email: 'test@example.com',
      isLoggedIn: true
    }
  } : null);

  useEffect(() => {
    if (useMockLiff || !validLiffId) return;
    let active = true;

    const initLiff = async () => {
      const loginReturn = getLoginReturn();
      let phase = 'init';
      try {
        await initializeLiff();
        if (!active) return;

        if (!liff.isLoggedIn()) {
          if (liff.isInClient()) {
            setResult({ attempt, error: '尚未在 LINE 內完成授權。請重試，或關閉此頁後從 LINE 重新開啟。' });
            return;
          }
          if (!attempt && (loginReturn.returned || hasPendingLogin())) {
            setResult({ attempt, error: loginNotCompleted });
            return;
          }
          phase = 'login';
          const persisted = setPendingLogin(true);
          if (persisted || attempt) liff.login();
          setResult({ attempt, error: '尚未完成 LINE 登入。若未跳轉，請按下重試。' });
          return;
        }

        setPendingLogin(false);
        phase = 'profile';
        const profile = await liff.getProfile();
        if (!active) return;

        const lineUid = profile?.userId?.trim();
        if (!lineUid) {
          setResult({ attempt, error: '無法取得 LINE 使用者身分。請重試，或重新整理頁面再登入。' });
          return;
        }

        setResult({
          attempt,
          user: {
            lineUid,
            lineDisplayName: profile.displayName || '',
            email: liff.getDecodedIDToken()?.email || '',
            isLoggedIn: true
          }
        });
      } catch (error) {
        if (active) {
          console.error('LINE LIFF 初始化或登入失敗:', error);
          const message = loginReturn.error === 'access_denied' ? loginNotCompleted
            : phase === 'profile' ? '無法讀取 LINE 個人資料，請重試。'
            : phase === 'login' ? '無法開啟 LINE 登入頁面，請重試。'
            : 'LINE 初始化失敗，請重試或重新整理頁面。';
          setResult({ attempt, error: message });
        }
      }
    };

    initLiff();
    return () => { active = false; };
  }, [attempt]);

  const configurationError = !useMockLiff && !validLiffId ? 'LINE LIFF ID 設定格式錯誤，請聯絡店家。' : null;
  const currentResult = result?.attempt === attempt ? result : null;
  const retryLiff = () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('error') || (url.searchParams.has('code') && url.searchParams.has('state'))) {
      // 舊的 OAuth 回傳參數不能重複交給 SDK，重返原路徑重新登入。
      ['error', 'error_description', 'error_uri', 'code', 'state'].forEach(key => url.searchParams.delete(key));
      setPendingLogin(false);
      window.location.replace(url.href);
      return;
    }
    setAttempt(previous => previous + 1);
  };

  return {
    liffUser: currentResult?.user ?? signedOutUser,
    isLiffLoading: !configurationError && currentResult === null,
    liffError: configurationError || currentResult?.error,
    retryLiff
  };
};
