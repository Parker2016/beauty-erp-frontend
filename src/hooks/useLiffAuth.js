import { useState, useEffect } from 'react';
import liff from '@line/liff';

const useMockLiff = import.meta.env.DEV && import.meta.env.VITE_LIFF_MOCK === 'true';
const signedOutUser = { lineUid: '', lineDisplayName: '', email: '', isLoggedIn: false };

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
    if (useMockLiff) return;
    let active = true;

    const initLiff = async () => {
      try {
        await liff.init({ liffId: '2010936171-7Xd34Q7R' });
        if (!active) return;

        if (!liff.isLoggedIn()) {
          if (!liff.isInClient()) liff.login();
          setResult({ attempt, error: '尚未完成 LINE 登入。請重試，或重新整理頁面再登入。' });
          return;
        }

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
          setResult({ attempt, error: '無法連接 LINE。請重試，或重新整理頁面再登入。' });
        }
      }
    };

    initLiff();
    return () => { active = false; };
  }, [attempt]);

  const currentResult = result?.attempt === attempt ? result : null;
  return {
    liffUser: currentResult?.user ?? signedOutUser,
    isLiffLoading: currentResult === null,
    liffError: currentResult?.error,
    retryLiff: () => setAttempt(previous => previous + 1)
  };
};
