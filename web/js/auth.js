/* ============================================
   Authentication Module — localStorage-based
   ============================================ */

const AUTH_KEY = 'soc_users';
const SESSION_KEY = 'soc_session';

function getUsers() {
    try {
        return JSON.parse(localStorage.getItem(AUTH_KEY)) || [];
    } catch { return []; }
}

function saveUsers(users) {
    localStorage.setItem(AUTH_KEY, JSON.stringify(users));
}

async function hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function getSession() {
    try {
        return JSON.parse(sessionStorage.getItem(SESSION_KEY));
    } catch { return null; }
}

function setSession(session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
}

async function authenticate(username, password) {
    const users = getUsers();
    const hash = await hashPassword(password);
    const user = users.find(u => u.username === username && u.passwordHash === hash);
    if (user) {
        user.lastLogin = new Date().toISOString();
        saveUsers(users);
        const session = { username: user.username, role: user.role, authenticated: true };
        setSession(session);
        return session;
    }
    return null;
}

async function createUser(username, password, role = 'analyst') {
    const users = getUsers();
    if (users.some(u => u.username === username)) {
        return { success: false, error: 'Username already exists' };
    }
    const hash = await hashPassword(password);
    users.push({
        id: Date.now(),
        username,
        passwordHash: hash,
        role,
        createdAt: new Date().toISOString(),
        lastLogin: null
    });
    saveUsers(users);
    return { success: true };
}

function hasAnyUsers() {
    return getUsers().length > 0;
}

function isAuthenticated() {
    const session = getSession();
    return session && session.authenticated;
}
