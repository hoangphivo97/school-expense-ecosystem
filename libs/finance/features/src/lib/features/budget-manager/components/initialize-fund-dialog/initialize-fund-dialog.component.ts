import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { BudgetApiService, BudgetStore } from '@school-expense-ecosystem/finance/data-access';
import { ALLOWED_BUDGET_DOC_TYPES } from '@school-expense-ecosystem/finance/types';
import { BudgetMutationLayoutComponent } from '@school-expense-ecosystem/finance/ui';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { Faculty, FacultyId } from '@school-expense-ecosystem/shared/types';
import { catchError, EMPTY, finalize, map, of, startWith, switchMap, tap } from 'rxjs';


export interface InitializeFundDialogData {
  year: number;
  availableFaculties: Faculty[];
  selectedFacultyId?: FacultyId;
}

export interface InitializeFundDialogResult {
  year: number;
  facultyId: FacultyId;
}

@Component({
  selector: 'lib-initialize-fund-dialog',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatIconModule,
    TranslocoModule,
    BudgetMutationLayoutComponent
  ],
  templateUrl: './initialize-fund-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InitializeFundDialogComponent {
  readonly dialogRef = inject(
    MatDialogRef<InitializeFundDialogComponent, InitializeFundDialogResult | null>
  );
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
  readonly allowedDocTypes = ALLOWED_BUDGET_DOC_TYPES.INITIALIZE;
  readonly yearFacultiesLoadError = signal<string | null>(null);
  private yearFetchRequestId = 0;

  readonly selectableYears = computed(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set<number>([this.data.year, currentYear, currentYear + 1]);
    return Array.from(years).sort((a, b) => b - a);
  });

  readonly form = this.fb.group({
    year: [this.data.year, [Validators.required]],
    facultyId: [
      this.resolvePreferredFacultyId(this.data.availableFaculties),
      [Validators.required],
    ],
    totalBudget: [100000, [Validators.required, Validators.min(1)]],
    referenceDocType: [
      ALLOWED_BUDGET_DOC_TYPES.INITIALIZE[0],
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
      tap(() => {
        this.yearFetchRequestId += 1;
        this.isLoadingYearFaculties.set(true);
        this.yearFacultiesLoadError.set(null);
      }),
      switchMap((year) => {
        const requestId = this.yearFetchRequestId;

        return this.budgetApi.getAnnualOverview({ year: Number(year) }).pipe(
          map((funds) => new Set(funds.map((f) => f.facultyId))),
          catchError(() => {
            if (requestId === this.yearFetchRequestId) {
              this.yearFacultiesLoadError.set('finance.budgetManager.errors.loadFailed');
              return of<Set<FacultyId> | null>(null);
            }
            return EMPTY;
          }),
          finalize(() => {
            if (requestId === this.yearFetchRequestId) {
              this.isLoadingYearFaculties.set(false);
            }
          })
        );
      }),
      tap((existingIds) => {
        // Skip auto-selection when the overview fetch failed
        if (!existingIds) return;

        const available = (this.masterDataStore.faculties() ?? []).filter(
          (f) => !existingIds.has(f.id)
        );
        if (available.length === 0) return;

        const facultyCtrl = this.form.controls.facultyId;
        const currentFaculty = facultyCtrl.value;

        // Preserve explicit user choice if still uninitialized; otherwise restore inherited filter
        if (facultyCtrl.dirty && available.some((f) => f.id === currentFaculty)) {
          return;
        }

        const nextFaculty = this.resolvePreferredFacultyId(available);
        if (nextFaculty !== currentFaculty) {
          facultyCtrl.setValue(nextFaculty);
        }
      })
    ),
    { initialValue: null as Set<FacultyId> | null }
  );

  readonly availableFacultiesForYear = computed(() => {
    const existingIds = this.existingFacultyIdsForSelectedYear();
    if (!existingIds) return [];

    const allFaculties = this.masterDataStore.faculties() ?? [];
    return allFaculties.filter((faculty) => !existingIds.has(faculty.id));
  });
  private readonly totalBudgetInput = toSignal(this.form.controls.totalBudget.valueChanges, {
    initialValue: this.form.controls.totalBudget.value,
  });

  private readonly facultyIdInput = toSignal(this.form.controls.facultyId.valueChanges, {
    initialValue: this.form.controls.facultyId.value,
  });

  readonly canProceedToReview = computed(
    () =>
      !this.isLoadingYearFaculties() &&
      !this.yearFacultiesLoadError() &&
      this.availableFacultiesForYear().length > 0
  );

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
    if (this.form.invalid || !this.canProceedToReview()) {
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

    if (!this.isConfirmed() || this.budgetStore.isMutating() || !this.canProceedToReview()) {
      return;
    }

    this.submitError.set(null);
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
        next: (createdFund) => {
          this.snackBar.open(
            this.transloco.translate('finance.budgetManager.notifications.initializeSuccess'),
            undefined,
            { duration: 3000 }
          );
          this.dialogRef.close({
            year: createdFund?.year ?? targetYear,
            facultyId: createdFund?.facultyId ?? raw.facultyId,
          });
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

  private resolvePreferredFacultyId(available: Faculty[]): FacultyId {
    const preferred = this.data.selectedFacultyId;
    if (preferred && available.some((f) => f.id === preferred)) {
      return preferred;
    }
    return available[0]?.id ?? FacultyId.FIT;
  }
}