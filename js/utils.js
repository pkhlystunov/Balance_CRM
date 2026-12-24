/**
 * Общие вспомогательные функции для всех страниц.
 */

/**
 * Экранирует HTML-спецсимволы в строке.
 * Обязательна к использованию при вставке данных из БД или
 * пользовательского ввода через innerHTML / шаблонные строки
 * (защита от XSS, в том числе через HTML-атрибуты).
 *
 * @param {string|null|undefined} value
 * @returns {string} безопасная строка
 */
export function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Безопасная подстановка значения с fallback для «пусто».
 *
 * @param {string|null|undefined} value
 * @param {string} [fallback='—']
 * @returns {string}
 */
export function displayValue(value, fallback = '—') {
    const safe = escapeHtml(value);
    return safe === '' ? fallback : safe;
}

/**
 * Короткая ссылка на элемент по id.
 *
 * @param {string} id
 * @returns {HTMLElement}
 */
export function getEl(id) {
    return document.getElementById(id);
}

/**
 * Показывает текст ошибки в элементе на странице
 * (замена alert() для инлайн-сообщений).
 *
 * @param {string} elementId id элемента для вывода
 * @param {string} message текст ошибки
 */
export function showError(elementId, message) {
    const el = getEl(elementId);
    if (el) {
        el.textContent = message;
    }
}

/**
 * Скрывает текст ошибки в элементе.
 *
 * @param {string} elementId
 */
export function clearError(elementId) {
    showError(elementId, '');
}

/**
 * Форматирует дату в русском формате ДД.ММ.ГГГГ.
 *
 * @param {Date|string} date
 * @returns {string}
 */
export function formatDateRu(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU');
}

/**
 * Форматирует дату и время в русском формате.
 *
 * @param {Date|string} date
 * @returns {string}
 */
export function formatDateTimeRu(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

// ===== Устойчивость запросов к БД =====
// Параметры рассчитаны на «холодный старт» БД Supabase: первый запрос
// после пробуждения может отвечать долго или завершиться ошибкой.
// Первой попытке даём увеличенный лимит — она ловит пробуждение БД.
const QUERY_FIRST_TIMEOUT_MS = 45000;
const QUERY_TIMEOUT_MS = 15000;
const QUERY_ATTEMPTS = 3;
const QUERY_BASE_DELAY_MS = 1000;

/**
 * Ожидание заданного числа миллисекунд.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Ограничивает время ожидания промиса.
 *
 * По истечении лимита вызывает onTimeout (используется для отмены
 * зависшего запроса через AbortController) и отклоняет промис.
 *
 * @param {Promise} promise
 * @param {number} ms
 * @param {() => void} [onTimeout]
 * @returns {Promise}
 */
function withTimeout(promise, ms, onTimeout) {
    let timerId;
    const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
            if (onTimeout) onTimeout();
            reject(new Error(`Превышено время ожидания ответа БД (${ms} мс)`));
        }, ms);
    });

    return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timerId));
}

/**
 * Выполняет запрос к Supabase с таймаутом и повторными попытками.
 *
 * Принимает фабрику запроса (функцию, возвращающую построитель запроса),
 * чтобы каждый повтор создавал новый запрос. Фабрика получает AbortSignal:
 * её следует прокинуть в построитель через .abortSignal(signal), чтобы
 * по таймауту зависший запрос был реально отменён (а не просто забыт).
 * Без отмены зависший HTTP-запрос держит соединение, и повтор встаёт в
 * очередь — именно это вызывало многодесятисекундные задержки.
 *
 * @param {(signal: AbortSignal) => PromiseLike<{ data: any, error: any }>} queryFn фабрика запроса
 * @param {{ attempts?: number, timeoutMs?: number, firstTimeoutMs?: number, baseDelayMs?: number }} [options]
 * @returns {Promise<{ data: any, error: any }>} последний результат запроса
 */
export async function queryWithRetry(queryFn, options = {}) {
    const {
        attempts = QUERY_ATTEMPTS,
        timeoutMs = QUERY_TIMEOUT_MS,
        firstTimeoutMs = QUERY_FIRST_TIMEOUT_MS,
        baseDelayMs = QUERY_BASE_DELAY_MS
    } = options;

    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
        // Первая попытка может ловить холодный старт БД — даём ей больше времени.
        const attemptTimeout = attempt === 1 ? firstTimeoutMs : timeoutMs;
        const controller = new AbortController();

        try {
            const result = await withTimeout(
                Promise.resolve(queryFn(controller.signal)),
                attemptTimeout,
                () => controller.abort()
            );
            if (result && !result.error) return result;
            lastError = (result && result.error) || new Error('Пустой ответ БД');
        } catch (error) {
            lastError = error;
        }

        if (attempt < attempts) {
            await delay(baseDelayMs * attempt);
        }
    }

    return { data: null, error: lastError };
}
