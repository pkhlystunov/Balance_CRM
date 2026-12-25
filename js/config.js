/**
 * Конфигурация Supabase.
 *
 * ВНИМАНИЕ: это ЕДИНСТВЕННОЕ место в проекте, где хранятся ключи.
 * Новые страницы обязаны импортировать клиент из js/supabase.js,
 * а не создавать свой экземпляр createClient().
 *
 * Примечание по безопасности: SUPABASE_ANON_KEY — публичный ключ,
 * он предназначен для использования в клиентском коде.
 * Реальную защиту данных обеспечивают RLS-политики на стороне Supabase.
 */
export const SUPABASE_URL = 'http://192.168.0.207:54321';
export const SUPABASE_ANON_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
