import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { BudgetApiService, BudgetStore } from '@school-expense-ecosystem/finance/data-access';
import { BudgetReferenceDocType } from '@school-expense-ecosystem/finance/types';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { Faculty, FacultyId } from '@school-expense-ecosystem/shared/types';
import { catchError, finalize, map, of, startWith, switchMap, tap } from 'rxjs';

export interface InitializeFundDialogData {
  year: number;
  availableFaculties: Faculty[];
}

@Component({
  selector: 'lib-initialize-fund-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoModule,
  ],
  templateUrl: './initialize-fund-dialog.component.html',
  styleUrl: './initialize-fund-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InitializeFundDialogComponent {
  readonly dialogRef = inject(MatDialogRef<InitializeFundDialogComponent>);
  readonly data = inject<InitializeFundDialogData>(MAT_DIALOG_DATA);
  readonly budgetStore = inject(BudgetStore);

  private readonly budgetApi = inject(BudgetApiService);
  private readonly masterDataStore = inject(MasterDataStore);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly transloco = inject(TranslocoService);

  readonly submitError = signal<string | null>(null);
  readonly isLoadingYearFaculties = signal<boolean>(false);
  readonly isReviewing = signal<boolean>(false);
  readonly isConfirmed = signal<boolean>(false);
  readonly docTypes = Object.values(BudgetReferenceDocType);

  readonly selectableYears = computed(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set<number>([this.data.year, currentYear, currentYear + 1]);
    return Array.from(years).sort((a, b) => b - a);
  });

  readonly form = this.fb.group({
    year: [this.data.year, [Validators.required]],
    facultyId: [this.data.availableFaculties[0]?.id ?? FacultyId.FIT, [Validators.required]],
    totalBudget: [100000, [Validators.required, Validators.min(1)]],
    referenceDocType: [
      BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
      [Validators.required],
    ],
    referenceDocNo: ['', [Validators.required, Validators.minLength(3)]],
    reason: ['', [Validators.required, Validators.minLength(5)]],
  });

  readonly selectedYear = toSignal(this.form.controls.year.valueChanges, {
    initialValue: this.form.controls.year.value,
  });

  private readonly existingFacultyIdsForSelectedYear = toSignal(
    this.form.controls.year.valueChanges.pipe(
      startWith(this.form.controls.year.value),
      tap(() => this.isLoadingYearFaculties.set(true)),
      switchMap((year) =>
        this.budgetApi.getAnnualOverview({ year: Number(year) }).pipe(
          map((funds) => new Set(funds.map((f) => f.facultyId))),
          catchError(() => of(new Set<FacultyId>())),
          finalize(() => this.isLoadingYearFaculties.set(false))
        )
      ),
      tap((existingIds) => {
        const available = (this.masterDataStore.faculties() ?? []).filter(
          (f) => !existingIds.has(f.id)
        );
        const currentFaculty = this.form.controls.facultyId.value;
        if (available.length > 0 && !available.some((f) => f.id === currentFaculty)) {
          this.form.controls.facultyId.setValue(available[0].id);
        }
      })
    ),
    { initialValue: new Set<FacultyId>() }
  );

  readonly availableFacultiesForYear = computed(() => {
    const existingIds = this.existingFacultyIdsForSelectedYear();
    const allFaculties = this.masterDataStore.faculties() ?? [];
    return allFaculties.filter((faculty) => !existingIds.has(faculty.id));
  });

  private readonly totalBudgetInput = toSignal(this.form.controls.totalBudget.valueChanges, {
    initialValue: this.form.controls.totalBudget.value,
  });

  private readonly facultyIdInput = toSignal(this.form.controls.facultyId.valueChanges, {
    initialValue: this.form.controls.facultyId.value,
  });

  readonly previewTotalBudget = computed(() => {
    const raw = Number(this.totalBudgetInput());
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  });

  readonly selectedFacultyLabel = computed(() => {
    const targetId = this.facultyIdInput();
    const matched = this.availableFacultiesForYear().find((f) => f.id === targetId);
    return matched ? `${matched.id} — ${matched.name}` : targetId;
  });

  openReviewCard(): void {
    if (
      this.form.invalid ||
      this.isLoadingYearFaculties() ||
      this.availableFacultiesForYear().length === 0
    ) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitError.set(null);
    this.isConfirmed.set(false);
    // Lock primary form controls without re-triggering valueChanges streams
    this.form.disable({ emitEvent: false });
    this.isReviewing.set(true);
  }

  returnToPrimaryCard(): void {
    if (this.budgetStore.isMutating()) {
      return;
    }

    this.isReviewing.set(false);
    this.isConfirmed.set(false);
    this.submitError.set(null);
    this.form.enable({ emitEvent: false });
  }

  onSubmit(): void {
    // Intercept Enter key inside input fields to open the review panel first
    if (!this.isReviewing()) {
      this.openReviewCard();
      return;
    }

    if (
      !this.isConfirmed() ||
      this.budgetStore.isMutating() ||
      this.availableFacultiesForYear().length === 0
    ) {
      return;
    }

    this.submitError.set(null);
    // Use getRawValue() because form controls are disabled during review
    const raw = this.form.getRawValue();
    const targetYear = Number(raw.year);

    this.budgetStore
      .initializeFund({
        facultyId: raw.facultyId,
        year: targetYear,
        totalBudget: Number(raw.totalBudget),
        referenceDocType: raw.referenceDocType,
        referenceDocNo: raw.referenceDocNo.trim(),
        reason: raw.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.snackBar.open(
            this.transloco.translate('finance.budgetManager.notifications.initializeSuccess'),
            undefined,
            { duration: 3000 }
          );
          this.dialogRef.close(targetYear);
        },
        error: (err: unknown) => {
          this.submitError.set(this.resolveErrorMessage(err));
        },
      });
  }

  private resolveErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse && typeof err.error?.message === 'string') {
      return err.error.message;
    }
    return this.transloco.translate('finance.budgetManager.errors.mutationFailed');
  }
}