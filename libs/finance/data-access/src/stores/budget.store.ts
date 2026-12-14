import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AdjustDepartmentFundPayload,
  BudgetAuditLog,
  DepartmentFund,
  InitializeDepartmentFundPayload,
} from '@school-expense-ecosystem/finance/types';
import { AuthSignalStore, MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { FacultyId, Role } from '@school-expense-ecosystem/shared/types';
import { catchError, finalize, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { BudgetApiService } from '../services/budget-api.service';

export interface DepartmentFundViewItem extends DepartmentFund {
  facultyName: string;
  utilizationRate: number;
}

@Injectable({
  providedIn: 'root',
})
export class BudgetStore {
  private readonly budgetApi = inject(BudgetApiService);
  private readonly authStore = inject(AuthSignalStore);
  private readonly masterDataStore = inject(MasterDataStore);

  private readonly loadOverviewTrigger$ = new Subject<number>();

  // Core overview reactive state
  private readonly fundsSignal = signal<DepartmentFund[]>([]);
  private readonly selectedYearSignal = signal<number>(new Date().getFullYear());
  private readonly selectedFacultySignal = signal<FacultyId | 'ALL'>('ALL');
  private readonly isLoadingSignal = signal<boolean>(false);
  private readonly isMutatingSignal = signal<boolean>(false);
  private readonly errorMessageSignal = signal<string | null>(null);

  // Audit ledger drawer reactive state
  private readonly activeAuditFundSignal = signal<DepartmentFundViewItem | null>(null);
  private readonly auditLogsSignal = signal<BudgetAuditLog[]>([]);
  private readonly auditNextCursorSignal = signal<string | null>(null);
  private readonly isLoadingLogsSignal = signal<boolean>(false);

  // Public readonly signals
  readonly selectedYear = this.selectedYearSignal.asReadonly();
  readonly selectedFaculty = this.selectedFacultySignal.asReadonly();
  readonly isLoading = this.isLoadingSignal.asReadonly();
  readonly isMutating = this.isMutatingSignal.asReadonly();
  readonly errorMessage = this.errorMessageSignal.asReadonly();

  readonly activeAuditFund = this.activeAuditFundSignal.asReadonly();
  readonly auditLogs = this.auditLogsSignal.asReadonly();
  readonly auditNextCursor = this.auditNextCursorSignal.asReadonly();
  readonly isLoadingLogs = this.isLoadingLogsSignal.asReadonly();

  // RBAC & ReBAC UI capabilities
  readonly canMutateFunds = computed(
    () => this.authStore.user()?.role === Role.LEVEL_1_FINANCE
  );

  readonly isDeanReadOnly = computed(
    () => this.authStore.user()?.role === Role.LEVEL_2_DEAN
  );

  // Enrich raw funds with faculty display names and filter by selected faculty
  readonly viewFunds = computed<DepartmentFundViewItem[]>(() => {
    const rawFunds = this.fundsSignal();
    const facultyFilter = this.selectedFacultySignal();
    const faculties = this.masterDataStore.faculties() ?? [];
    const facultyMap = new Map(faculties.map((f) => [f.id, f.name]));

    const filtered =
      facultyFilter === 'ALL'
        ? rawFunds
        : rawFunds.filter((fund) => fund.facultyId === facultyFilter);

    return filtered.map((fund) => ({
      ...fund,
      facultyName: facultyMap.get(fund.facultyId) ?? fund.facultyId,
      utilizationRate:
        fund.totalBudget > 0 ? Math.round((fund.allocatedBudget / fund.totalBudget) * 100) : 0,
    }));
  });

  // Aggregated summary KPIs across currently visible funds
  readonly summaryTotals = computed(() => {
    return this.viewFunds().reduce(
      (acc, item) => ({
        totalBudget: acc.totalBudget + item.totalBudget,
        allocatedBudget: acc.allocatedBudget + item.allocatedBudget,
        remainingBudget: acc.remainingBudget + item.remainingBudget,
      }),
      { totalBudget: 0, allocatedBudget: 0, remainingBudget: 0 }
    );
  });

  // Available faculties not yet initialized for the active fiscal year
  readonly uninitializedFaculties = computed(() => {
    const existingIds = new Set(this.fundsSignal().map((f) => f.facultyId));
    const faculties = this.masterDataStore.faculties() ?? [];
    return faculties.filter((faculty) => !existingIds.has(faculty.id));
  });

  private createMockFundsForYear(year: number): DepartmentFund[] {
    const now = new Date().toISOString();
    return [
      {
        fundId: `${year}_${FacultyId.FIT}`,
        facultyId: FacultyId.FIT,
        year,
        totalBudget: 1200000,
        allocatedBudget: 780000,
        remainingBudget: 420000,
        status: 'ACTIVE' as DepartmentFund['status'],
        createdAt: now,
        updatedAt: now,
      },
      {
        fundId: `${year}_${FacultyId.FBE}`,
        facultyId: FacultyId.FBE,
        year,
        totalBudget: 850000,
        allocatedBudget: 850000,
        remainingBudget: 0,
        status: 'ACTIVE' as DepartmentFund['status'],
        createdAt: now,
        updatedAt: now,
      },
      {
        fundId: `${year}_${FacultyId.FIT}`,
        facultyId: FacultyId.FIT,
        year,
        totalBudget: 600000,
        allocatedBudget: 390000,
        remainingBudget: 210000,
        status: 'FROZEN' as DepartmentFund['status'],
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  constructor() {
    this.loadOverviewTrigger$
      .pipe(
        tap(() => {
          this.isLoadingSignal.set(true);
          this.errorMessageSignal.set(null);
        }),
        switchMap((year) =>
          // TEMPORARY UI MOCK: Replace with `this.budgetApi.getAnnualOverview({ year })` after UI check
          of(this.createMockFundsForYear(year)).pipe(
            catchError(() => {
              this.errorMessageSignal.set('finance.budgetManager.errors.loadFailed');
              return of<DepartmentFund[]>([]);
            }),
            finalize(() => this.isLoadingSignal.set(false))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe((funds) => {
        this.fundsSignal.set(funds);
      });
  }

  loadOverview(year = this.selectedYearSignal()): void {
    this.selectedYearSignal.set(year);
    this.loadOverviewTrigger$.next(year);
  }

  setFacultyFilter(facultyId: FacultyId | 'ALL'): void {
    this.selectedFacultySignal.set(facultyId);
  }

  initializeFund(payload: InitializeDepartmentFundPayload): Observable<DepartmentFund> {
    this.isMutatingSignal.set(true);
    return this.budgetApi.initializeFund(payload).pipe(
      tap((created) => {
        if (created.year === this.selectedYearSignal()) {
          this.fundsSignal.update((current) => [...current, created]);
        } else {
          this.loadOverview(created.year);
        }
      }),
      finalize(() => this.isMutatingSignal.set(false))
    );
  }

  adjustFund(
    fundId: string,
    mode: 'TOP_UP' | 'DEDUCTION',
    payload: AdjustDepartmentFundPayload
  ): Observable<DepartmentFund> {
    this.isMutatingSignal.set(true);
    const request$ =
      mode === 'TOP_UP'
        ? this.budgetApi.topUpFund(fundId, payload)
        : this.budgetApi.deductFund(fundId, payload);

    return request$.pipe(
      tap((updated) => {
        this.fundsSignal.update((current) =>
          current.map((item) => (item.fundId === updated.fundId ? updated : item))
        );
      }),
      finalize(() => this.isMutatingSignal.set(false))
    );
  }

  openAuditLedger(fund: DepartmentFundViewItem): void {
    this.activeAuditFundSignal.set(fund);
    this.auditLogsSignal.set([]);
    this.auditNextCursorSignal.set(null);
    this.fetchAuditLogsPage(fund.fundId);
  }

  loadMoreAuditLogs(): void {
    const activeFund = this.activeAuditFundSignal();
    const cursor = this.auditNextCursorSignal();
    if (!activeFund || !cursor || this.isLoadingLogsSignal()) {
      return;
    }

    this.fetchAuditLogsPage(activeFund.fundId, cursor);
  }

  closeAuditLedger(): void {
    this.activeAuditFundSignal.set(null);
    this.auditLogsSignal.set([]);
    this.auditNextCursorSignal.set(null);
  }

  private fetchAuditLogsPage(fundId: string, cursor?: string): void {
    this.isLoadingLogsSignal.set(true);
    this.budgetApi
      .getAuditLogs({ fundId, limit: 15, cursor })
      .pipe(
        catchError(() => of({ items: [], nextCursor: null })),
        finalize(() => this.isLoadingLogsSignal.set(false))
      )
      .subscribe((page) => {
        if (this.activeAuditFundSignal()?.fundId !== fundId) {
          return;
        }
        this.auditLogsSignal.update((prev) => (cursor ? [...prev, ...page.items] : page.items));
        this.auditNextCursorSignal.set(page.nextCursor);
      });
  }
}