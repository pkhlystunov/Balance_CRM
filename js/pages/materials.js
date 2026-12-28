/**
 * Логика склада материалов (materials.html).
 * Доступ: kladovshchik (полный), admin/engineer/chief_engineer/mechanic (полный), остальные — просмотр.
 */
import { supabase } from '../supabase.js';
import { requireAuth, getCurrentRole, logout } from '../auth.js';
import { escapeHtml, displayValue, getEl } from '../utils.js';

let allMaterials = [];
let allReceipts = [];
let allIssues = [];

// ===== НАВИГАЦИЯ =====
function updateUserInfo() {
    const userEl = document.getElementById('user-name');
    if (!userEl) return;
    const userName = localStorage.getItem('user_name') || 'Пользователь';
    const role = localStorage.getItem('user_role') || 'user';
    userEl.textContent = `${userName} (${role})`;
}

function applyRoleToSidebar() {
    const role = localStorage.getItem('user_role');
    const adminOnlyIds = ['menu-users'];
    // menu-materials НЕ скрываем для кладовщика — он имеет полный доступ
    const hiddenForRestricted = [
        'menu-situational', 'menu-control', 'menu-test',
        'menu-personnel', 'menu-siz', 'menu-sout', 'menu-tech',
        'menu-analytics', 'menu-users'
    ];

    if (role === 'user') {
        hiddenForRestricted.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }
    if (role !== 'admin') {
        adminOnlyIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }
}

function initSidebar() {
    const sidebar = document.getElementById('sidebar');
    const toggleBtn = document.getElementById('toggle-sidebar');
    const mobileToggle = document.getElementById('mobile-toggle');
    const icon = toggleBtn?.querySelector('i');

    if (localStorage.getItem('sidebar_collapsed') === 'true') {
        sidebar.classList.add('collapsed');
        if (icon) icon.className = 'fas fa-chevron-right';
    }
    toggleBtn?.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        const isCollapsed = sidebar.classList.contains('collapsed');
        localStorage.setItem('sidebar_collapsed', isCollapsed);
        if (icon) icon.className = isCollapsed ? 'fas fa-chevron-right' : 'fas fa-chevron-left';
    });
    mobileToggle?.addEventListener('click', () => sidebar.classList.toggle('mobile-open'));
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 && !sidebar.contains(e.target) && !mobileToggle.contains(e.target) && sidebar.classList.contains('mobile-open')) {
            sidebar.classList.remove('mobile-open');
        }
    });
}

// ===== ЗАГРУЗКА ДАННЫХ =====
async function loadMaterials() {
    const { data, error } = await supabase.from('materials').select('*').order('name');
    if (error) { console.error(error); return; }
    allMaterials = data || [];
}

async function loadReceipts() {
    const { data, error } = await supabase
        .from('material_receipts')
        .select('*, materials(name)')
        .order('receipt_date', { ascending: false });
    if (error) { console.error(error); return; }
    allReceipts = data || [];
}

async function loadIssues() {
    const { data, error } = await supabase
        .from('material_issues')
        .select('*, materials(name)')
        .order('issue_date', { ascending: false });
    if (error) { console.error(error); return; }
    allIssues = data || [];
}

// ===== ПОДСЧЁТ ОСТАТКОВ =====
function calculateStock(material) {
    const receipts = allReceipts
        .filter(r => r.material_id === material.id)
        .reduce((sum, r) => sum + parseFloat(r.quantity || 0), 0);
    const issues = allIssues
        .filter(i => i.material_id === material.id)
        .reduce((sum, i) => sum + parseFloat(i.quantity || 0), 0);
    const current = parseFloat(material.initial_stock || 0) + receipts - issues;
    return { receipts, issues, current };
}

// ===== ПОИСК МАТЕРИАЛОВ =====
function searchMaterials(query) {
    const resultsContainer = document.getElementById('materialSearchResults');
    if (!resultsContainer) return;

    if (!query || query.length < 2) {
        resultsContainer.innerHTML = '';
        return;
    }

    const queryLower = query.toLowerCase();
    const matches = allMaterials.filter(m =>
        m.name.toLowerCase().includes(queryLower)
    );

    if (matches.length === 0) {
        resultsContainer.innerHTML = '<div class="search-result-item" style="color:#999;">Ничего не найдено</div>';
        return;
    }

    resultsContainer.innerHTML = matches.slice(0, 10).map(m => {
        const stock = calculateStock(m);
        return `
            <div class="search-result-item" onclick="selectMaterial('${m.id}', \`${m.name.replace(/`/g, '\\`').replace(/'/g, "\\'")}\`)">
                <strong>${escapeHtml(m.name)}</strong>
                <span class="search-result-meta">${escapeHtml(m.unit)} • Остаток: ${stock.current}</span>
            </div>
        `;
    }).join('');
}

window.selectMaterial = function(id, name) {
    const idField = document.getElementById('f_material_id');
    const searchField = document.getElementById('f_material_search');
    if (idField) idField.value = id;
    if (searchField) searchField.value = name;
    const results = document.getElementById('materialSearchResults');
    if (results) results.innerHTML = '';
};

// ===== ОТРИСОВКА =====
function renderMaterials() {
    const search = getEl('filterSearch').value.toLowerCase();
    const unit = getEl('filterUnit').value;
    const stockFilter = getEl('filterStock').value;
    const tbody = getEl('materialsTableBody');

    const filtered = allMaterials.filter(m => {
        if (search && !m.name.toLowerCase().includes(search)) return false;
        if (unit && m.unit !== unit) return false;

        const { current } = calculateStock(m);
        const minStock = parseFloat(m.min_stock || 0);
        if (stockFilter === 'zero' && current !== 0) return false;
        if (stockFilter === 'low' && current > minStock) return false;
        if (stockFilter === 'ok' && current <= minStock) return false;

        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" class="empty-state">Нет данных</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(m => {
        const { receipts, issues, current } = calculateStock(m);
        const minStock = parseFloat(m.min_stock || 0);

        let stockClass = 'stock-ok';
        if (current === 0) stockClass = 'stock-zero';
        else if (current <= minStock) stockClass = 'stock-low';

        const id = escapeHtml(m.id);
        const photoHtml = m.photo_url
            ? `<div class="photo-preview-trigger" onclick="openPhotoPreview('${escapeHtml(m.photo_url)}')">
                 <i class="fas fa-camera" style="color: #3498db; cursor: pointer; font-size: 18px;"></i>
               </div>`
            : '<span style="color: #ccc;">—</span>';

        return `
            <tr onclick="openModal('material', '${id}')" style="cursor: pointer;">
                <td><strong>${escapeHtml(m.name)}</strong></td>
                <td>${escapeHtml(m.unit)}</td>
                <td>${m.initial_stock}</td>
                <td style="color: #27ae60;">+${receipts}</td>
                <td style="color: #e74c3c;">-${issues}</td>
                <td class="${stockClass}"><strong>${current}</strong></td>
                <td>${minStock}</td>
                <td>${displayValue(m.location)}</td>
                <td>${photoHtml}</td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openModal('material', '${id}')">✏️</button>
                </td>
            </tr>
        `;
    }).join('');
}

function renderReceipts() {
    const search = getEl('filterReceiptSearch').value.toLowerCase();
    const dateFrom = getEl('filterReceiptDateFrom').value;
    const dateTo = getEl('filterReceiptDateTo').value;
    const tbody = getEl('receiptsTableBody');

    const filtered = allReceipts.filter(r => {
        if (search && !r.materials?.name.toLowerCase().includes(search)) return false;
        if (dateFrom && r.receipt_date < dateFrom) return false;
        if (dateTo && r.receipt_date > dateTo) return false;
        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Нет данных</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(r => {
        const id = escapeHtml(r.id);
        return `
            <tr onclick="openModal('receipt', '${id}')" style="cursor: pointer;">
                <td>${r.receipt_date}</td>
                <td>${escapeHtml(r.materials?.name || '—')}</td>
                <td style="color: #27ae60;"><strong>+${r.quantity}</strong></td>
                <td>${displayValue(r.supplier)}</td>
                <td>${displayValue(r.document_number)}</td>
                <td>${displayValue(r.note)}</td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openModal('receipt', '${id}')">✏️</button>
                </td>
            </tr>
        `;
    }).join('');
}

function renderIssues() {
    const search = getEl('filterIssueSearch').value.toLowerCase();
    const recipient = getEl('filterRecipient').value.toLowerCase();
    const object = getEl('filterObject').value.toLowerCase();
    const dateFrom = getEl('filterIssueDateFrom').value;
    const dateTo = getEl('filterIssueDateTo').value;
    const tbody = getEl('issuesTableBody');

    const filtered = allIssues.filter(i => {
        if (search && !i.materials?.name.toLowerCase().includes(search)) return false;
        if (recipient && !i.recipient.toLowerCase().includes(recipient)) return false;
        if (object && !i.object_name.toLowerCase().includes(object)) return false;
        if (dateFrom && i.issue_date < dateFrom) return false;
        if (dateTo && i.issue_date > dateTo) return false;
        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Нет данных</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(i => {
        const id = escapeHtml(i.id);
        return `
            <tr onclick="openModal('issue', '${id}')" style="cursor: pointer;">
                <td>${i.issue_date}</td>
                <td>${escapeHtml(i.materials?.name || '—')}</td>
                <td style="color: #e74c3c;"><strong>-${i.quantity}</strong></td>
                <td>${escapeHtml(i.recipient)}</td>
                <td>${displayValue(i.object_name)}</td>
                <td>${displayValue(i.note)}</td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); openModal('issue', '${id}')">✏️</button>
                </td>
            </tr>
        `;
    }).join('');
}

// ===== ВКЛАДКИ =====
window.switchTab = function(tabName) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));

    document.getElementById(`tab-${tabName}`).classList.add('active');
    const buttons = document.querySelectorAll('.tab-btn');
    const index = ['materials', 'receipts', 'issues'].indexOf(tabName);
    if (buttons[index]) buttons[index].classList.add('active');
};

// ===== ПРЕДПРОСМОТР ФОТО =====
window.openPhotoPreview = function(url) {
    const overlay = document.getElementById('photoPreviewOverlay');
    const img = document.getElementById('photoPreviewImg');
    
    if (overlay && img) {
        img.src = url;
        overlay.classList.add('active');
    } else {
        window.open(url, '_blank');
    }
};

window.closePhotoPreview = function() {
    const overlay = document.getElementById('photoPreviewOverlay');
    if (overlay) overlay.classList.remove('active');
};

// ===== МОДАЛЬНОЕ ОКНО =====
window.openModal = function(type, id = null) {
    const modal = getEl('modal');
    const form = getEl('modalForm');
    const fieldsContainer = getEl('modalFields');
    const titleEl = getEl('modalTitle');
    const typeInput = getEl('modalType');
    const editIdInput = getEl('editId');

    form.reset();
    editIdInput.value = '';
    typeInput.value = type;

    if (type === 'material') {
        titleEl.textContent = id ? 'Редактировать материал' : 'Добавить материал';
        fieldsContainer.innerHTML = `
            <div class="form-section">
                <div class="form-grid">
                    <div class="form-group"><label>Наименование *</label><input type="text" id="f_name" required></div>
                    <div class="form-group"><label>Ед. изм. *</label>
                        <select id="f_unit" required>
                            <option value="шт">шт</option>
                            <option value="м">м</option>
                            <option value="п.м">п.м</option>
                            <option value="кг">кг</option>
                            <option value="л">л</option>
                            <option value="рулон">рулон</option>
                            <option value="кор">кор</option>
                            <option value="компл">компл</option>
                        </select>
                    </div>
                    <div class="form-group"><label>Начальный остаток</label><input type="number" id="f_initial_stock" step="0.01" value="0"></div>
                    <div class="form-group"><label>Мин. остаток (для уведомлений)</label><input type="number" id="f_min_stock" step="0.01" value="0"></div>
                    <div class="form-group"><label>Расположение</label><input type="text" id="f_location"></div>
                    <div class="form-group"><label>Фото (URL)</label><input type="url" id="f_photo_url" placeholder="https://..."></div>
                </div>
            </div>
        `;

        if (id) {
            const m = allMaterials.find(x => x.id === id);
            if (m) {
                editIdInput.value = id;
                getEl('f_name').value = m.name;
                getEl('f_unit').value = m.unit;
                getEl('f_initial_stock').value = m.initial_stock;
                getEl('f_min_stock').value = m.min_stock;
                getEl('f_location').value = m.location || '';
                getEl('f_photo_url').value = m.photo_url || '';
            }
        }
    } else if (type === 'receipt') {
        titleEl.textContent = id ? 'Редактировать приход' : 'Добавить приход';
        fieldsContainer.innerHTML = `
            <div class="form-section">
                <div class="form-grid">
                    <div class="form-group">
                        <label>Материал * (начните вводить для поиска)</label>
                        <input type="text" id="f_material_search" placeholder="Введите название материала..." autocomplete="off" required>
                        <input type="hidden" id="f_material_id">
                        <div id="materialSearchResults" class="search-results"></div>
                    </div>
                    <div class="form-group"><label>Дата *</label><input type="date" id="f_receipt_date" required value="${new Date().toISOString().split('T')[0]}"></div>
                    <div class="form-group"><label>Количество *</label><input type="number" id="f_quantity" step="0.01" required></div>
                    <div class="form-group"><label>Поставщик</label><input type="text" id="f_supplier"></div>
                    <div class="form-group"><label>№ документа</label><input type="text" id="f_document_number"></div>
                    <div class="form-group" style="grid-column: 1 / -1;"><label>Примечание</label><textarea id="f_note" rows="2"></textarea></div>
                </div>
            </div>
        `;

        if (id) {
            const r = allReceipts.find(x => x.id === id);
            if (r) {
                editIdInput.value = id;
                getEl('f_material_id').value = r.material_id;
                getEl('f_material_search').value = r.materials?.name || '';
                getEl('f_receipt_date').value = r.receipt_date;
                getEl('f_quantity').value = r.quantity;
                getEl('f_supplier').value = r.supplier || '';
                getEl('f_document_number').value = r.document_number || '';
                getEl('f_note').value = r.note || '';
            }
        }
    } else if (type === 'issue') {
        titleEl.textContent = id ? 'Редактировать выдачу' : 'Добавить выдачу';
        fieldsContainer.innerHTML = `
            <div class="form-section">
                <div class="form-grid">
                    <div class="form-group">
                        <label>Материал * (начните вводить для поиска)</label>
                        <input type="text" id="f_material_search" placeholder="Введите название материала..." autocomplete="off" required>
                        <input type="hidden" id="f_material_id">
                        <div id="materialSearchResults" class="search-results"></div>
                    </div>
                    <div class="form-group"><label>Дата *</label><input type="date" id="f_issue_date" required value="${new Date().toISOString().split('T')[0]}"></div>
                    <div class="form-group"><label>Количество *</label><input type="number" id="f_quantity" step="0.01" required></div>
                    <div class="form-group"><label>Получатель (ФИО) *</label><input type="text" id="f_recipient" required></div>
                    <div class="form-group"><label>Объект</label><input type="text" id="f_object_name"></div>
                    <div class="form-group" style="grid-column: 1 / -1;"><label>Примечание (№ накладной, ТС)</label><textarea id="f_note" rows="2"></textarea></div>
                </div>
            </div>
        `;

        if (id) {
            const i = allIssues.find(x => x.id === id);
            if (i) {
                editIdInput.value = id;
                getEl('f_material_id').value = i.material_id;
                getEl('f_material_search').value = i.materials?.name || '';
                getEl('f_issue_date').value = i.issue_date;
                getEl('f_quantity').value = i.quantity;
                getEl('f_recipient').value = i.recipient;
                getEl('f_object_name').value = i.object_name || '';
                getEl('f_note').value = i.note || '';
            }
        }
    }

    modal.classList.add('active');

    // Подключаем обработчик поиска материала (для receipt и issue)
    if (type === 'receipt' || type === 'issue') {
        const searchInput = document.getElementById('f_material_search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => searchMaterials(e.target.value));
            searchInput.addEventListener('focus', (e) => {
                if (e.target.value.length >= 2) searchMaterials(e.target.value);
            });
        }
    }
};

window.closeModal = function() {
    getEl('modal').classList.remove('active');
};

window.saveData = async function(e) {
    e.preventDefault();
    const type = getEl('modalType').value;
    const id = getEl('editId').value;
    const saveBtn = getEl('saveBtn');

    saveBtn.disabled = true;
    saveBtn.textContent = 'Сохранение...';

    try {
        if (type === 'material') {
            const payload = {
                name: getEl('f_name').value.trim(),
                unit: getEl('f_unit').value,
                initial_stock: parseFloat(getEl('f_initial_stock').value) || 0,
                min_stock: parseFloat(getEl('f_min_stock').value) || 0,
                location: getEl('f_location').value.trim(),
                photo_url: getEl('f_photo_url').value.trim()
            };

            if (id) {
                const { error } = await supabase.from('materials').update(payload).eq('id', id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('materials').insert(payload);
                if (error) throw error;
            }
        } else if (type === 'receipt') {
            const materialId = getEl('f_material_id').value;
            if (!materialId) throw new Error('Выберите материал из списка');

            const payload = {
                material_id: materialId,
                receipt_date: getEl('f_receipt_date').value,
                quantity: parseFloat(getEl('f_quantity').value),
                supplier: getEl('f_supplier').value.trim(),
                document_number: getEl('f_document_number').value.trim(),
                note: getEl('f_note').value.trim()
            };

            if (id) {
                const { error } = await supabase.from('material_receipts').update(payload).eq('id', id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('material_receipts').insert(payload);
                if (error) throw error;
            }
        } else if (type === 'issue') {
            const materialId = getEl('f_material_id').value;
            if (!materialId) throw new Error('Выберите материал из списка');

            const payload = {
                material_id: materialId,
                issue_date: getEl('f_issue_date').value,
                quantity: parseFloat(getEl('f_quantity').value),
                recipient: getEl('f_recipient').value.trim(),
                object_name: getEl('f_object_name').value.trim(),
                note: getEl('f_note').value.trim()
            };

            if (id) {
                const { error } = await supabase.from('material_issues').update(payload).eq('id', id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('material_issues').insert(payload);
                if (error) throw error;
            }
        }

        closeModal();
        await Promise.all([loadMaterials(), loadReceipts(), loadIssues()]);
        renderMaterials();
        renderReceipts();
        renderIssues();
    } catch (error) {
        alert('Ошибка: ' + error.message);
    }

    saveBtn.disabled = false;
    saveBtn.textContent = '💾 Сохранить';
};

// ===== ЭКСПОРТ В EXCEL (3 ЛИСТА) =====
window.exportToExcel = function() {
    const wb = XLSX.utils.book_new();

    // ===== Лист 1: Материалы =====
    const materialsData = allMaterials.map(m => {
        const { receipts, issues, current } = calculateStock(m);
        return {
            'Наименование': m.name,
            'Ед. изм.': m.unit,
            'Начальный остаток': m.initial_stock,
            'Приход': receipts,
            'Выдано': issues,
            'Текущий остаток': current,
            'Мин. остаток': m.min_stock || 0,
            'Расположение': m.location || ''
        };
    });

    const wsMaterials = XLSX.utils.json_to_sheet(materialsData);
    wsMaterials['!cols'] = [
        { wch: 50 }, { wch: 8 }, { wch: 12 }, { wch: 10 },
        { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, wsMaterials, 'Материалы');

    // ===== Лист 2: Журнал прихода =====
    const receiptsData = allReceipts.map(r => ({
        'Дата': r.receipt_date,
        'Материал': r.materials?.name || '—',
        'Количество': r.quantity,
        'Поставщик': r.supplier || '',
        '№ документа': r.document_number || '',
        'Примечание': r.note || ''
    }));

    const wsReceipts = XLSX.utils.json_to_sheet(receiptsData);
    wsReceipts['!cols'] = [
        { wch: 12 }, { wch: 50 }, { wch: 10 },
        { wch: 25 }, { wch: 15 }, { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, wsReceipts, 'Журнал прихода');

    // ===== Лист 3: Журнал выдачи =====
    const issuesData = allIssues.map(i => ({
        'Дата': i.issue_date,
        'Материал': i.materials?.name || '—',
        'Количество': i.quantity,
        'Получатель': i.recipient,
        'Объект': i.object_name || '',
        'Примечание': i.note || ''
    }));

    const wsIssues = XLSX.utils.json_to_sheet(issuesData);
    wsIssues['!cols'] = [
        { wch: 12 }, { wch: 50 }, { wch: 10 },
        { wch: 25 }, { wch: 20 }, { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, wsIssues, 'Журнал выдачи');

    const fileName = `Склад_материалов_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fileName);
};

// ===== ЗАКРЫТИЕ ПО ESCAPE =====
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closePhotoPreview();
        closeModal();
    }
});

// ===== ИНИЦИАЛИЗАЦИЯ =====
async function init() {
    const session = await requireAuth();
    if (!session) return;

    updateUserInfo();
    applyRoleToSidebar();
    initSidebar();

    const role = getCurrentRole();
    const canEdit = ['admin', 'engineer', 'chief_engineer', 'mechanic', 'kladovshchik'].includes(role);

    if (canEdit) {
        getEl('btnAddMaterial').style.display = 'inline-block';
        getEl('btnAddReceipt').style.display = 'inline-block';
        getEl('btnAddIssue').style.display = 'inline-block';
    }

    await Promise.all([loadMaterials(), loadReceipts(), loadIssues()]);
    renderMaterials();
    renderReceipts();
    renderIssues();
}

// Слушатели фильтров
['filterSearch', 'filterUnit', 'filterStock'].forEach(id => {
    getEl(id).addEventListener('input', renderMaterials);
    getEl(id).addEventListener('change', renderMaterials);
});

['filterReceiptSearch', 'filterReceiptDateFrom', 'filterReceiptDateTo'].forEach(id => {
    getEl(id).addEventListener('input', renderReceipts);
    getEl(id).addEventListener('change', renderReceipts);
});

['filterIssueSearch', 'filterRecipient', 'filterObject', 'filterIssueDateFrom', 'filterIssueDateTo'].forEach(id => {
    getEl(id).addEventListener('input', renderIssues);
    getEl(id).addEventListener('change', renderIssues);
});

getEl('modal').addEventListener('click', function(e) { if (e.target === this) closeModal(); });
window.handleLogout = logout;

init();
