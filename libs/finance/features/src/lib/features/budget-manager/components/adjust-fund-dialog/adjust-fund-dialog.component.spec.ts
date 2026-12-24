import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BudgetStore, DepartmentFundViewItem } from '@school-expense-ecosystem/finance/data-access';
import {
  BudgetReferenceDocType,
  DepartmentFundStatus,
} from '@school-expense-ecosystem/finance/types';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import { of } from 'rxjs';
import {
  AdjustFundDialogComponent,
  AdjustFundDialogData,
} from './adjust-fund-dialog.component';

describe('AdjustFundDialogComponent', () => {
  const baseFund: DepartmentFundViewItem = {
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    facultyName: 'Faculty of IT',
    year: 2026,
    totalBudget: 100000,
    allocatedBudget: 50000,
    remainingBudget: 50000,
    utilizationRate: 50,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  let component: AdjustFundDialogComponent;
  let fixture: ComponentFixture<AdjustFundDialogComponent>;
  let dialogRefMock: { close: jest.Mock };
  let budgetStoreMock: {
    isMutating: ReturnType<typeof signal<boolean>>;
    adjustFund: jest.Mock;
  };

  const setup = async (data: AdjustFundDialogData) => {
    dialogRefMock = { close: jest.fn() };
    budgetStoreMock = {
      isMutating: signal(false),
      adjustFund: jest.fn(() => of(data.fund)),
    };

    await TestBed.configureTestingModule({
      imports: [
        AdjustFundDialogComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: dialogRefMock },
        { provide: BudgetStore, useValue: budgetStoreMock },
        { provide: MatSnackBar, useValue: { open: jest.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdjustFundDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('should create', async () => {
    await setup({ fund: baseFund, initialMode: 'TOP_UP' });
    expect(component).toBeTruthy();
  });

  it('falls back to TOP_UP when DEDUCTION is requested with zero remaining balance', async () => {
    await setup({
      fund: { ...baseFund, allocatedBudget: 100000, remainingBudget: 0 },
      initialMode: 'DEDUCTION',
    });

    expect(component.selectedMode()).toBe('TOP_UP');
    expect(component.canDeduct()).toBe(false);
  });

  it('invalidates deduction amount exceeding remainingBudget', async () => {
    await setup({ fund: baseFund, initialMode: 'DEDUCTION' });

    component.form.controls.amount.setValue(60000);
    expect(component.form.controls.amount.hasError('max')).toBe(true);

    component.form.controls.amount.setValue(40000);
    expect(component.form.controls.amount.valid).toBe(true);
  });

  it('keeps dirty shared docType across modes and resets disallowed docType', async () => {
    await setup({ fund: baseFund, initialMode: 'TOP_UP' });

    component.form.controls.referenceDocType.setValue(BudgetReferenceDocType.OFFICIAL_DISPATCH);
    component.form.controls.referenceDocType.markAsDirty();
    component.form.controls.mode.setValue('DEDUCTION');
    expect(component.form.controls.referenceDocType.value).toBe(
      BudgetReferenceDocType.OFFICIAL_DISPATCH
    );

    component.form.controls.referenceDocType.setValue(BudgetReferenceDocType.SETTLEMENT_REPORT);
    component.form.controls.referenceDocType.markAsDirty();
    component.form.controls.mode.setValue('TOP_UP');
    expect(component.form.controls.referenceDocType.value).toBe(
      BudgetReferenceDocType.OFFICIAL_MEMO
    );
  });

  it('submits trimmed adjustment payload only after review and confirmation', async () => {
    await setup({ fund: baseFund, initialMode: 'TOP_UP' });

    component.form.patchValue({
      amount: 15000,
      referenceDocNo: '  QD-202  ',
      reason: '  Extra funding  ',
    });

    component.openReviewCard();
    component.onSubmit();
    expect(budgetStoreMock.adjustFund).not.toHaveBeenCalled();

    component.isConfirmed.set(true);
    component.onSubmit();

    expect(budgetStoreMock.adjustFund).toHaveBeenCalledWith(baseFund.fundId, 'TOP_UP', {
      amount: 15000,
      referenceDocType: BudgetReferenceDocType.OFFICIAL_MEMO,
      referenceDocNo: 'QD-202',
      reason: 'Extra funding',
    });
    expect(dialogRefMock.close).toHaveBeenCalledWith(true);
  });
});