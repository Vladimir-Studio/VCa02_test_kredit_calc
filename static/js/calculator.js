/**
 * Ипотечный калькулятор - JavaScript
 */

// DOM элементы
const calculatorForm = document.getElementById('calculatorForm');
const loanAmountInput = document.getElementById('loanAmount');
const termYearsInput = document.getElementById('termYears');
const termMonthsInput = document.getElementById('termMonths');
const annualRateInput = document.getElementById('annualRate');
const zeroPercentCheckbox = document.getElementById('zeroPercent');
const installmentBtn = document.getElementById('installmentBtn');
const rateSection = document.getElementById('rateSection');
const addEarlyPaymentBtn = document.getElementById('addEarlyPayment');
const earlyPaymentsContainer = document.getElementById('earlyPaymentsContainer');
const resultsPanel = document.getElementById('resultsPanel');
const exportExcelBtn = document.getElementById('exportExcelBtn');
const notificationContainer = document.getElementById('notificationContainer');

// Состояние
let currentResult = null;
let earlyPaymentCount = 0;
let isInstallmentMode = false;
let previousRate = '';
let debounceTimer = null;

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    setDefaultValues();
});

/**
 * Установка значений по умолчанию
 */
function setDefaultValues() {
    loanAmountInput.value = 3000000;
    termYearsInput.value = 20;
    termMonthsInput.value = 0;
    annualRateInput.value = 12;
}

/**
 * Настройка обработчиков событий
 */
function setupEventListeners() {
    // Форма
    calculatorForm.addEventListener('submit', handleSubmit);
    
    // Чекбокс 0%
    zeroPercentCheckbox.addEventListener('change', handleZeroPercentChange);
    
    // Кнопка рассрочки
    installmentBtn.addEventListener('click', handleInstallmentToggle);
    
    // Добавление досрочного платежа
    addEarlyPaymentBtn.addEventListener('click', addEarlyPayment);
    
    // Экспорт в Excel
    exportExcelBtn.addEventListener('click', exportToExcel);
    
    // Автоматический пересчёт при изменении полей
    const inputs = [loanAmountInput, termYearsInput, termMonthsInput, annualRateInput];
    inputs.forEach(input => {
        input.addEventListener('input', debounce(autoCalculate, 500));
    });
}

/**
 * Обработка чекбокса "0% годовых"
 */
function handleZeroPercentChange() {
    if (zeroPercentCheckbox.checked) {
        previousRate = annualRateInput.value;
        annualRateInput.value = 0;
        annualRateInput.disabled = true;
    } else {
        annualRateInput.value = previousRate || '';
        annualRateInput.disabled = false;
    }
    autoCalculate();
}

/**
 * Обработка кнопки "Рассрочка"
 */
function handleInstallmentToggle() {
    isInstallmentMode = !isInstallmentMode;
    
    if (isInstallmentMode) {
        rateSection.classList.add('hidden');
        installmentBtn.classList.add('active');
        zeroPercentCheckbox.disabled = true;
    } else {
        rateSection.classList.remove('hidden');
        installmentBtn.classList.remove('active');
        zeroPercentCheckbox.disabled = false;
    }
    autoCalculate();
}

/**
 * Добавление досрочного платежа
 */
function addEarlyPayment() {
    earlyPaymentCount++;
    
    const card = document.createElement('div');
    card.className = 'early-payment-card';
    card.id = `earlyPayment${earlyPaymentCount}`;
    
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();
    
    card.innerHTML = `
        <div class="early-payment-header">
            <span class="early-payment-number">Платёж #${earlyPaymentCount}</span>
            <button type="button" class="remove-early-payment" onclick="removeEarlyPayment(${earlyPaymentCount})">×</button>
        </div>
        <div class="early-payment-fields">
            <div>
                <label class="field-label">Месяц</label>
                <select name="earlyMonth_${earlyPaymentCount}" required>
                    ${generateMonthOptions(currentMonth)}
                </select>
            </div>
            <div>
                <label class="field-label">Год</label>
                <select name="earlyYear_${earlyPaymentCount}" required>
                    ${generateYearOptions(currentYear)}
                </select>
            </div>
            <div class="field-full">
                <label class="field-label">Сумма (₽)</label>
                <input type="number" 
                       name="earlyAmount_${earlyPaymentCount}" 
                       placeholder="Сумма досрочного платежа"
                       min="1"
                       step="1000"
                       required>
            </div>
            <div class="field-full">
                <label class="field-label">Тип влияния</label>
                <select name="earlyType_${earlyPaymentCount}" required>
                    <option value="reduce_payment">Уменьшить платёж</option>
                    <option value="reduce_term">Уменьшить срок</option>
                </select>
            </div>
        </div>
    `;
    
    earlyPaymentsContainer.appendChild(card);
    
    // Добавляем обработчики для автоматического пересчёта
    const inputs = card.querySelectorAll('input, select');
    inputs.forEach(input => {
        input.addEventListener('change', autoCalculate);
        input.addEventListener('input', autoCalculate);
    });
}

/**
 * Генерация опций месяцев
 */
function generateMonthOptions(selectedMonth) {
    const months = [
        'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
        'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
    ];
    
    return months.map((name, index) => {
        const value = index + 1;
        const selected = value === selectedMonth ? 'selected' : '';
        return `<option value="${value}" ${selected}>${name}</option>`;
    }).join('');
}

/**
 * Генерация опций годов
 */
function generateYearOptions(selectedYear) {
    const currentYear = new Date().getFullYear();
    const years = [];
    
    for (let year = currentYear; year <= currentYear + 50; year++) {
        const selected = year === selectedYear ? 'selected' : '';
        years.push(`<option value="${year}" ${selected}>${year}</option>`);
    }
    
    return years.join('');
}

/**
 * Удаление досрочного платежа
 */
function removeEarlyPayment(id) {
    const card = document.getElementById(`earlyPayment${id}`);
    if (card) {
        card.remove();
        autoCalculate();
    }
}

/**
 * Сбор данных досрочных платежей
 */
function collectEarlyPayments() {
    const cards = earlyPaymentsContainer.querySelectorAll('.early-payment-card');
    const payments = [];
    
    cards.forEach(card => {
        const monthSelect = card.querySelector('select[name^="earlyMonth"]');
        const yearSelect = card.querySelector('select[name^="earlyYear"]');
        const amountInput = card.querySelector('input[name^="earlyAmount"]');
        const typeSelect = card.querySelector('select[name^="earlyType"]');
        
        if (monthSelect && yearSelect && amountInput && typeSelect) {
            const amount = parseFloat(amountInput.value);
            if (amount > 0) {
                payments.push({
                    month: parseInt(monthSelect.value),
                    year: parseInt(yearSelect.value),
                    amount: amount,
                    type: typeSelect.value
                });
            }
        }
    });
    
    return payments;
}

/**
 * Валидация формы
 */
function validateForm() {
    const errors = [];
    
    // Сумма кредита
    const loanAmount = parseFloat(loanAmountInput.value);
    if (!loanAmount || loanAmount <= 0) {
        errors.push('Введите сумму кредита');
        loanAmountInput.classList.add('error');
    } else {
        loanAmountInput.classList.remove('error');
    }
    
    // Срок
    const termYears = parseInt(termYearsInput.value) || 0;
    const termMonths = parseInt(termMonthsInput.value) || 0;
    const totalMonths = termYears * 12 + termMonths;
    
    if (totalMonths <= 0) {
        errors.push('Укажите срок кредита');
    } else if (totalMonths > 600) {
        errors.push('Срок кредита не может превышать 50 лет');
    }
    
    // Процентная ставка (если не рассрочка и не 0%)
    if (!isInstallmentMode && !zeroPercentCheckbox.checked) {
        const rate = parseFloat(annualRateInput.value);
        if (rate < 0) {
            errors.push('Процентная ставка не может быть отрицательной');
        } else if (rate > 50) {
            errors.push('Процентная ставка не может превышать 50%');
        }
    }
    
    // Валидация досрочных платежей
    const cards = earlyPaymentsContainer.querySelectorAll('.early-payment-card');
    cards.forEach((card, index) => {
        const amountInput = card.querySelector('input[name^="earlyAmount"]');
        const amount = parseFloat(amountInput?.value);
        if (amountInput && amount < 0) {
            errors.push(`Досрочный платёж #${index + 1}: сумма должна быть положительной`);
        }
    });
    
    return errors;
}

/**
 * Обработка отправки формы
 */
async function handleSubmit(e) {
    e.preventDefault();
    
    const errors = validateForm();
    if (errors.length > 0) {
        showNotification(errors.join('<br>'), 'error');
        return;
    }
    
    await calculate();
}

/**
 * Автоматический расчёт
 */
async function autoCalculate() {
    const errors = validateForm();
    if (errors.length > 0) {
        return;
    }
    
    await calculate();
}

/**
 * Расчёт ипотеки
 */
async function calculate() {
    const data = {
        loan_amount: parseFloat(loanAmountInput.value),
        term_years: parseInt(termYearsInput.value) || 0,
        term_months: parseInt(termMonthsInput.value) || 0,
        annual_rate: parseFloat(annualRateInput.value) || 0,
        zero_percent: zeroPercentCheckbox.checked,
        installment: isInstallmentMode,
        early_payments: collectEarlyPayments()
    };
    
    try {
        const response = await fetch('/calculate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        });
        
        const result = await response.json();
        
        if (result.success) {
            currentResult = result.result;
            displayResults(result.result);
        } else {
            showNotification(result.errors.join('<br>'), 'error');
        }
    } catch (error) {
        showNotification('Ошибка соединения с сервером', 'error');
        console.error('Error:', error);
    }
}

/**
 * Отображение результатов
 */
function displayResults(result) {
    resultsPanel.classList.remove('hidden');
    
    // Итоговые метрики
    document.getElementById('metricLoanAmount').textContent = formatCurrency(result.loan_amount);
    document.getElementById('metricTerm').textContent = `${result.term_months} мес.`;
    document.getElementById('metricPayment').textContent = formatCurrency(result.monthly_payment);
    document.getElementById('metricRate').textContent = `${result.annual_rate}%`;
    document.getElementById('metricOverpayment').textContent = formatCurrency(result.overpayment);
    document.getElementById('metricTotal').textContent = formatCurrency(result.total_paid);
    
    // Таблица
    const tbody = document.getElementById('scheduleBody');
    tbody.innerHTML = '';
    
    result.schedule.forEach(payment => {
        const row = document.createElement('tr');
        const hasEarlyPayment = payment.early_payment && payment.early_payment > 0;
        
        if (hasEarlyPayment) {
            row.classList.add('has-early-payment');
        }
        
        row.innerHTML = `
            <td>${payment.month}</td>
            <td>${payment.date}</td>
            <td>${formatCurrency(payment.payment)}</td>
            <td>${formatCurrency(payment.principal)}</td>
            <td>${formatCurrency(payment.interest)}</td>
            <td>${payment.early_payment ? formatCurrency(payment.early_payment) : '-'}</td>
            <td>${formatCurrency(payment.balance)}</td>
        `;
        
        tbody.appendChild(row);
    });
    
    // Прокрутка к результатам
    resultsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Экспорт в Excel
 */
async function exportToExcel() {
    if (!currentResult) {
        showNotification('Сначала выполните расчёт', 'error');
        return;
    }
    
    try {
        const response = await fetch('/export_excel', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ result: currentResult })
        });
        
        if (!response.ok) {
            throw new Error('Ошибка экспорта');
        }
        
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mortgage_schedule.xlsx';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
        
        showNotification('Файл успешно скачан', 'success');
    } catch (error) {
        showNotification('Ошибка при экспорте файла', 'error');
        console.error('Error:', error);
    }
}

/**
 * Форматирование валюты
 */
function formatCurrency(value) {
    return new Intl.NumberFormat('ru-RU', {
        style: 'currency',
        currency: 'RUB',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(value);
}

/**
 * Показ уведомления
 */
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = message;
    
    notificationContainer.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 5000);
}

/**
 * Debounce функция
 */
function debounce(func, wait) {
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(debounceTimer);
            func(...args);
        };
        
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(later, wait);
    };
}
