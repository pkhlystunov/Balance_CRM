/**
 * Модуль авторизации и проверки ролей.
 * Оптимизирован: сессия кэшируется, чтобы избежать повторных запросов.
 */
import { supabase } from './supabase.js';

// Кэш сессии (живёт до окончания вкладки)
let cachedSession = null;
let cachedSessionExpiry = 0;
const SESSION_CACHE_TTL = 60000; // 1 минута

/**
 * Получить сессию с кэшированием.
 */
async function getSession() {
    const now = Date.now();
    
    // Если кэш ещё валиден — возвращаем его
    if (cachedSession && now < cachedSessionExpiry) {
        return cachedSession;
    }
    
    // Иначе запрашиваем свежую
    const { data, error } = await supabase.auth.getSession();
    
    if (error) {
        console.error('Ошибка получения сессии:', error);
        return null;
    }
    
    // Сохраняем в кэш на 1 минуту
    cachedSession = data.session;
    cachedSessionExpiry = now + SESSION_CACHE_TTL;
    
    return cachedSession;
}

/**
 * Сброс кэша (вызывать после logout).
 */
export function clearSessionCache() {
    cachedSession = null;
    cachedSessionExpiry = 0;
}

/**
 * Проверка авторизации (любая роль).
 * Возвращает сессию или null + редирект на login.
 */
export async function requireAuth() {
    const session = await getSession();
    
    if (!session) {
        window.location.href = 'index.html';
        return null;
    }
    
    return session;
}

/**
 * Проверка конкретных ролей.
 * Возвращает сессию или null + редирект.
 */
export async function requireRoles(allowedRoles) {
    const session = await getSession();
    
    if (!session) {
        window.location.href = 'index.html';
        return null;
    }
    
    const role = await getCurrentRole();
    
    if (!allowedRoles.includes(role)) {
        console.warn(`Доступ запрещён. Роль: ${role}, разрешены: ${allowedRoles.join(', ')}`);
        window.location.href = 'dashboard.html';
        return null;
    }
    
    return session;
}

/**
 * Получить текущую роль пользователя.
 * Сначала из localStorage, потом из БД.
 */
export async function getCurrentRole() {
    let role = localStorage.getItem('user_role');
    
    if (!role) {
        const session = await getSession();
        if (session) {
            const { data: profile } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', session.user.id)
                .single();
            
            if (profile) {
                role = profile.role;
                localStorage.setItem('user_role', role);
            }
        }
    }
    
    return role || 'user';
}

/**
 * Получить имя текущего пользователя.
 */
export function getCurrentUserName() {
    return localStorage.getItem('user_name') || 'Пользователь';
}

/**
 * Выход из системы.
 */
export async function logout() {
    await supabase.auth.signOut();
    clearSessionCache();
    localStorage.removeItem('user_name');
    localStorage.removeItem('user_role');
    window.location.href = 'index.html';
}
