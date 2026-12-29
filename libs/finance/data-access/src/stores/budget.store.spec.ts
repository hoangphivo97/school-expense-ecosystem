import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  BudgetReferenceDocType,
  DepartmentFund,
  DepartmentFundStatus,
} from '@school-expense-ecosystem/finance/types';
import { AuthSignalStore, MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { Faculty, FacultyId, Role } from '@school-expense-ecosystem/shared/types';
import { of, Subject, throwError } from 'rxjs';
import { BudgetApiService } from '../services/budget-api.service';
import { BudgetStore, DepartmentFundViewItem } from './budget.store';

describe('BudgetStore', () => {
  const faculties: Faculty[] = [{ id: FacultyId.FIT, name: 'Faculty of IT', isActive: true }];

  const makeFund = (overrides: Partial<DepartmentFund> = {}): DepartmentFund => ({
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    year: 2026,
    totalBudget: 100000,
    allocatedBudget: 20000,
    remainingBudget: 80000,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  let store: BudgetStore;
  let budgetApiMock: jest.Mocked<
    Pick<
      BudgetApiService,
      'getAnnualOverview' | 'initializeFund' | 'topUpFund' | 'deductFund' | 'getAuditLogs'
    >
  >;
  const userSignal = signal<{ role: Role } | null>({ role: Role.LEVEL_1_FINANCE });

  beforeEach(() => {
    budgetApiMock = {
      getAnnualOverview: jest.fn(() => of([])),
      initializeFund: jest.fn(),
      topUpFund: jest.fn(),
      deductFund: jest.fn(),
      getAuditLogs: jest.fn(() => of({ items: [], nextCursor: null })),
    };

    userSignal.set({ role: Role.LEVEL_1_FINANCE });

    TestBed.configureTestingModule({
      providers: [
        BudgetStore,
        { provide: BudgetApiService, useValue: budgetApiMock },
        { provide: AuthSignalStore, useValue: { user: userSignal } },
        { provide: MasterDataStore, useValue: { faculties: signal(faculties) } },
      ],
    });

    store = TestBed.inject(BudgetStore);
  });

  it('keeps isLoading true when an older overview request is cancelled by switchMap', () => {
    const req2026$ = new Subject<DepartmentFund[]>();
    const req2025$ = new Subject<DepartmentFund[]>();

    budgetApiMock.getAnnualOverview
      .mockReturnValueOnce(req2026$)
      .mockReturnValueOnce(req2025$);

    store.loadOverview(2026);
    expect(store.isLoading()).toBe(true);

    store.loadOverview(2025);
    expect(req2026$.observed).toBe(false);
    expect(store.isLoading()).toBe(true);

    const fund2025 = makeFund({ fundId: 'FIT_DEPT_2025', year: 2025 });
    req2025$.next([fund2025]);
    req2025$.complete();

    expect(store.isLoading()).toBe(false);
    expect(store.viewFunds()).toHaveLength(1);
    expect(store.viewFunds()[0].fundId).toBe('FIT_DEPT_2025');
  });

  it('preserves existing funds and open audit drawer when overview reload fails', () => {
    const fund2026 = makeFund();
    budgetApiMock.getAnnualOverview.mockReturnValueOnce(of([fund2026]));
    store.loadOverview(2026);

    const viewItem: DepartmentFundViewItem = {
      ...fund2026,
      facultyName: 'Faculty of IT',
      utilizationRate: 20,
    };
    store.openAuditLedger(viewItem);

    budgetApiMock.getAnnualOverview.mockReturnValueOnce(
      throwError(() => new Error('network error'))
    );
    store.loadOverview(2026);

    expect(store.errorMessage()).toBe('finance.budgetManager.errors.loadFailed');
    expect(store.isLoading()).toBe(false);
    expect(store.viewFunds()).toHaveLength(1);
    expect(store.activeAuditFund()?.fundId).toBe(fund2026.fundId);
  });

  it('derives RBAC capabilities from AuthSignalStore role', () => {
    expect(store.canMutateFunds()).toBe(true);
    expect(store.isDeanReadOnly()).toBe(false);

    userSignal.set({ role: Role.LEVEL_2_DEAN });
    expect(store.canMutateFunds()).toBe(false);
    expect(store.isDeanReadOnly()).toBe(true);
  });

  it('refreshes open audit drawer when adjusting the active fund', () => {
    const initialFund = makeFund();
    const updatedFund = makeFund({ totalBudget: 120000, remainingBudget: 100000 });
    budgetApiMock.getAnnualOverview.mockReturnValueOnce(of([initialFund]));
    budgetApiMock.topUpFund.mockReturnValueOnce(of(updatedFund));
    store.loadOverview(2026);

    store.openAuditLedger({
      ...initialFund,
      facultyName: 'Faculty of IT',
      utilizationRate: 20,
    });
    budgetApiMock.getAuditLogs.mockClear();

    store
      .adjustFund(initialFund.fundId, 'TOP_UP', {
        amount: 20000,
        referenceDocType: BudgetReferenceDocType.OFFICIAL_MEMO,
        referenceDocNo: 'QD-001',
        reason: 'Supplemental allocation',
      })
      .subscribe();

    expect(store.viewFunds()[0].totalBudget).toBe(120000);
    expect(budgetApiMock.getAuditLogs).toHaveBeenCalledWith({
      fundId: initialFund.fundId,
      limit: 15,
      cursor: undefined,
    });
  });
});