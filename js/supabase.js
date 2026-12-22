/**
 * Клиент Supabase с отключением зависающего Web Locks API.
 * Решает проблему 10-секундной задержки при загрузке.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Заглушка вместо зависающего navigator.locks
const noOpLock = async (name, acquireTimeout, fn) => {
    return await fn();
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        lock: noOpLock,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});
