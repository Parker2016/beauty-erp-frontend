import axios from 'axios';
import { clearSession, getAccessToken, getRefreshToken, getSession, updateSessionTokens } from './session.js';

const http = axios.create({
    baseURL: import.meta.env?.VITE_API_URL,
    timeout: 10000,
    headers: {
        'Content-Type': 'application/json',
    }
});

const getRequestKind = ({ method, url }) => {
    const pathname = new URL(url, 'http://localhost').pathname;
    const endpoint = pathname.replace(/^\/(?:api\/)?/, '').replace(/\/$/, '');

    if (method === 'post' && (endpoint === 'auth/login' || endpoint === 'auth/refresh')) return 'auth';
    if (method === 'post' && endpoint === 'appointments') return 'public';
    if (method === 'get' && /^public\/shops\/\d+\/booking-notice$/.test(endpoint)) return 'public';
    if (method === 'get' && /^providers(?:\/\d+(?:\/(?:services|month_availability|available_slots))?)?$/.test(endpoint)) {
        return 'public';
    }
    return 'protected';
};

let refreshInFlight = null;

const assertCurrentSession = (generation) => {
    if (generation !== getSession().generation) {
        throw new axios.CanceledError('登入工作階段已變更。');
    }
};

const refreshAccessToken = (generation) => {
    if (refreshInFlight?.generation === generation) return refreshInFlight.promise;

    const refreshToken = getRefreshToken();
    if (!refreshToken) {
        clearSession();
        throw new Error('登入工作階段已過期，請重新登入。');
    }

    const promise = http.post('auth/refresh/', { refresh: refreshToken })
        .then(data => {
            assertCurrentSession(generation);
            if (typeof data?.access !== 'string' || !data.access) {
                throw new Error('刷新回應缺少 Access Token。');
            }
            updateSessionTokens(data);
        })
        .catch(error => {
            const status = error.response?.status;
            if (generation === getSession().generation && (status === 401 || status === 403)) {
                clearSession();
            }
            throw error;
        })
        .finally(() => {
            if (refreshInFlight?.promise === promise) refreshInFlight = null;
        });
    refreshInFlight = { generation, promise };
    return promise;
};

http.interceptors.request.use(config => {
    config.headers.delete('Authorization');
    if (getRequestKind(config) !== 'protected') {
        delete config.sessionGeneration;
        return config;
    }

    const { generation } = getSession();
    if (config.sessionGeneration !== undefined) assertCurrentSession(config.sessionGeneration);
    config.sessionGeneration = generation;

    const token = getAccessToken();
    if (token) config.headers.set('Authorization', 'Bearer ' + token);
    return config;
}, error => { throw error; }, { synchronous: true });

http.interceptors.response.use(
    response => response.data,
    async error => {
        const request = error.config;
        if (error.response?.status !== 401 || request?.sessionGeneration === undefined || request._retry) throw error;

        const { sessionGeneration } = request;
        assertCurrentSession(sessionGeneration);
        const latestToken = getAccessToken();

        // 若別的請求已刷新，就直接用最新的 Access Token 重試。
        if (!latestToken || request.headers.get('Authorization') === 'Bearer ' + latestToken) {
            await refreshAccessToken(sessionGeneration);
        }

        assertCurrentSession(sessionGeneration);
        return http({ ...request, _retry: true });
    }
);

export default http;
