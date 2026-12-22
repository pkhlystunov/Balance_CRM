/**
 * Клиент Supabase с отключением Web Locks и retry при сетевых ошибках.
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

// ===== RETRY-ЛОГИКА ДЛЯ СЕТЕВЫХ ОШИБОК =====
const originalFetch = window.fetch;
let retryCount = 0;
const MAX_RETRIES = 3;

window.fetch = async function(...args) {
    let lastError;
    
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await originalFetch.apply(this, args);
            retryCount = 0; // Сброс счётчика при успехе
            return response;
        } catch (error) {
            lastError = error;
            const isQuicError = error.message?.includes('QUIC') || 
                                error.message?.includes('Failed to fetch') ||
                                error.message?.includes('NetworkError');
            
            if (isQuicError && attempt < MAX_RETRIES) {
                console.warn(`⚠️ Сетевая ошибка (попытка ${attempt}/${MAX_RETRIES}): ${error.message}`);
                console.warn('🔄 Повторный запрос через 1.5 секунды...');
                
                // Ждём перед повтором (увеличиваем задержку с каждой попыткой)
                await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
                continue;
            }
            
            // Если не сетевая ошибка или исчерпали попытки — пробрасываем дальше
            throw error;
        }
    }
    
    throw lastError;
};
