import axios from 'axios';

const instance = axios.create({
    baseURL: '/api',
    timeout: 30000,
});

instance.interceptors.request.use((config) => {
    const token = localStorage.getItem('erp_token');
    const companyId = localStorage.getItem('erp_company_id');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (companyId) config.headers['X-Company-Id'] = companyId;
    return config;
});

// Every response is unwrapped to the API envelope's `data` payload, so the helpers below are
// typed as returning the payload directly instead of an AxiosResponse.
instance.interceptors.response.use(
    (response) => response.data?.data ?? response.data,
    (error) => {
        if (error.response?.status === 401) {
            localStorage.removeItem('erp_token');
            localStorage.removeItem('erp_user');
            if (!location.pathname.includes('/login')) location.href = '/login';
        }
        const message = error.response?.data?.message || error.message || 'The request could not be completed';
        return Promise.reject(new Error(message));
    },
);

type Get = <T = any>(url: string, config?: any) => Promise<T>;
type Send = <T = any>(url: string, body?: any, config?: any) => Promise<T>;

export const api = {
    get: ((url: string, config?: any) => instance.get(url, config)) as Get,
    post: ((url: string, body?: any, config?: any) => instance.post(url, body, config)) as Send,
    patch: ((url: string, body?: any, config?: any) => instance.patch(url, body, config)) as Send,
    put: ((url: string, body?: any, config?: any) => instance.put(url, body, config)) as Send,
    delete: ((url: string, config?: any) => instance.delete(url, config)) as Get,
};
