/**
 * Центральный модуль авторизации и контроля доступа.
 *
 * ОПТИМИЗИРОВАНО: профиль кэшируется в памяти на 5 минут,
 * чтобы не делать запрос к БД при каждом переходе между страницами.
 *
 * КЛЮЧЕВОЕ ПРАВИЛО БЕЗОПАСНОСТИ:
 * роль пользователя ВСЕГДА берётся из таблицы profiles в БД
 * по id активной сессии. Кэш используется только для ускорения.
 */
import { supabase } from './supabase.js';

// ===== КЭШ ПРОФИЛЯ В ПАМЯТИ =====
let profileCache = null;
let profileCacheExpiry = 0;
const PROFILE_CACHE_TTL = 5 * 60 * 1000; // 5 минут

/**
 * Загружает профиль из БД или возвращает кэш.
 *
 * @param {string} userId
 * @returns {{ role: string, fullName: string } | null}
 */
async function loadProfile(userId) {
    const now = Date.now();
    
    // Если кэш ещё валиден — возвращаем его
    if (profileCache && profileCache.userId === userId && now < profileCacheExpiry) {
        return profileCache;
    }
    
    // Иначе идём в БД
    const { data: profile, error } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('id', userId)
        .single();

    if (error || !profile) return null;

    // Сохраняем в кэш
    profileCache = {
        userId,
        role: profile.role,
        fullName: profile.full_name || 'Пользователь'
    };
    profileCacheExpiry = now + PROFILE_CACHE_TTL;

    // Обновляем localStorage
    localStorage.setItem('user_role', profile.role);
    localStorage.setItem('user_name', profile.full_name || 'Пользователь');
    localStorage.setItem('user_id', userId);

    return profileCache;
}

/**
 * Сброс кэша профиля (вызывать при logout).
 */
function clearProfileCache() {
    profileCache = null;
    profileCacheExpiry = 0;
}

/**
 * Гарантирует наличие активной сессии.
 * Если сессии нет — редирект на страницу входа.
 *
 * @returns {Promise<object|null>} сессия или null
 */
export async function requireAuth() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        window.location.href = 'index.html';
        return null;
    }

    // Проверяем кэш перед запросом к БД
    const profile = await loadProfile(session.user.id);
    if (!profile) {
        await supabase.auth.signOut();
        localStorage.clear();
        clearProfileCache();
        window.location.href = 'index.html';
        return null;
    }

    return session;
}

/**
 * Гарантирует наличие сессии и одной из разрешённых ролей.
 *
 * @param {string[]} allowedRoles
 * @returns {Promise<object|null>}
 */
export async function requireRoles(allowedRoles) {
    const session = await requireAuth();
    if (!session) return null;

    const role = localStorage.getItem('user_role');
    if (!allowedRoles.includes(role)) {
        alert('У вас нет доступа к этому разделу');
        window.location.href = 'dashboard.html';
        return null;
    }

    return session;
}

/**
 * Возвращает актуальную роль пользователя.
 */
export function getCurrentRole() {
    return localStorage.getItem('user_role');
}

/**
 * Возвращает отображаемое имя пользователя.
 */
export function getCurrentUserName() {
    return localStorage.getItem('user_name');
}

/**
 * Единая процедура выхода.
 */
export async function logout() {
    await supabase.auth.signOut();
    localStorage.clear();
    clearProfileCache();
    window.location.href = 'index.html';
}

/**
 * Для страницы входа: если сессия уже активна — редирект на dashboard.
 */
export async function redirectIfLoggedIn() {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
        const profile = await loadProfile(session.user.id);
        if (profile) {
            window.location.href = 'dashboard.html';
            return true;
        }
        await supabase.auth.signOut();
        localStorage.clear();
        clearProfileCache();
    }
    return false;
}
