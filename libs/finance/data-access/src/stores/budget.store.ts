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
import { catchError, EMPTY, finalize, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { BudgetApiService } from '../services/budget-api.service';

export interface DepartmentFundViewItem extends DepartmentFund {
  facultyName: string;
  utilizationRate: number;
}

interface AuditLogsFetchRequest {
  fundId: string;
  cursor?: string;
}

@Injectable({
  providedIn: 'root',
})
export class BudgetStore {
  private readonly budgetApi = inject(BudgetApiService);
  private readonly authStore = inject(AuthSignalStore);
  private readonly masterDataStore = inject(MasterDataStore);

  private readonly loadOverviewTrigger$ = new Subject<number>();
  private readonly auditLogsTrigger$ = new Subject<AuditLogsFetchRequest | null>();
  private auditRequestId = 0;
  private overviewRequestId = 0;

  // Core overview reactive state
  private readonly fundsSignal = signal<DepartmentFund[]>([]);
  private readonly selectedYearSignal = signal<number>(new Date().getFullYear());
  private readonly selectedFacultySignal = signal<FacultyId | 'ALL'>('ALL');
  private readonly isLoadingSignal = signal<boolean>(false);
  private readonly isMutatingSignal = signal<boolean>(false);
  private readonly errorMessageSignal = signal<string | null>(null);

  // Audit ledger drawer reactive state
  private readonly activeAuditFundIdSignal = signal<string | null>(null);
  private readonly auditLogsSignal = signal<BudgetAuditLog[]>([]);
  private readonly auditNextCursorSignal = signal<string | null>(null);
  private readonly isLoadingLogsSignal = signal<boolean>(false);
  private readonly isLoadingMoreLogsSignal = signal<boolean>(false);
  private readonly auditErrorSignal = signal<string | null>(null);

  // Public readonly signals
  readonly selectedYear = this.selectedYearSignal.asReadonly();
  readonly selectedFaculty = this.selectedFacultySignal.asReadonly();
  readonly isLoading = this.isLoadingSignal.asReadonly();
  readonly isMutating = this.isMutatingSignal.asReadonly();
  readonly errorMessage = this.errorMessageSignal.asReadonly();

  readonly auditLogs = this.auditLogsSignal.asReadonly();
  readonly auditNextCursor = this.auditNextCursorSignal.asReadonly();
  readonly isLoadingLogs = this.isLoadingLogsSignal.asReadonly();
  readonly isLoadingMoreLogs = this.isLoadingMoreLogsSignal.asReadonly();
  readonly auditError = this.auditErrorSignal.asReadonly();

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

  // Derive active drawer fund from unfiltered funds so table filtering never closes an open drawer
  readonly activeAuditFund = computed<DepartmentFundViewItem | null>(() => {
    const fundId = this.activeAuditFundIdSignal();
    if (!fundId) {
      return null;
    }

    const fund = this.fundsSignal().find((item) => item.fundId === fundId);
    if (!fund) {
      return null;
    }

    const faculties = this.masterDataStore.faculties() ?? [];
    const facultyName = faculties.find((f) => f.id === fund.facultyId)?.name ?? fund.facultyId;

    return {
      ...fund,
      facultyName,
      utilizationRate:
        fund.totalBudget > 0 ? Math.round((fund.allocatedBudget / fund.totalBudget) * 100) : 0,
    };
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

  constructor() {
    this.loadOverviewTrigger$
      .pipe(
        switchMap((year) => {
          const requestId = this.overviewRequestId;
          this.isLoadingSignal.set(true);
          this.errorMessageSignal.set(null);

          return this.budgetApi.getAnnualOverview({ year }).pipe(
            tap((funds) => {
              if (requestId !== this.overviewRequestId) {
                return;
              }
              this.fundsSignal.set(funds);

              // Close drawer if the active fund no longer exists in the refreshed dataset
              const activeId = this.activeAuditFundIdSignal();
              if (activeId && !funds.some((item) => item.fundId === activeId)) {
                this.closeAuditLedger();
              }
            }),
            catchError(() => {
              if (requestId === this.overviewRequestId) {
                this.errorMessageSignal.set('finance.budgetManager.errors.loadFailed');
              }
              // Keep existing funds and audit drawer intact on failed refresh
              return EMPTY;
            }),
            finalize(() => {
              if (requestId === this.overviewRequestId) {
                this.isLoadingSignal.set(false);
              }
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe();

    this.auditLogsTrigger$
      .pipe(
        switchMap((request) => {
          const requestId = this.auditRequestId;

          if (!request) {
            this.isLoadingLogsSignal.set(false);
            this.isLoadingMoreLogsSignal.set(false);
            return EMPTY;
          }

          const isPaginating = Boolean(request.cursor);
          this.auditErrorSignal.set(null);
          this.isLoadingMoreLogsSignal.set(isPaginating);
          this.isLoadingLogsSignal.set(!isPaginating);

          return this.budgetApi
            .getAuditLogs({ fundId: request.fundId, limit: 15, cursor: request.cursor })
            .pipe(
              tap((page) => {
                if (requestId !== this.auditRequestId) {
                  return;
                }
                this.auditLogsSignal.update((prev) =>
                  isPaginating ? [...prev, ...page.items] : page.items
                );
                this.auditNextCursorSignal.set(page.nextCursor);
              }),
              catchError(() => {
                if (requestId === this.auditRequestId) {
                  this.auditErrorSignal.set(
                    isPaginating
                      ? 'finance.budgetManager.errors.loadMoreLogsFailed'
                      : 'finance.budgetManager.errors.loadLogsFailed'
                  );
                  // Keep existing logs and cursor intact so the user can retry pagination
                }
                return EMPTY;
              }),
              finalize(() => {
                if (requestId === this.auditRequestId) {
                  this.isLoadingLogsSignal.set(false);
                  this.isLoadingMoreLogsSignal.set(false);
                }
              })
            );
        }),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  loadOverview(year = this.selectedYearSignal()): void {
    this.selectedYearSignal.set(year);
    this.overviewRequestId += 1;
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

        // Refresh ledger page 1 if the drawer is open for this fund so the new entry appears immediately
        if (this.activeAuditFundIdSignal() === updated.fundId) {
          this.auditNextCursorSignal.set(null);
          this.auditErrorSignal.set(null);
          this.emitAuditFetch({ fundId: updated.fundId });
        }
      }),
      finalize(() => this.isMutatingSignal.set(false))
    );
  }

  openAuditLedger(fund: DepartmentFundViewItem): void {
    this.activeAuditFundIdSignal.set(fund.fundId);
    this.auditLogsSignal.set([]);
    this.auditNextCursorSignal.set(null);
    this.auditErrorSignal.set(null);
    this.emitAuditFetch({ fundId: fund.fundId });
  }

  loadMoreAuditLogs(): void {
    const activeFundId = this.activeAuditFundIdSignal();
    const cursor = this.auditNextCursorSignal();
    if (!activeFundId || !cursor || this.isLoadingLogsSignal() || this.isLoadingMoreLogsSignal()) {
      return;
    }

    this.emitAuditFetch({ fundId: activeFundId, cursor });
  }

  retryAuditLogs(): void {
    const activeFundId = this.activeAuditFundIdSignal();
    if (!activeFundId || this.isLoadingLogsSignal() || this.isLoadingMoreLogsSignal()) {
      return;
    }

    const cursor = this.auditNextCursorSignal();
    const isRetryingPagination = this.auditLogsSignal().length > 0 && Boolean(cursor);
    this.auditErrorSignal.set(null);
    this.emitAuditFetch({
      fundId: activeFundId,
      cursor: isRetryingPagination && cursor ? cursor : undefined,
    });
  }

  closeAuditLedger(): void {
    this.activeAuditFundIdSignal.set(null);
    this.auditLogsSignal.set([]);
    this.auditNextCursorSignal.set(null);
    this.auditErrorSignal.set(null);
    this.emitAuditFetch(null);
  }

  private emitAuditFetch(request: AuditLogsFetchRequest | null): void {
    this.auditRequestId += 1;
    this.auditLogsTrigger$.next(request);
  }
}