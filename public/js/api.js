/**
 * API Utility — Centralized fetch wrapper with JWT auth
 */
const API_BASE = '/api';

class Api {
    static getToken() { return localStorage.getItem('token'); }
    static setToken(token) { localStorage.setItem('token', token); }
    static removeToken() { localStorage.removeItem('token'); localStorage.removeItem('user'); }
    static getUser() { const u = localStorage.getItem('user'); return u ? JSON.parse(u) : null; }
    static setUser(user) { localStorage.setItem('user', JSON.stringify(user)); }
    static isLoggedIn() { return !!this.getToken(); }
    static logout() { this.removeToken(); window.location.href = '/login.html'; }

    static async request(endpoint, options = {}) {
        const url = `${API_BASE}${endpoint}`;
        const headers = { ...(options.headers || {}) };
        if (options.body && !(options.body instanceof FormData)) {
            headers['Content-Type'] = 'application/json';
        }
        const token = this.getToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
            const response = await fetch(url, { ...options, headers });
            if (response.status === 401) { this.removeToken(); window.location.href = '/login.html'; return; }
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Something went wrong');
            return data;
        } catch (err) {
            if (err.message === 'Failed to fetch') throw new Error('Unable to connect to server.');
            throw err;
        }
    }

    static get(endpoint) { return this.request(endpoint, { method: 'GET' }); }
    static post(endpoint, body) {
        const opts = { method: 'POST' };
        opts.body = body instanceof FormData ? body : JSON.stringify(body);
        return this.request(endpoint, opts);
    }
    static put(endpoint, body) { return this.request(endpoint, { method: 'PUT', body: JSON.stringify(body) }); }
    static delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
}
