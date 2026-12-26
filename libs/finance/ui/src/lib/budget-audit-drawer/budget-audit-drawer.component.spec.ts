import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import {
  BudgetAuditLog,
  BudgetLedgerSourceType,
  BudgetReferenceDocType,
  BudgetTransactionType,
  DepartmentFundStatus,
} from '@school-expense-ecosystem/finance/types';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import {
  BudgetAuditDrawerComponent,
  BudgetAuditFundSnapshot,
} from './budget-audit-drawer.component';

describe('BudgetAuditDrawerComponent', () => {
  let component: BudgetAuditDrawerComponent;
  let fixture: ComponentFixture<BudgetAuditDrawerComponent>;

  const baseFund: BudgetAuditFundSnapshot = {
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    facultyName: 'Faculty of IT',
    year: 2026,
    totalBudget: 100000,
    allocatedBudget: 40000,
    remainingBudget: 60000,
    utilizationRate: 40,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
  };

  const makeLog = (overrides: Partial<BudgetAuditLog> = {}): BudgetAuditLog => ({
    id: 'log-1',
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    year: 2026,
    type: BudgetTransactionType.TOP_UP,
    sourceType: BudgetLedgerSourceType.MANUAL_FINANCE_ACTION,
    amount: 20000,
    previousTotalBudget: 80000,
    newTotalBudget: 100000,
    previousAllocatedBudget: 40000,
    newAllocatedBudget: 40000,
    previousRemainingBudget: 40000,
    newRemainingBudget: 60000,
    referenceDocType: BudgetReferenceDocType.OFFICIAL_MEMO,
    referenceDocNo: 'OM-2026-01',
    reason: 'Supplemental allocation',
    performedByUid: 'fin-001',
    performedByEmail: 'finance@school.edu',
    createdAt: '2026-01-05T08:30:00.000Z',
    ...overrides,
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        BudgetAuditDrawerComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetAuditDrawerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('does not render drawer shell when fund is null', () => {
    expect(fixture.nativeElement.querySelector('.audit-drawer-shell')).toBeNull();
  });

  it('clamps utilization rate into [0, 100]', () => {
    fixture.componentRef.setInput('fund', { ...baseFund, utilizationRate: 145 });
    fixture.detectChanges();
    expect(component.clampedUtilization()).toBe(100);

    fixture.componentRef.setInput('fund', { ...baseFund, utilizationRate: -15 });
    fixture.detectChanges();
    expect(component.clampedUtilization()).toBe(0);
  });

  it('disables adjust button when fund is not ACTIVE and emits actions', () => {
    const closedSpy = jest.fn();
    const adjustSpy = jest.fn();
    component.closed.subscribe(closedSpy);
    component.adjustRequested.subscribe(adjustSpy);

    fixture.componentRef.setInput('fund', baseFund);
    fixture.componentRef.setInput('canAdjust', true);
    fixture.detectChanges();

    const adjustBtn: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('.drawer-adjust-btn');
    expect(adjustBtn?.disabled).toBe(false);

    adjustBtn?.click();
    expect(adjustSpy).toHaveBeenCalledTimes(1);

    const closeBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.close-btn');
    closeBtn?.click();
    expect(closedSpy).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('fund', {
      ...baseFund,
      status: 'CLOSED' as DepartmentFundStatus,
    });
    fixture.detectChanges();

    expect(component.isFundActive()).toBe(false);
    expect(component.adjustTooltipKey()).toBe('finance.budgetManager.audit.adjustDisabledInactive');
    expect(
      (fixture.nativeElement.querySelector('.drawer-adjust-btn') as HTMLButtonElement | null)
        ?.disabled
    ).toBe(true);
  });

  it('returns only balance pairs that actually mutated in getBalanceChanges', () => {
    const log = makeLog({
      previousTotalBudget: 100000,
      newTotalBudget: 100000,
      previousAllocatedBudget: 20000,
      newAllocatedBudget: 40000,
      previousRemainingBudget: 80000,
      newRemainingBudget: 60000,
    });

    const changes = component.getBalanceChanges(log);
    expect(changes).toEqual([
      {
        labelKey: 'finance.budgetManager.kpis.allocated',
        previous: 20000,
        next: 40000,
      },
      {
        labelKey: 'finance.budgetManager.kpis.remaining',
        previous: 80000,
        next: 60000,
      },
    ]);
  });

  it('renders audit entries, emits loadMore, and shows refresh error banner when logs exist', () => {
    const loadMoreSpy = jest.fn();
    const retrySpy = jest.fn();
    component.loadMore.subscribe(loadMoreSpy);
    component.retry.subscribe(retrySpy);

    fixture.componentRef.setInput('fund', baseFund);
    fixture.componentRef.setInput('auditLogs', [makeLog()]);
    fixture.componentRef.setInput('hasMore', true);
    fixture.componentRef.setInput('error', 'finance.budgetManager.errors.loadFailed');
    fixture.detectChanges();

    const entries = fixture.nativeElement.querySelectorAll('.timeline-entry');
    expect(entries).toHaveLength(1);

    const errorBanner = fixture.nativeElement.querySelector('.error-banner');
    expect(errorBanner).not.toBeNull();

    (errorBanner.querySelector('.retry-btn') as HTMLButtonElement).click();
    expect(retrySpy).toHaveBeenCalledTimes(1);

    (fixture.nativeElement.querySelector('.load-more-btn') as HTMLButtonElement).click();
    expect(loadMoreSpy).toHaveBeenCalledTimes(1);
  });
});