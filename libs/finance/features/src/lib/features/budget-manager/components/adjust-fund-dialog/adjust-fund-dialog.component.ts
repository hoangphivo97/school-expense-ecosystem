import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { BudgetStore, DepartmentFundViewItem } from '@school-expense-ecosystem/finance/data-access';
import { ALLOWED_BUDGET_DOC_TYPES } from '@school-expense-ecosystem/finance/types';
import { BudgetMutationLayoutComponent } from '@school-expense-ecosystem/finance/ui';


export type FundAdjustmentMode = 'TOP_UP' | 'DEDUCTION';

export interface AdjustFundDialogData {
  fund: DepartmentFundViewItem;
  initialMode?: FundAdjustmentMode;
}

@Component({
  selector: 'lib-adjust-fund-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    TranslocoModule,
    BudgetMutationLayoutComponent,
    MatTooltip
  ],
  templateUrl: './adjust-fund-dialog.component.html',
  styleUrl: './adjust-fund-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdjustFundDialogComponent {
  readonly dialogRef = inject(MatDialogRef<AdjustFundDialogComponent, boolean>);
  readonly data = inject<AdjustFundDialogData>(MAT_DIALOG_DATA);
  readonly budgetStore = inject(BudgetStore);

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly submitError = signal<string | null>(null);
  readonly isReviewing = signal<boolean>(false);
  readonly isConfirmed = signal<boolean>(false);
  readonly isDeduction = computed(() => this.selectedMode() === 'DEDUCTION');

  readonly canDeduct = computed(() => this.data.fund.remainingBudget > 0);

  readonly headerIcon = computed(() =>
    this.isDeduction() ? 'remove_circle_outline' : 'add_circle_outline'
  );

  readonly dialogTitleKey = computed(() =>
    this.isDeduction()
      ? 'finance.budgetManager.dialogs.adjust.deductTitle'
      : 'finance.budgetManager.dialogs.adjust.topUpTitle'
  );

  readonly themeVariant = computed<'success' | 'warning'>(() =>
    this.isDeduction() ? 'warning' : 'success'
  );

  private readonly resolvedInitialMode: FundAdjustmentMode =
    this.data.initialMode === 'DEDUCTION' && this.data.fund.remainingBudget > 0
      ? 'DEDUCTION'
      : 'TOP_UP';

  readonly form = this.fb.group({
    mode: [this.resolvedInitialMode, [Validators.required]],
    amount: [10000, [Validators.required, Validators.min(1)]],
    referenceDocType: [
      ALLOWED_BUDGET_DOC_TYPES[this.resolvedInitialMode][0],
      [Validators.required],
    ],
    referenceDocNo: ['', [Validators.required, Validators.minLength(3)]],
    reason: ['', [Validators.required, Validators.minLength(5)]],
  });

  readonly selectedMode = toSignal(this.form.controls.mode.valueChanges, {
    initialValue: this.form.controls.mode.value,
  });

  private readonly amountInput = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: this.form.controls.amount.value,
  });

  readonly adjustmentAmount = computed(() => {
    const raw = Number(this.amountInput());
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  });

  readonly projectedTotalBudget = computed(() => {
    const delta = this.adjustmentAmount();
    return this.isDeduction()
      ? Math.max(0, this.data.fund.totalBudget - delta)
      : this.data.fund.totalBudget + delta;
  });

  readonly projectedRemainingBudget = computed(() => {
    const delta = this.adjustmentAmount();
    return this.isDeduction()
      ? Math.max(0, this.data.fund.remainingBudget - delta)
      : this.data.fund.remainingBudget + delta;
  });

  readonly allowedDocTypes = computed(() => ALLOWED_BUDGET_DOC_TYPES[this.selectedMode()]);

  constructor() {
    this.syncAmountValidators(this.resolvedInitialMode);

    this.form.controls.mode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((mode) => {
        this.syncAmountValidators(mode);
        this.syncReferenceDocType(mode);
      });
  }

  openReviewCard(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitError.set(null);
    this.isConfirmed.set(false);
    this.form.disable({ emitEvent: false });
    this.isReviewing.set(true);
  }

  returnToPrimaryCard(): void {
    if (this.budgetStore.isMutating()) return;

    this.isReviewing.set(false);
    this.isConfirmed.set(false);
    this.submitError.set(null);
    this.form.enable({ emitEvent: false });
  }

  onSubmit(): void {
    if (!this.isReviewing()) {
      this.openReviewCard();
      return;
    }

    if (!this.isConfirmed() || this.budgetStore.isMutating()) {
      return;
    }

    this.submitError.set(null);
    const raw = this.form.getRawValue();

    this.budgetStore
      .adjustFund(this.data.fund.fundId, raw.mode, {
        amount: Number(raw.amount),
        referenceDocType: raw.referenceDocType,
        referenceDocNo: raw.referenceDocNo.trim(),
        reason: raw.reason.trim(),
      })
      .subscribe({
        next: () => {
          const successKey =
            raw.mode === 'DEDUCTION'
              ? 'finance.budgetManager.notifications.deductionSuccess'
              : 'finance.budgetManager.notifications.topUpSuccess';
          this.snackBar.open(this.transloco.translate(successKey), undefined, {
            duration: 3000,
          });
          this.dialogRef.close(true);
        },
        error: (err: unknown) => {
          this.submitError.set(this.resolveErrorMessage(err));
        },
      });
  }

  private syncAmountValidators(mode: FundAdjustmentMode): void {
    const amountCtrl = this.form.controls.amount;
    if (mode === 'DEDUCTION') {
      amountCtrl.setValidators([
        Validators.required,
        Validators.min(1),
        Validators.max(this.data.fund.remainingBudget),
      ]);
    } else {
      amountCtrl.setValidators([Validators.required, Validators.min(1)]);
    }
    amountCtrl.updateValueAndValidity({ emitEvent: false });
  }

  private resolveErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.message === 'string') {
      return err.error.message;
    }
    return this.transloco.translate('finance.budgetManager.errors.mutationFailed');
  }

  private syncReferenceDocType(mode: FundAdjustmentMode): void {
    const docTypeCtrl = this.form.controls.referenceDocType;
    const allowed = ALLOWED_BUDGET_DOC_TYPES[mode];

    // Keep user's explicit choice if still valid for the new mode; otherwise apply default
    if (docTypeCtrl.dirty && allowed.includes(docTypeCtrl.value)) {
      return;
    }

    docTypeCtrl.setValue(allowed[0], { emitEvent: false });
    docTypeCtrl.markAsPristine();
  }
}