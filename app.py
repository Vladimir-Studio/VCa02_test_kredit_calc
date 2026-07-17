"""
Ипотечный калькулятор - Flask приложение
"""
from flask import Flask, render_template, request, jsonify, send_file
from datetime import datetime
from dateutil.relativedelta import relativedelta
import openpyxl
from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
from openpyxl.utils import get_column_letter
import io
import math

app = Flask(__name__)


def calculate_mortgage(loan_amount, term_months, annual_rate, early_payments=None):
    """
    Расчёт графика платежей по ипотеке
    
    Args:
        loan_amount: сумма кредита
        term_months: срок в месяцах
        annual_rate: годовая процентная ставка (в процентах)
        early_payments: список досрочных платежей [{month: int, year: int, amount: float, type: str}]
    
    Returns:
        dict с результатами расчёта
    """
    if early_payments is None:
        early_payments = []
    
    # Сортируем досрочные платежи по дате
    early_payments = sorted(early_payments, key=lambda x: (x['year'], x['month']))
    
    monthly_rate = annual_rate / 100 / 12 if annual_rate > 0 else 0
    
    # Расчёт аннуитетного платежа
    if monthly_rate > 0:
        annuity_payment = loan_amount * (monthly_rate * math.pow(1 + monthly_rate, term_months)) / \
                         (math.pow(1 + monthly_rate, term_months) - 1)
    else:
        annuity_payment = loan_amount / term_months
    
    balance = loan_amount
    schedule = []
    current_date = datetime.now()
    total_interest = 0
    total_paid = 0
    actual_term_months = 0
    current_annuity = annuity_payment
    
    early_payment_index = 0
    
    for month_num in range(1, term_months + 1):
        if balance <= 0:
            break
        
        payment_date = current_date + relativedelta(months=month_num - 1)
        
        # Проверяем досрочный платёж в этом месяце
        early_payment_amount = 0
        early_payment_type = None
        
        while early_payment_index < len(early_payments):
            ep = early_payments[early_payment_index]
            if ep['year'] == payment_date.year and ep['month'] == payment_date.month:
                early_payment_amount += ep['amount']
                early_payment_type = ep['type']
                early_payment_index += 1
            elif (ep['year'] < payment_date.year) or \
                 (ep['year'] == payment_date.year and ep['month'] < payment_date.month):
                early_payment_index += 1
            else:
                break
        
        # Расчёт процентов за месяц
        interest_payment = balance * monthly_rate
        
        # Основной долг (аннуитетный платёж минус проценты)
        principal_payment = min(current_annuity - interest_payment, balance)
        
        # Если остаток меньше аннуитетного платежа
        if current_annuity > balance + interest_payment:
            principal_payment = balance
            current_annuity = balance + interest_payment
        
        # Добавляем досрочный платёж к основному долгу
        total_principal = principal_payment + early_payment_amount
        if total_principal > balance:
            early_payment_amount = balance - principal_payment
            total_principal = balance
        
        new_balance = balance - total_principal
        
        # Записываем в график
        schedule.append({
            'month': month_num,
            'date': payment_date.strftime('%m.%Y'),
            'payment': round(current_annuity, 2),
            'principal': round(principal_payment, 2),
            'interest': round(interest_payment, 2),
            'early_payment': round(early_payment_amount, 2) if early_payment_amount > 0 else None,
            'balance': round(max(new_balance, 0), 2)
        })
        
        total_interest += interest_payment
        total_paid += current_annuity + early_payment_amount
        actual_term_months = month_num
        
        balance = new_balance
        
        # Пересчёт при досрочном платеже
        if early_payment_amount > 0 and balance > 0:
            remaining_months = term_months - month_num
            
            if early_payment_type == 'reduce_payment':
                # Уменьшаем платёж
                if monthly_rate > 0:
                    current_annuity = balance * (monthly_rate * math.pow(1 + monthly_rate, remaining_months)) / \
                                     (math.pow(1 + monthly_rate, remaining_months) - 1)
                else:
                    current_annuity = balance / remaining_months
            elif early_payment_type == 'reduce_term':
                # Уменьшаем срок (платёж остаётся прежним)
                # Пересчитываем количество оставшихся месяцев
                if monthly_rate > 0:
                    # Логарифмическая формула для расчёта нового срока
                    if current_annuity > balance * monthly_rate:
                        new_remaining_months = math.log(current_annuity / (current_annuity - balance * monthly_rate)) / \
                                              math.log(1 + monthly_rate)
                        remaining_months = math.ceil(new_remaining_months)
                else:
                    remaining_months = math.ceil(balance / current_annuity)
                
                # Обновляем общий срок
                term_months = month_num + remaining_months
    
    return {
        'loan_amount': loan_amount,
        'term_months': actual_term_months,
        'original_term_months': term_months,
        'annual_rate': annual_rate,
        'monthly_payment': round(current_annuity, 2),
        'total_interest': round(total_interest, 2),
        'total_paid': round(total_paid, 2),
        'overpayment': round(total_interest, 2),
        'schedule': schedule
    }


@app.route('/')
def index():
    """Главная страница"""
    return render_template('index.html')


@app.route('/calculate', methods=['POST'])
def calculate():
    """API для расчёта ипотеки"""
    try:
        data = request.get_json()
        
        # Валидация данных
        loan_amount = float(data.get('loan_amount', 0))
        term_years = int(data.get('term_years', 0))
        term_months = int(data.get('term_months', 0))
        annual_rate = float(data.get('annual_rate', 0))
        zero_percent = data.get('zero_percent', False)
        installment = data.get('installment', False)
        early_payments = data.get('early_payments', [])
        
        # Валидация
        errors = []
        
        if loan_amount <= 0:
            errors.append('Сумма кредита должна быть положительным числом')
        
        total_months = term_years * 12 + term_months
        if total_months <= 0:
            errors.append('Срок кредита должен быть указан')
        if total_months > 600:  # 50 лет
            errors.append('Срок кредита не может превышать 50 лет')
        
        if not installment and not zero_percent and annual_rate < 0:
            errors.append('Процентная ставка не может быть отрицательной')
        if not installment and not zero_percent and annual_rate > 50:
            errors.append('Процентная ставка не может превышать 50%')
        
        # Валидация досрочных платежей
        for i, ep in enumerate(early_payments):
            if ep.get('amount', 0) <= 0:
                errors.append(f'Досрочный платёж #{i+1}: сумма должна быть положительной')
            if not ep.get('month') or not ep.get('year'):
                errors.append(f'Досрочный платёж #{i+1}: укажите дату')
        
        if errors:
            return jsonify({'success': False, 'errors': errors}), 400
        
        # Если рассрочка или нулевой процент - ставка 0
        if installment or zero_percent:
            annual_rate = 0
        
        # Подготовка досрочных платежей
        processed_early_payments = []
        for ep in early_payments:
            processed_early_payments.append({
                'month': int(ep['month']),
                'year': int(ep['year']),
                'amount': float(ep['amount']),
                'type': ep['type']
            })
        
        # Расчёт
        result = calculate_mortgage(loan_amount, total_months, annual_rate, processed_early_payments)
        
        return jsonify({'success': True, 'result': result})
    
    except Exception as e:
        return jsonify({'success': False, 'errors': [f'Ошибка сервера: {str(e)}']}), 500


@app.route('/export_excel', methods=['POST'])
def export_excel():
    """Экспорт графика платежей в Excel"""
    try:
        data = request.get_json()
        result = data.get('result', {})
        
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'График платежей'
        
        # Стили
        header_font = Font(name='Times New Roman', size=12, bold=True, color='FFFFFF')
        header_fill = PatternFill(start_color='8B0000', end_color='8B0000', fill_type='solid')
        header_alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        
        cell_font = Font(name='Times New Roman', size=11)
        cell_alignment = Alignment(horizontal='right', vertical='center')
        
        thin_border = Border(
            left=Side(style='thin'),
            right=Side(style='thin'),
            top=Side(style='thin'),
            bottom=Side(style='thin')
        )
        
        gold_fill = PatternFill(start_color='FFD700', end_color='FFD700', fill_type='solid')
        
        # Заголовок
        ws.merge_cells('A1:G1')
        title_cell = ws['A1']
        title_cell.value = 'График платежей по ипотечному кредиту'
        title_cell.font = Font(name='Times New Roman', size=16, bold=True, color='8B0000')
        title_cell.alignment = Alignment(horizontal='center', vertical='center')
        ws.row_dimensions[1].height = 30
        
        # Итоговая информация
        ws['A3'] = 'Сумма кредита:'
        ws['B3'] = f"{result.get('loan_amount', 0):,.0f} ₽"
        ws['A4'] = 'Срок кредита:'
        ws['B4'] = f"{result.get('term_months', 0)} мес."
        ws['A5'] = 'Процентная ставка:'
        ws['B5'] = f"{result.get('annual_rate', 0)}% годовых"
        ws['A6'] = 'Ежемесячный платёж:'
        ws['B6'] = f"{result.get('monthly_payment', 0):,.2f} ₽"
        ws['A7'] = 'Общая переплата:'
        ws['B7'] = f"{result.get('overpayment', 0):,.2f} ₽"
        ws['A8'] = 'Итого к выплате:'
        ws['B8'] = f"{result.get('total_paid', 0):,.2f} ₽"
        
        for row in range(3, 9):
            ws[f'A{row}'].font = Font(name='Times New Roman', size=11, bold=True)
            ws[f'B{row}'].font = cell_font
        
        # Заголовки таблицы
        headers = ['Месяц', 'Дата', 'Платёж', 'Основной долг', 'Проценты', 'Досрочный платёж', 'Остаток долга']
        header_row = 10
        
        for col, header in enumerate(headers, 1):
            cell = ws.cell(row=header_row, column=col, value=header)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = header_alignment
            cell.border = thin_border
        
        ws.row_dimensions[header_row].height = 25
        
        # Данные графика
        schedule = result.get('schedule', [])
        
        for i, payment in enumerate(schedule):
            row = header_row + 1 + i
            
            ws.cell(row=row, column=1, value=payment['month']).border = thin_border
            ws.cell(row=row, column=2, value=payment['date']).border = thin_border
            ws.cell(row=row, column=3, value=payment['payment']).border = thin_border
            ws.cell(row=row, column=4, value=payment['principal']).border = thin_border
            ws.cell(row=row, column=5, value=payment['interest']).border = thin_border
            
            early = payment.get('early_payment')
            ws.cell(row=row, column=6, value=early if early else '-').border = thin_border
            
            ws.cell(row=row, column=7, value=payment['balance']).border = thin_border
            
            for col in range(1, 8):
                cell = ws.cell(row=row, column=col)
                cell.font = cell_font
                cell.alignment = cell_alignment
                
                # Подсветка строк с досрочными платежами
                if early:
                    cell.fill = gold_fill
        
        # Ширина столбцов
        column_widths = [10, 12, 15, 15, 15, 18, 18]
        for i, width in enumerate(column_widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = width
        
        # Сохранение в буфер
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        
        return send_file(
            output,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name='mortgage_schedule.xlsx'
        )
    
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


if __name__ == '__main__':
    app.run(debug=True)
