(() => {
  const STORAGE_KEY = 'mis-gastos-pwa-v1';
  const ROOT_CATEGORIES = ['Gastos fijos', 'Gastos necesarios', 'Gustos'];
  const DEFAULT_CATEGORIES = [
    ...['Renta', 'Terreno', 'Seguro carro', 'Suscripciones', 'Teléfono'].map(name => ({ name, parent: 'Gastos fijos' })),
    ...['Gas', 'Electricidad', 'Agua', 'Internet', 'Limpieza'].map(name => ({ name, parent: 'Gastos fijos', group: 'Servicios' })),
    ...['Despensa', 'Mantenimiento Casa', 'Gasolina', 'Carro', 'Mascotas', 'Psicología', 'Salud', 'Cuidado personal'].map(name => ({ name, parent: 'Gastos necesarios' })),
    ...['Comidas fuera', 'Decoración casa', 'Regalos', 'Entretenimiento', 'Deporte', 'Viaje gastos', 'Transporte', 'Ropa'].map(name => ({ name, parent: 'Gustos' }))
  ];
  const INITIAL_ACCOUNTS = ['Cuenta diaria', 'Fondo de emergencia', 'Ahorro'];
  const DEFAULT_DEBT_ACCOUNT = 'Deuda de tarjeta';
  const LEGACY_UNUSED_ACCOUNTS = ['Gastos compartidos', 'Apartados', 'Ahorrito'];
  const INCOME_CATEGORIES = ['Salario', 'Bonos', 'Pagos'];
  const OLD_CATEGORY_MAP = {
    'Alimentación': 'Despensa',
    Transporte: 'Transporte',
    Hogar: 'Mantenimiento Casa',
    Ocio: 'Entretenimiento',
    Salud: 'Salud',
    Otros: 'Ropa'
  };
  const today = new Date();
  const currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let state = loadState();
  let movementKind = 'expense';
  let editingMovementId = null;
  let editingAccountId = null;
  let editingAllocationAccountId = null;
  let reportMonth = currentMonth;
  let allocationMode = 'amount';
  let allocationDialogMode = 'amount';
  let swipePointerStart = null;
  let toastTimer;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const movementDialog = $('#movement-dialog');
  const accountDialog = $('#account-dialog');

  function makeId() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function defaultCategories() {
    return DEFAULT_CATEGORIES.map(category => ({ ...category }));
  }

  function defaultAccounts() {
    return [
      ...INITIAL_ACCOUNTS.map(name => ({ id: makeId(), name, openingBalance: 0, isDebt: false, isDaily: name === 'Cuenta diaria' })),
      { id: makeId(), name: DEFAULT_DEBT_ACCOUNT, openingBalance: 0, isDebt: true }
    ];
  }

  function defaultState() {
    return { accounts: defaultAccounts(), movements: [], categories: defaultCategories(), distribution: { salary: 0, allocations: {} }, seedVersion: 3 };
  }

  function normalizeCategories(savedCategories) {
    const categories = defaultCategories();
    const names = new Set(categories.map(category => category.name.toLocaleLowerCase()));
    for (const savedCategory of Array.isArray(savedCategories) ? savedCategories : []) {
      const oldName = typeof savedCategory === 'string' ? savedCategory : savedCategory?.name;
      if (!oldName) continue;
      const name = OLD_CATEGORY_MAP[oldName] || oldName;
      if (names.has(name.toLocaleLowerCase())) continue;
      const savedParent = typeof savedCategory === 'object' ? savedCategory.parent : null;
      const parent = ROOT_CATEGORIES.includes(savedParent) ? savedParent : 'Gastos necesarios';
      const group = typeof savedCategory === 'object' && typeof savedCategory.group === 'string' ? savedCategory.group : undefined;
      categories.push({ name, parent, ...(group ? { group } : {}) });
      names.add(name.toLocaleLowerCase());
    }
    return categories;
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const accounts = Array.isArray(saved.accounts) ? saved.accounts.map(account => ({
          ...account,
          openingBalance: Number(account.openingBalance) || 0,
          isDebt: Boolean(account.isDebt || account.type === 'debt'),
          isDaily: Boolean(account.isDaily || account.name?.toLocaleLowerCase() === 'cuenta diaria')
        })) : [];
        if (Number(saved.seedVersion) < 3) {
          const daily = accounts.find(account => account.isDaily || account.name.toLocaleLowerCase() === 'cuenta diaria');
          const emergency = accounts.find(account => account.name.toLocaleLowerCase() === 'fondo de emergencia');
          const oldSavings = accounts.find(account => account.name.toLocaleLowerCase() === 'ahorro terreno');
          const savings = accounts.find(account => account.name.toLocaleLowerCase() === 'ahorro');
          const oldDebt = accounts.find(account => account.isDebt && account.name.toLocaleLowerCase() === 'deuda');
          if (daily) daily.isDaily = true;
          if (!savings && oldSavings) oldSavings.name = 'Ahorro';
          else if (savings && oldSavings && oldSavings.id !== savings.id && oldSavings.openingBalance === 0
            && !saved.movements?.some(movement => movement.accountId === oldSavings.id || movement.destinationAccountId === oldSavings.id)) {
            accounts.splice(accounts.indexOf(oldSavings), 1);
            if (saved.distribution?.allocations) delete saved.distribution.allocations[oldSavings.id];
          }
          if (oldDebt) oldDebt.name = DEFAULT_DEBT_ACCOUNT;

          for (const name of INITIAL_ACCOUNTS) {
            if (!accounts.some(account => account.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
              accounts.push({ id: makeId(), name, openingBalance: 0, isDebt: false, isDaily: name === 'Cuenta diaria' });
            }
          }
          if (!accounts.some(account => account.name.toLocaleLowerCase() === DEFAULT_DEBT_ACCOUNT.toLocaleLowerCase())) {
            accounts.push({ id: makeId(), name: DEFAULT_DEBT_ACCOUNT, openingBalance: 0, isDebt: true, isDaily: false });
          }

          for (const legacyName of LEGACY_UNUSED_ACCOUNTS) {
            const legacyAccount = accounts.find(account => account.name.toLocaleLowerCase() === legacyName.toLocaleLowerCase());
            const hasMovements = legacyAccount && saved.movements?.some(movement => movement.accountId === legacyAccount.id || movement.destinationAccountId === legacyAccount.id);
            if (legacyAccount && legacyAccount.openingBalance === 0 && !hasMovements) {
              accounts.splice(accounts.indexOf(legacyAccount), 1);
              if (saved.distribution?.allocations) delete saved.distribution.allocations[legacyAccount.id];
            }
          }
        } else if (!accounts.length) {
          accounts.push(...defaultAccounts());
        }
        if (!accounts.some(account => account.isDaily)) {
          const namedDaily = accounts.find(account => account.name.toLocaleLowerCase() === 'cuenta diaria');
          if (namedDaily) namedDaily.isDaily = true;
          else accounts.unshift({ id: makeId(), name: 'Cuenta diaria', openingBalance: 0, isDebt: false, isDaily: true });
        }
        const movements = Array.isArray(saved.movements) ? saved.movements.map(movement => {
          const kind = movement.kind === 'transfer' ? 'transfer' : movement.kind === 'income' ? 'income' : 'expense';
          const normalized = { ...movement, kind, amount: Number(movement.amount) || 0 };
          if (kind === 'transfer') {
            delete normalized.category;
          } else if (kind === 'income') {
            normalized.category = INCOME_CATEGORIES.includes(movement.category) ? movement.category : 'Pagos';
          } else {
            normalized.category = OLD_CATEGORY_MAP[movement.category] || movement.category;
          }
          return normalized;
        }) : [];
        const savedDistribution = saved.distribution && typeof saved.distribution === 'object' ? saved.distribution : {};
        const allocations = savedDistribution.allocations && typeof savedDistribution.allocations === 'object' ? savedDistribution.allocations : {};
        const loadedState = {
          accounts,
          movements,
          categories: normalizeCategories(saved.categories),
          distribution: {
            salary: Number(savedDistribution.salary) || 0,
            allocations: Object.fromEntries(Object.entries(allocations).map(([id, amount]) => [id, Number(amount) || 0]))
          },
          seedVersion: 3
        };
        if (Number(saved.seedVersion) < 3) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(loadedState));
        }
        return loadedState;
      }
    } catch {
      return defaultState();
    }
    return defaultState();
  }

  function saveState() {
    state.seedVersion = 3;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    render();
  }

  function saveDistribution() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function parseAmount(value) {
    const normalized = String(value).trim().replace(/\s/g, '').replace(',', '.');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
    const amount = Number(normalized);
    return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) / 100 : null;
  }

  function money(amount) {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 }).format(amount || 0);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function monthKey(date) {
    const value = new Date(`${date}T12:00:00`);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
  }

  function dateLabel(date, options = { day: 'numeric', month: 'short' }) {
    return new Intl.DateTimeFormat('es-MX', options).format(new Date(`${date}T12:00:00`));
  }

  function monthLabel(date) {
    return new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(date);
  }

  function balanceFor(accountId) {
    const account = state.accounts.find(item => item.id === accountId);
    if (!account) return 0;
    const openingBalance = Number(account.openingBalance) || 0;
    const initial = account.isDebt ? -openingBalance : openingBalance;
    const total = state.movements.reduce((balance, movement) => {
      if (movement.kind === 'transfer') {
        if (movement.accountId === accountId) return balance - movement.amount;
        if (movement.destinationAccountId === accountId) return balance + movement.amount;
        return balance;
      }
      if (movement.accountId !== accountId) return balance;
      return balance + (movement.kind === 'income' ? movement.amount : -movement.amount);
    }, initial);
    return Math.round((total + Number.EPSILON) * 100) / 100;
  }

  function totalBalance() {
    return state.accounts.reduce((total, account) => total + balanceFor(account.id), 0);
  }

  function sortedMovements(items = state.movements) {
    return [...items].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  function categoryFor(name) {
    return state.categories.find(category => category.name === name) || { name, parent: 'Gastos necesarios' };
  }

  function symbolFor(category) {
    const marks = { 'Gastos fijos': 'F', 'Gastos necesarios': 'N', Gustos: 'G' };
    return marks[category] || category.trim().charAt(0).toUpperCase() || '·';
  }

  function accountIcon(isDebt = false) {
    if (isDebt) return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v13H4zM8 7V5a4 4 0 0 1 8 0v2m-4 4v4m-2-2h4"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18M5 9v9m4-9v9m6-9v9m4-9v9M3 20h18M2 6l10-4 10 4v3H2z"/></svg>';
  }

  function movementIcon(kind) {
    if (kind === 'income') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
    if (kind === 'transfer') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18m-6-6 6 6 6-6"/></svg>';
  }

  function actionIcon(name) {
    if (name === 'edit') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z"/></svg>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg>';
  }

  function emptyState(title, message) {
    return `<div class="empty-state"><strong>${escapeHTML(title)}</strong>${escapeHTML(message)}</div>`;
  }

  function renderAccountRows() {
    const list = $('#account-list');
    if (!state.accounts.length) {
      list.innerHTML = emptyState('Aún no tienes cuentas', 'Añade una e indica cuánto dinero tienes para empezar.');
      return;
    }
    list.innerHTML = state.accounts.map(account => {
      const hasMovements = state.movements.some(item => item.accountId === account.id || item.destinationAccountId === account.id);
      const balance = balanceFor(account.id);
      const balanceClass = account.isDebt ? ' debt-balance' : '';
      const initialLabel = account.isDebt ? 'Deuda inicial' : 'Saldo inicial';
      return `<div class="swipe-row account-swipe-row${account.isDebt ? ' debt-account' : ''}" style="--swipe-distance:-76px">
        <div class="swipe-actions">
          <button class="swipe-action" type="button" data-edit-account="${escapeHTML(account.id)}" aria-label="Editar ${escapeHTML(account.name)}">${actionIcon('edit')}<span>Editar</span></button>
        </div>
        <div class="swipe-content account-row${account.isDebt ? ' debt-account' : ''}">
          <span class="account-visual${account.isDebt ? ' debt-visual' : ''}">${accountIcon(account.isDebt)}</span>
          <div class="account-main"><span class="account-name">${escapeHTML(account.name)}</span><span class="account-sub">${initialLabel} ${money(account.openingBalance)}</span></div>
          <div class="account-controls"><span class="account-balance${balanceClass}">${money(balance)}</span></div>
        </div>
      </div>`;
    }).join('');
  }

  function movementMeta(movement) {
    const account = state.accounts.find(item => item.id === movement.accountId);
    if (movement.kind === 'transfer') {
      const destination = state.accounts.find(item => item.id === movement.destinationAccountId);
      return `Transferencia · ${account?.name || 'Cuenta eliminada'} → ${destination?.name || 'Cuenta eliminada'}`;
    }
    return `${movement.kind === 'income' ? movement.category || 'Ingreso' : movement.category} · ${account?.name || 'Cuenta eliminada'}`;
  }

  function movementRow(movement, withActions = false) {
    const amountClass = movement.kind === 'income' ? 'income' : movement.kind === 'transfer' ? 'transfer' : 'expense';
    const amountSign = movement.kind === 'income' ? '+' : movement.kind === 'transfer' ? '↔' : '−';
    const actions = withActions ? `<div class="history-row-actions">
      <button class="row-icon-button" type="button" data-edit-movement="${escapeHTML(movement.id)}" aria-label="Editar ${escapeHTML(movement.title)}" title="Editar">${actionIcon('edit')}</button>
      <button class="row-icon-button" type="button" data-delete-movement="${escapeHTML(movement.id)}" aria-label="Eliminar ${escapeHTML(movement.title)}" title="Eliminar">${actionIcon('delete')}</button>
    </div>` : '';
    return `<div class="${withActions ? 'history-row' : 'movement-row'}">
      <div class="${withActions ? 'history-row-main' : ''}" ${withActions ? `data-edit-movement="${escapeHTML(movement.id)}"` : ''}>
        <span class="movement-visual ${amountClass}-visual">${movementIcon(movement.kind)}</span>
        <span class="movement-main"><span class="movement-title">${escapeHTML(movement.title)}</span><span class="movement-meta">${escapeHTML(movementMeta(movement))} · ${dateLabel(movement.date)}</span></span>
        ${withActions ? `<span class="movement-amount ${amountClass}">${amountSign}${money(movement.amount)}</span>` : ''}
      </div>
      ${withActions ? actions : `<span class="movement-amount ${amountClass}">${amountSign}${money(movement.amount)}</span>`}
    </div>`;
  }

  function renderHome() {
    $('#total-balance').textContent = money(totalBalance());
    const debts = state.accounts.filter(account => account.isDebt).length;
    $('#account-count').textContent = `${state.accounts.length} cuentas${debts ? ` · ${debts} deuda` : ''}`;
    $('#new-expense').disabled = state.accounts.length === 0;
    $('#new-income').disabled = state.accounts.length === 0;
    $('#new-transfer').disabled = state.accounts.length < 2;
    renderAccountRows();
    const recent = sortedMovements().slice(0, 5);
    $('#recent-list').innerHTML = recent.length ? recent.map(item => movementRow(item)).join('')
      : emptyState('Sin movimientos recientes', state.accounts.length ? 'Registra un gasto, ingreso o transferencia.' : 'Primero añade una cuenta.');
  }

  function renderAnalysis() {
    const key = `${reportMonth.getFullYear()}-${String(reportMonth.getMonth() + 1).padStart(2, '0')}`;
    const monthly = state.movements.filter(item => item.kind === 'expense' && monthKey(item.date) === key);
    const grouped = new Map();
    for (const movement of monthly) {
      const category = categoryFor(movement.category);
      if (!grouped.has(category.parent)) grouped.set(category.parent, new Map());
      const children = grouped.get(category.parent);
      const current = children.get(category.name) || { amount: 0, count: 0 };
      current.amount += movement.amount;
      current.count += 1;
      children.set(category.name, current);
    }
    const total = monthly.reduce((sum, item) => sum + item.amount, 0);
    $('#month-label').textContent = monthLabel(reportMonth);
    $('#month-total').textContent = money(total);
    $('#month-transaction-count').textContent = `${monthly.length} ${monthly.length === 1 ? 'gasto' : 'gastos'} · ${grouped.size} ${grouped.size === 1 ? 'categoría principal' : 'categorías principales'}`;
    const sections = [...grouped.entries()].sort((a, b) => {
      const totalA = [...a[1].values()].reduce((sum, item) => sum + item.amount, 0);
      const totalB = [...b[1].values()].reduce((sum, item) => sum + item.amount, 0);
      return totalB - totalA;
    });
    $('#category-report').innerHTML = sections.length ? sections.map(([parent, children]) => {
      const parentTotal = [...children.values()].reduce((sum, item) => sum + item.amount, 0);
      const rows = [...children.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([name, item]) => {
        const category = categoryFor(name);
        const label = category.group ? `${category.group} · ${name}` : name;
        return `<div class="category-child"><span>${escapeHTML(label)}</span><span class="category-child-value">${money(item.amount)}</span></div>`;
      }).join('');
      return `<section class="category-group"><div class="category-parent"><span class="category-mark" aria-hidden="true">${symbolFor(parent)}</span><span class="category-parent-name">${escapeHTML(parent)}</span><strong>${money(parentTotal)}</strong></div>${rows}</section>`;
    }).join('') : emptyState('Nada registrado este mes', 'Cuando registres gastos, el total por categoría aparecerá aquí.');
  }

  function renderHistory() {
    const filter = $('#history-filter').value;
    const items = sortedMovements().filter(item => filter === 'all' || item.kind === filter);
    $('#history-count').textContent = `${items.length} ${items.length === 1 ? 'movimiento' : 'movimientos'}`;
    $('#history-list').innerHTML = items.length ? items.map(item => movementRow(item, true)).join('')
      : emptyState('No hay movimientos', 'Registra un gasto, ingreso o transferencia para que aparezca en este historial.');
  }

  function allocationAccounts() {
    return state.accounts.filter(account => !account.isDaily);
  }

  function allocatedTotal() {
    return allocationAccounts().reduce((total, account) => total + (Number(state.distribution.allocations[account.id]) || 0), 0);
  }

  function allocationPercent(accountId) {
    const salary = Number(state.distribution.salary) || 0;
    return salary > 0 ? ((Number(state.distribution.allocations[accountId]) || 0) / salary) * 100 : 0;
  }

  function renderDistribution() {
    $('#salary-amount').value = state.distribution.salary ? String(state.distribution.salary).replace('.', ',') : '';
    $$('.allocation-mode-option').forEach(button => button.classList.toggle('is-selected', button.dataset.allocationMode === allocationMode));
    const accounts = allocationAccounts();
    $('#allocation-list').innerHTML = accounts.map(account => {
      const amount = Number(state.distribution.allocations[account.id]) || 0;
      const percentage = allocationPercent(account.id);
      const hint = allocationMode === 'amount' ? `${percentage.toFixed(1)}% del salario` : `${money(amount)} al mes`;
      return `<div class="swipe-row allocation-swipe-row" style="--swipe-distance:-76px">
        <div class="swipe-actions"><button class="swipe-action" type="button" data-edit-allocation="${escapeHTML(account.id)}" aria-label="Editar distribución para ${escapeHTML(account.name)}">${actionIcon('edit')}<span>Editar</span></button></div>
        <div class="swipe-content allocation-row">
          <div class="allocation-account"><span class="account-visual${account.isDebt ? ' debt-visual' : ''}">${accountIcon(account.isDebt)}</span><div><div class="allocation-account-name">${escapeHTML(account.name)}</div><div class="allocation-account-note">${account.isDebt ? 'Abono planeado' : 'Aportación mensual'}</div></div></div>
          <div class="allocation-values"><strong class="allocation-value">${money(amount)}</strong><span class="allocation-input-hint" data-allocation-hint="${escapeHTML(account.id)}">${hint}</span></div>
        </div>
      </div>`;
    }).join('');
    if (!state.accounts.some(account => account.isDaily)) {
      $('#daily-remainder').innerHTML = emptyState('Falta Cuenta diaria', 'Añade o renombra una cuenta como “Cuenta diaria” para calcular el restante.');
    } else {
      const daily = state.accounts.find(account => account.isDaily);
      $('#daily-remainder').innerHTML = `<span class="daily-remainder-label"><span class="account-visual">${accountIcon()}</span><span class="daily-remainder-copy"><span class="daily-remainder-name">${escapeHTML(daily.name)}</span><small>Restante automático</small></span></span><span class="daily-remainder-value" id="daily-remainder-value"></span>`;
    }
    updateDistributionSummary();
  }

  function updateDistributionSummary() {
    const salary = Number(state.distribution.salary) || 0;
    const allocations = allocatedTotal();
    const remainder = Math.round((salary - allocations + Number.EPSILON) * 100) / 100;
    const remainderPercent = salary > 0 ? (remainder / salary) * 100 : 0;
    $('#salary-total-label').textContent = money(salary);
    const remainderValue = $('#daily-remainder-value');
    if (remainderValue) remainderValue.innerHTML = `${money(remainder)}<small>${remainderPercent.toFixed(1)}% del salario</small>`;
    $('#daily-remainder').classList.toggle('is-negative', remainder < 0);
    $('#allocation-warning').hidden = remainder >= 0;
    for (const account of allocationAccounts()) {
      const hint = $(`[data-allocation-hint="${account.id}"]`);
      if (!hint) continue;
      hint.textContent = allocationMode === 'amount'
        ? `${allocationPercent(account.id).toFixed(1)}% del salario`
        : `${money(state.distribution.allocations[account.id] || 0)} al mes`;
    }
  }

  function openAllocationForm(accountId) {
    const account = state.accounts.find(item => item.id === accountId);
    if (!account || account.isDaily) return;
    editingAllocationAccountId = accountId;
    allocationDialogMode = allocationMode;
    $('#allocation-dialog-title').textContent = `Editar ${account.name}`;
    $('#allocation-dialog-account').textContent = account.isDebt ? 'Abono planeado de deuda' : 'Aportación informativa mensual';
    updateAllocationDialogMode();
    $('#allocation-dialog').showModal();
  }

  function updateAllocationDialogMode() {
    const accountId = editingAllocationAccountId;
    const amount = Number(state.distribution.allocations[accountId]) || 0;
    $$('.allocation-dialog-mode [data-dialog-mode]').forEach(button => {
      button.classList.toggle('is-selected', button.dataset.dialogMode === allocationDialogMode);
    });
    $('#allocation-edit-label').firstChild.textContent = allocationDialogMode === 'amount' ? 'Importe mensual' : 'Porcentaje del salario';
    $('#allocation-edit-suffix').textContent = allocationDialogMode === 'amount' ? 'MXN' : '%';
    $('#allocation-edit-value').value = allocationDialogMode === 'amount'
      ? String(amount).replace('.', ',')
      : allocationPercent(accountId).toFixed(2).replace('.', ',');
    updateAllocationDialogPreview();
  }

  function updateAllocationDialogPreview() {
    const amount = parseAmount($('#allocation-edit-value').value) || 0;
    const salary = Number(state.distribution.salary) || 0;
    const equivalent = allocationDialogMode === 'amount' ? amount : salary * amount / 100;
    const percentage = salary > 0 ? (equivalent / salary) * 100 : 0;
    $('#allocation-dialog-preview').textContent = allocationDialogMode === 'amount'
      ? `${percentage.toFixed(1)}% del salario · ${money(amount)} al mes`
      : `${money(equivalent)} al mes`;
  }

  function saveAllocation(event) {
    event.preventDefault();
    const account = state.accounts.find(item => item.id === editingAllocationAccountId);
    const enteredValue = parseAmount($('#allocation-edit-value').value);
    if (!account || account.isDaily || enteredValue === null || enteredValue < 0) return;
    state.distribution.allocations[account.id] = allocationDialogMode === 'percent'
      ? Math.round((state.distribution.salary * enteredValue / 100 + Number.EPSILON) * 100) / 100
      : enteredValue;
    saveDistribution();
    $('#allocation-dialog').close();
    renderDistribution();
    showToast('Distribución actualizada');
  }

  function render() {
    renderHome();
    renderAnalysis();
    renderHistory();
    renderDistribution();
  }

  function navigate(view) {
    $$('.screen').forEach(screen => {
      const visible = screen.id === `screen-${view}`;
      screen.hidden = !visible;
      screen.classList.toggle('is-visible', visible);
    });
    $$('[data-view]').forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (view === 'analysis') renderAnalysis();
    if (view === 'history') renderHistory();
    if (view === 'distribution') renderDistribution();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2300);
  }

  function renderAccountOptions(selectedId, excludedId = null) {
    return state.accounts.filter(account => account.id !== excludedId)
      .map(account => `<option value="${escapeHTML(account.id)}">${escapeHTML(account.name)}${account.isDebt ? ' (deuda)' : ''}</option>`).join('');
  }

  function renderCategoryOptions(selected) {
    $('#movement-category').innerHTML = ROOT_CATEGORIES.map(parent => {
      const children = state.categories.filter(category => category.parent === parent);
      if (!children.length) return '';
      return `<optgroup label="${escapeHTML(parent)}">${children.map(category => {
        const label = category.group ? `${category.group} · ${category.name}` : category.name;
        return `<option value="${escapeHTML(category.name)}">${escapeHTML(label)}</option>`;
      }).join('')}</optgroup>`;
    }).join('');
    if (state.categories.some(category => category.name === selected)) $('#movement-category').value = selected;
  }

  function updateDestinationOptions(selected) {
    const sourceId = $('#movement-account').value;
    $('#movement-destination').innerHTML = renderAccountOptions(selected, sourceId);
    const valid = state.accounts.some(account => account.id === selected && account.id !== sourceId);
    if (valid) $('#movement-destination').value = selected;
    else $('#movement-destination').value = state.accounts.find(account => account.id !== sourceId)?.id || '';
  }

  function populateMovementForm(movement = null, kind = 'expense') {
    editingMovementId = movement?.id || null;
    movementKind = movement?.kind || kind;
    $('#movement-title').value = movement?.title || '';
    $('#movement-amount').value = movement ? String(movement.amount).replace('.', ',') : '';
    $('#movement-date').value = movement?.date || new Date().toISOString().slice(0, 10);
    $('#movement-account').innerHTML = renderAccountOptions(movement?.accountId);
    $('#movement-account').value = movement?.accountId || state.accounts[0]?.id || '';
    updateDestinationOptions(movement?.destinationAccountId);
    renderCategoryOptions(movement?.category || state.categories[0]?.name);
    $('#income-category').value = INCOME_CATEGORIES.includes(movement?.category) ? movement.category : 'Salario';
    updateMovementKindControls();
    $('#movement-error').hidden = true;
    $('#category-inline-form').hidden = true;
    $('#new-category-name').value = '';
    $('#save-movement').disabled = state.accounts.length === 0 || (movementKind === 'transfer' && state.accounts.length < 2);
    movementDialog.showModal();
    setTimeout(() => $('#movement-title').focus(), 40);
  }

  function updateMovementKindControls() {
    $$('.type-option').forEach(button => button.classList.toggle('is-selected', button.dataset.kind === movementKind));
    $('#category-field').hidden = movementKind !== 'expense';
    $('#income-category-field').hidden = movementKind !== 'income';
    $('#destination-field').hidden = movementKind !== 'transfer';
    $('#source-account-label').firstChild.textContent = movementKind === 'transfer' ? 'Cuenta de origen' : 'Cuenta';
    $('#movement-dialog-title').textContent = editingMovementId ? 'Editar movimiento' : movementKind === 'income' ? 'Nuevo ingreso' : movementKind === 'transfer' ? 'Mover dinero' : 'Nuevo gasto';
    if (movementKind === 'transfer') updateDestinationOptions($('#movement-destination').value);
  }

  function openAccountForm(accountId = null) {
    const account = state.accounts.find(item => item.id === accountId);
    editingAccountId = account?.id || null;
    $('#account-dialog-title').textContent = account ? account.isDebt ? 'Editar deuda' : 'Editar cuenta' : 'Nueva cuenta';
    $('#account-name').value = account?.name || '';
    $('#account-name').disabled = false;
    $('#account-name-label').firstChild.textContent = account?.isDebt ? 'Nombre de la deuda' : 'Nombre de la cuenta';
    $('#account-type').value = account?.isDebt ? 'debt' : 'savings';
    $('#account-type-label').hidden = Boolean(account?.isDaily);
    $('#account-opening').placeholder = '0';
    $('#opening-label').firstChild.textContent = account?.isDebt ? 'Deuda inicial (se mostrará negativa)' : 'Saldo inicial';
    $('#account-opening').value = account ? String(account.openingBalance).replace('.', ',') : '';
    $('#account-error').hidden = true;
    const deleteButton = $('#delete-account');
    deleteButton.hidden = !account || account.isDaily;
    deleteButton.textContent = account && state.movements.some(item => item.accountId === account.id || item.destinationAccountId === account.id)
      ? 'Eliminar cuenta y movimientos asociados'
      : 'Eliminar cuenta';
    accountDialog.showModal();
    setTimeout(() => $('#account-name').focus(), 40);
  }

  function saveMovement(event) {
    event.preventDefault();
    const title = $('#movement-title').value.trim();
    const amount = parseAmount($('#movement-amount').value);
    const date = $('#movement-date').value;
    const accountId = $('#movement-account').value;
    const destinationAccountId = $('#movement-destination').value;
    const error = $('#movement-error');
    const validAccount = state.accounts.some(item => item.id === accountId);
    const validDestination = movementKind !== 'transfer' || (destinationAccountId && destinationAccountId !== accountId && state.accounts.some(item => item.id === destinationAccountId));
    if (!title || !date || amount === null || amount <= 0 || !validAccount || !validDestination) {
      error.textContent = movementKind === 'transfer'
        ? 'Completa concepto, importe y fecha; elige dos cuentas distintas.'
        : 'Completa el concepto, una fecha, un importe mayor que cero y una cuenta.';
      error.hidden = false;
      return;
    }
    const existing = state.movements.find(item => item.id === editingMovementId);
    const movement = {
      id: existing?.id || makeId(),
      title,
      amount,
      date,
      accountId,
      ...(movementKind === 'transfer' ? { destinationAccountId } : {}),
      kind: movementKind,
      ...(movementKind === 'expense' ? { category: $('#movement-category').value } : movementKind === 'income' ? { category: $('#income-category').value } : {}),
      createdAt: existing?.createdAt || new Date().toISOString()
    };
    if (existing) state.movements = state.movements.map(item => item.id === existing.id ? movement : item);
    else state.movements.push(movement);
    saveState();
    movementDialog.close();
    showToast(existing ? 'Movimiento actualizado' : movementKind === 'income' ? 'Ingreso registrado' : movementKind === 'transfer' ? 'Transferencia realizada' : 'Gasto registrado');
  }

  function saveAccount(event) {
    event.preventDefault();
    const name = $('#account-name').value.trim();
    const openingBalance = parseAmount($('#account-opening').value);
    const isDebt = $('#account-type').value === 'debt';
    const error = $('#account-error');
    if ((!name && !editingAccountId) || openingBalance === null || openingBalance < 0) {
      error.textContent = 'Escribe un nombre y un saldo inicial igual o mayor que cero.';
      error.hidden = false;
      return;
    }
    const existing = state.accounts.find(item => item.id === editingAccountId);
    if (name.toLocaleLowerCase() === 'cuenta diaria' && state.accounts.some(item => item.isDaily && item.id !== editingAccountId)) {
      error.textContent = 'Ya existe una Cuenta diaria. Renombra esa cuenta en lugar de crear otra.';
      error.hidden = false;
      return;
    }
    if (state.accounts.some(item => item.id !== editingAccountId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      error.textContent = 'Ya existe una cuenta con ese nombre.';
      error.hidden = false;
      return;
    }
    if (name.toLocaleLowerCase() === 'cuenta diaria' && isDebt) {
      error.textContent = 'Cuenta diaria debe ser de ahorro porque recibe el restante del salario.';
      error.hidden = false;
      return;
    }
    if (existing) state.accounts = state.accounts.map(item => item.id === existing.id ? {
      ...item,
      name,
      isDebt: existing.isDaily ? false : isDebt,
      openingBalance,
      isDaily: Boolean(existing.isDaily || name.toLocaleLowerCase() === 'cuenta diaria')
    } : item);
    else state.accounts.push({ id: makeId(), name, openingBalance, isDebt, isDaily: name.toLocaleLowerCase() === 'cuenta diaria' });
    saveState();
    accountDialog.close();
    showToast(existing ? 'Cuenta actualizada' : 'Cuenta añadida');
  }

  function addCategory(event) {
    event.preventDefault();
    const input = $('#new-category-name');
    const name = input.value.trim();
    if (!name) return;
    if (state.categories.some(category => category.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      input.setCustomValidity('Esa subcategoría ya existe.');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    state.categories.push({ name, parent: $('#new-category-parent').value });
    state.categories.sort((a, b) => a.parent.localeCompare(b.parent, 'es') || a.name.localeCompare(b.name, 'es'));
    saveState();
    renderCategoryOptions(name);
    input.value = '';
    $('#category-inline-form').hidden = true;
    showToast('Subcategoría añadida');
  }

  function deleteMovement(id) {
    const movement = state.movements.find(item => item.id === id);
    if (!movement || !window.confirm(`¿Eliminar “${movement.title}”?`)) return;
    state.movements = state.movements.filter(item => item.id !== id);
    saveState();
    showToast('Movimiento eliminado');
  }

  function deleteAccount(id) {
    const account = state.accounts.find(item => item.id === id);
    if (!account || account.isDaily || state.accounts.length <= 1) return;
    const linkedMovements = state.movements.filter(item => item.accountId === id || item.destinationAccountId === id);
    const message = linkedMovements.length
      ? `¿Eliminar “${account.name}” y borrar también sus ${linkedMovements.length} movimientos asociados? Se recalcularán los saldos y resúmenes.`
      : `¿Eliminar la cuenta “${account.name}”?`;
    if (!window.confirm(message)) return;
    state.accounts = state.accounts.filter(item => item.id !== id);
    state.movements = state.movements.filter(item => item.accountId !== id && item.destinationAccountId !== id);
    delete state.distribution.allocations[id];
    saveState();
    showToast('Cuenta eliminada');
  }

  document.addEventListener('click', event => {
    const swipeAction = event.target.closest('.swipe-action');
    if (swipeAction) {
      swipeAction.closest('.swipe-row')?.classList.remove('is-swiped');
    } else if (!event.target.closest('.swipe-row')) {
      $$('.swipe-row.is-swiped').forEach(row => row.classList.remove('is-swiped'));
    }
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) return navigate(viewButton.dataset.view);
    const closeButton = event.target.closest('[data-close]');
    if (closeButton) return $(`#${closeButton.dataset.close}`).close();
    const editMovement = event.target.closest('[data-edit-movement]');
    if (editMovement) {
      const movement = state.movements.find(item => item.id === editMovement.dataset.editMovement);
      if (movement) populateMovementForm(movement);
      return;
    }
    const removeMovement = event.target.closest('[data-delete-movement]');
    if (removeMovement) return deleteMovement(removeMovement.dataset.deleteMovement);
    const editAccount = event.target.closest('[data-edit-account]');
    if (editAccount) return openAccountForm(editAccount.dataset.editAccount);
    const editAllocation = event.target.closest('[data-edit-allocation]');
    if (editAllocation) return openAllocationForm(editAllocation.dataset.editAllocation);
    const removeAccount = event.target.closest('[data-delete-account]');
    if (removeAccount) return deleteAccount(removeAccount.dataset.deleteAccount);
  });

  document.addEventListener('pointerdown', event => {
    const content = event.target.closest('.swipe-content');
    if (!content || event.target.closest('button, input, select')) return;
    swipePointerStart = { x: event.clientX, y: event.clientY, content };
  });
  document.addEventListener('pointerup', event => {
    if (!swipePointerStart) return;
    const deltaX = event.clientX - swipePointerStart.x;
    const deltaY = event.clientY - swipePointerStart.y;
    if (Math.abs(deltaX) > 42 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) {
      const currentRow = swipePointerStart.content.closest('.swipe-row');
      $$('.swipe-row.is-swiped').forEach(row => { if (row !== currentRow) row.classList.remove('is-swiped'); });
      if (deltaX < 0) currentRow.classList.add('is-swiped');
      else currentRow.classList.remove('is-swiped');
    }
    swipePointerStart = null;
  });
  document.addEventListener('pointercancel', () => { swipePointerStart = null; });

  $('#new-expense').addEventListener('click', () => populateMovementForm(null, 'expense'));
  $('#new-income').addEventListener('click', () => populateMovementForm(null, 'income'));
  $('#new-transfer').addEventListener('click', () => populateMovementForm(null, 'transfer'));
  $('#history-add').addEventListener('click', () => {
    if (!state.accounts.length) return showToast('Añade una cuenta antes de registrar un movimiento');
    populateMovementForm();
  });
  $('#new-account').addEventListener('click', () => openAccountForm());
  $('#movement-account').addEventListener('change', () => updateDestinationOptions());
  $('#movement-form').addEventListener('submit', saveMovement);
  $('#account-form').addEventListener('submit', saveAccount);
  $('#save-new-category').addEventListener('click', addCategory);
  $('#new-category-name').addEventListener('keydown', event => {
    if (event.key === 'Enter') addCategory(event);
  });
  document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1) event.preventDefault();
  }, { passive: false });
  $('#history-filter').addEventListener('change', renderHistory);
  $('#toggle-category-form').addEventListener('click', () => {
    const form = $('#category-inline-form');
    form.hidden = !form.hidden;
    if (!form.hidden) $('#new-category-name').focus();
  });
  $$('.type-option').forEach(button => button.addEventListener('click', () => {
    movementKind = button.dataset.kind;
    updateMovementKindControls();
  }));
  $('#previous-month').addEventListener('click', () => {
    reportMonth = new Date(reportMonth.getFullYear(), reportMonth.getMonth() - 1, 1);
    renderAnalysis();
  });
  $('#next-month').addEventListener('click', () => {
    reportMonth = new Date(reportMonth.getFullYear(), reportMonth.getMonth() + 1, 1);
    renderAnalysis();
  });
  $('#install-help').addEventListener('click', () => $('#install-dialog').showModal());
  $('#delete-account').addEventListener('click', () => {
    if (editingAccountId) {
      const id = editingAccountId;
      const account = state.accounts.find(item => item.id === id);
      if (!account || account.isDaily || state.accounts.length <= 1) return;
      accountDialog.close();
      deleteAccount(id);
    }
  });
  $('#salary-amount').addEventListener('input', event => {
    state.distribution.salary = parseAmount(event.target.value) || 0;
    saveDistribution();
    updateDistributionSummary();
  });
  $$('.allocation-mode-option').forEach(button => button.addEventListener('click', () => {
    allocationMode = button.dataset.allocationMode;
    renderDistribution();
  }));
  $('#allocation-form').addEventListener('submit', saveAllocation);
  $('#allocation-edit-value').addEventListener('input', updateAllocationDialogPreview);
  $$('.allocation-dialog-mode [data-dialog-mode]').forEach(button => button.addEventListener('click', () => {
    allocationDialogMode = button.dataset.dialogMode;
    updateAllocationDialogMode();
  }));

  for (const dialog of [movementDialog, accountDialog, $('#allocation-dialog'), $('#install-dialog')]) {
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  }

  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();