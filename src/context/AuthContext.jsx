import { useSyncExternalStore } from 'react';
import { authService } from '../services/auth';
import { clearSession, getSession, startSession, subscribeSession } from '../utils/session';
import { AuthContext } from './authState';

export const AuthProvider = ({ children }) => {
  const { user, token } = useSyncExternalStore(subscribeSession, getSession);

  const login = async (username, password) => {
    const { generation } = getSession();
    const credentials = await authService.login(username, password);
    if (generation !== getSession().generation) throw new Error('登入工作階段已變更，請重新登入。');
    if (!credentials?.access || !credentials?.refresh || !credentials?.user) {
      throw new Error('登入回應缺少必要資料。');
    }

    startSession(credentials);
    return credentials.user;
  };

  const value = {
    user,
    token,
    shopId: user?.shop_id || null,
    isManager: user?.role === 'MANAGER',
    isAuthenticated: !!user && !!token,
    isLoading: false,
    login,
    logout: clearSession
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
