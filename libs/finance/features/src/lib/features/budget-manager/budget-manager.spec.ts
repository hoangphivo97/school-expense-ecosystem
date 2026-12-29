import { Directive, Component, input, output, signal, ViewContainerRef, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { MatDrawer } from '@angular/material/sidenav';
import { By } from '@angular/platform-browser';
import { TRANSLOCO_SCOPE } from '@jsverse/transloco';
import { BudgetStore, DepartmentFundViewItem } from '@school-expense-ecosystem/finance/data-access';
import { BudgetAuditDrawerComponent } from '@school-expense-ecosystem/finance/ui';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { provideSharedTranslocoTesting } from '@school-expense-ecosystem/shared/test-utils-frontend';
import { FacultyId, FilterFieldConfig } from '@school-expense-ecosystem/shared/types';
import {
    FilterComponent,
    FooterComponent,
    HeaderComponent,
    LoadingDirective,
} from '@school-expense-ecosystem/shared/ui';
import { Subject } from 'rxjs';
import { BudgetFilterState, BudgetManager } from './budget-manager';
import {
    AdjustFundDialogComponent,
    FundAdjustmentMode,
} from './components/adjust-fund-dialog/adjust-fund-dialog.component';
import {
    InitializeFundDialogComponent,
    InitializeFundDialogResult,
} from './components/initialize-fund-dialog/initialize-fund-dialog.component';
import { DepartmentFundStatus } from '@school-expense-ecosystem/finance/types';
import { enAuth, twAuth } from '@school-expense-ecosystem/shared/assets';

interface MockFacultyItem {
    id: FacultyId;
    name: string;
}

interface SummaryTotals {
    totalBudget: number;
    allocatedBudget: number;
    remainingBudget: number;
}

interface MockBudgetStore {
    canMutateFunds: WritableSignal<boolean>;
    selectedYear: WritableSignal<number>;
    uninitializedFaculties: WritableSignal<MockFacultyItem[]>;
    activeAuditFund: WritableSignal<DepartmentFundViewItem | null>;
    viewFunds: WritableSignal<DepartmentFundViewItem[]>;
    summaryTotals: WritableSignal<SummaryTotals>;
    isLoading: WritableSignal<boolean>;
    errorMessage: WritableSignal<string | null>;
    auditLogs: WritableSignal<unknown[]>;
    isLoadingLogs: WritableSignal<boolean>;
    isLoadingMoreLogs: WritableSignal<boolean>;
    auditNextCursor: WritableSignal<string | null>;
    auditError: WritableSignal<string | null>;
    setFacultyFilter: jest.Mock;
    loadOverview: jest.Mock;
    openAuditLedger: jest.Mock;
    closeAuditLedger: jest.Mock;
    loadMoreAuditLogs: jest.Mock;
    retryAuditLogs: jest.Mock;
}

interface MockMasterDataStore {
    facultyOptions: NonNullable<FilterFieldConfig['options']>;
}

interface MockDialog {
    open: jest.Mock;
}

@Component({
    selector: 'lib-header',
    template: '',
})
class StubHeaderComponent { }

@Component({
    selector: 'lib-footer',
    template: '',
})
class StubFooterComponent { }

@Component({
    selector: 'lib-filter',
    template: '',
})
class StubFilterComponent {
    readonly configs = input<FilterFieldConfig[]>([]);
    readonly value = input<BudgetFilterState>({});
    readonly filterChange = output<BudgetFilterState>();
}

@Component({
    selector: 'lib-budget-audit-drawer',
    template: '',
})
class StubBudgetAuditDrawerComponent {
    readonly fund = input<DepartmentFundViewItem | null>(null);
    readonly auditLogs = input<unknown[]>([]);
    readonly isLoading = input<boolean>(false);
    readonly isLoadingMore = input<boolean>(false);
    readonly hasMore = input<boolean>(false);
    readonly error = input<string | null>(null);
    readonly canAdjust = input<boolean>(false);
    readonly closed = output<void>();
    readonly loadMore = output<void>();
    readonly retry = output<void>();
    readonly adjustRequested = output<void>();
}

@Directive({
    selector: '[seLoading]',
})
class StubLoadingDirective {
    readonly seLoading = input<boolean>(false);
}

const FACULTY_IT = 'IT' as unknown as FacultyId;
const FACULTY_ECON = 'ECON' as unknown as FacultyId;

const MOCK_FACULTY_OPTIONS: NonNullable<FilterFieldConfig['options']> = [
    { value: 'ALL', labelKey: 'shared.filter.all', label: 'All Faculties' },
    { value: 'IT', labelKey: 'faculty.it', label: 'Information Technology' },
    { value: 'ECON', labelKey: 'faculty.econ', label: 'Economics' },
];

const MOCK_UNINITIALIZED_FACULTIES: MockFacultyItem[] = [
    { id: FACULTY_ECON, name: 'Economics' },
];

function createFundFixture(
    overrides: Partial<{
        fundId: string;
        facultyId: FacultyId;
        facultyName: string;
        year: number;
        status: DepartmentFundViewItem['status'];
        totalBudget: number;
        allocatedBudget: number;
        remainingBudget: number;
        utilizationRate: number;
        updatedAt: string;
    }> = {}
): DepartmentFundViewItem {
    // Cast keeps spec decoupled from extra DepartmentFund fields defined outside these files.
    return {
        fundId: 'fund-it-2026',
        facultyId: FACULTY_IT,
        facultyName: 'Information Technology',
        year: 2026,
        status: 'ACTIVE',
        totalBudget: 100_000_000,
        allocatedBudget: 40_000_000,
        remainingBudget: 60_000_000,
        utilizationRate: 40,
        updatedAt: '2026-06-10T12:00:00.000Z',
        ...overrides,
    } as unknown as DepartmentFundViewItem;
}

function getFirstDialogCall(openSpy: jest.Mock): { component: unknown; config: MatDialogConfig } {
    const firstCall = openSpy.mock.calls[0];
    if (!firstCall) {
        throw new Error('Expected MatDialog.open to have been called at least once.');
    }
    return {
        component: firstCall[0],
        config: firstCall[1] as MatDialogConfig,
    };
}

function getInvocationOrder(mockFn: jest.Mock): number {
    const order = mockFn.mock.invocationCallOrder[0];
    if (order === undefined) {
        throw new Error('Expected mock function to have been called at least once.');
    }
    return order;
}

describe('BudgetManager', () => {
    let fixture: ComponentFixture<BudgetManager>;
    let component: BudgetManager;
    let mockBudgetStore: MockBudgetStore;
    let mockMasterDataStore: MockMasterDataStore;
    let mockDialog: MockDialog;
    let afterClosedSubject: Subject<InitializeFundDialogResult | null>;

    beforeEach(async () => {
        jest.useFakeTimers();
        // Mid-year UTC timestamp guarantees 2026 across all local timezones.
        jest.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));

        afterClosedSubject = new Subject<InitializeFundDialogResult | null>();

        const mockDialogRef: Pick<
            MatDialogRef<unknown, InitializeFundDialogResult | null>,
            'afterClosed'
        > = {
            afterClosed: jest.fn(() => afterClosedSubject.asObservable()),
        };

        mockBudgetStore = {
            canMutateFunds: signal(false),
            selectedYear: signal(2026),
            uninitializedFaculties: signal(MOCK_UNINITIALIZED_FACULTIES.map((f) => ({ ...f }))),
            activeAuditFund: signal<DepartmentFundViewItem | null>(null),
            viewFunds: signal<DepartmentFundViewItem[]>([]),
            summaryTotals: signal<SummaryTotals>({
                totalBudget: 0,
                allocatedBudget: 0,
                remainingBudget: 0,
            }),
            isLoading: signal(false),
            errorMessage: signal<string | null>(null),
            auditLogs: signal<unknown[]>([]),
            isLoadingLogs: signal(false),
            isLoadingMoreLogs: signal(false),
            auditNextCursor: signal<string | null>(null),
            auditError: signal<string | null>(null),
            setFacultyFilter: jest.fn(),
            loadOverview: jest.fn(),
            openAuditLedger: jest.fn(),
            closeAuditLedger: jest.fn(),
            loadMoreAuditLogs: jest.fn(),
            retryAuditLogs: jest.fn(),
        };

        mockMasterDataStore = {
            facultyOptions: MOCK_FACULTY_OPTIONS.map((option) => ({ ...option })),
        };

        mockDialog = {
            open: jest.fn(() => mockDialogRef),
        };

        await TestBed.configureTestingModule({
            imports: [BudgetManager, provideSharedTranslocoTesting(
                {
                    en: { finance: enAuth },
                    tw: { finance: twAuth },
                }
            )],
            providers: [
                { provide: BudgetStore, useValue: mockBudgetStore },
                { provide: MasterDataStore, useValue: mockMasterDataStore },
                { provide: MatDialog, useValue: mockDialog },
            ],
        })
            .overrideComponent(BudgetManager, {
                remove: {
                    imports: [
                        HeaderComponent,
                        FilterComponent,
                        FooterComponent,
                        BudgetAuditDrawerComponent,
                        LoadingDirective,
                    ],
                },
                add: {
                    imports: [
                        StubHeaderComponent,
                        StubFilterComponent,
                        StubFooterComponent,
                        StubBudgetAuditDrawerComponent,
                        StubLoadingDirective,
                    ],
                },
            })
            .compileComponents();

        fixture = TestBed.createComponent(BudgetManager);
        component = fixture.componentInstance;
    });

    afterEach(() => {
        afterClosedSubject.complete();
        jest.useRealTimers();
        jest.clearAllMocks();
    });

    describe('initial state and component metadata', () => {
        it('should provide finance TRANSLOCO_SCOPE at component level', () => {
            const scope = fixture.debugElement.injector.get(TRANSLOCO_SCOPE);
            expect(scope).toBe('finance');
        });

        it('should expose expected table columns in exact order', () => {
            expect(component.displayedColumns).toEqual([
                'facultyCode',
                'facultyName',
                'status',
                'totalBudget',
                'allocatedBudget',
                'remainingBudget',
                'updatedAt',
                'action',
            ]);
        });

        it('should initialize activeFilters to year 2026 and facultyId ALL', () => {
            expect(component.activeFilters()).toEqual({
                year: 2026,
                facultyId: 'ALL',
            });
        });
    });

    describe('budgetFilterConfigs', () => {
        it('should expose only fiscal year select with 2027..2024 window when user cannot mutate funds', () => {
            mockBudgetStore.canMutateFunds.set(false);

            expect(component.budgetFilterConfigs()).toEqual([
                {
                    key: 'year',
                    type: 'select',
                    labelKey: 'finance.budgetManager.filters.fiscalYear',
                    defaultValue: 2026,
                    options: [
                        { value: 2027, labelKey: '2027', label: '2027' },
                        { value: 2026, labelKey: '2026', label: '2026' },
                        { value: 2025, labelKey: '2025', label: '2025' },
                        { value: 2024, labelKey: '2024', label: '2024' },
                    ],
                },
            ]);
        });

        it('should append facultyId select backed by MasterDataStore options when user can mutate funds', () => {
            mockBudgetStore.canMutateFunds.set(true);

            expect(component.budgetFilterConfigs()).toEqual([
                {
                    key: 'year',
                    type: 'select',
                    labelKey: 'finance.budgetManager.filters.fiscalYear',
                    defaultValue: 2026,
                    options: [
                        { value: 2027, labelKey: '2027', label: '2027' },
                        { value: 2026, labelKey: '2026', label: '2026' },
                        { value: 2025, labelKey: '2025', label: '2025' },
                        { value: 2024, labelKey: '2024', label: '2024' },
                    ],
                },
                {
                    key: 'facultyId',
                    type: 'select',
                    labelKey: 'shared.filter.labels.faculty',
                    defaultValue: 'ALL',
                    options: [
                        { value: 'ALL', labelKey: 'shared.filter.all', label: 'All Faculties' },
                        { value: 'IT', labelKey: 'faculty.it', label: 'Information Technology' },
                        { value: 'ECON', labelKey: 'faculty.econ', label: 'Economics' },
                    ],
                },
            ]);
        });

        it('should reactively add and remove facultyId filter when canMutateFunds changes', () => {
            expect(component.budgetFilterConfigs()).toHaveLength(1);

            mockBudgetStore.canMutateFunds.set(true);
            expect(component.budgetFilterConfigs()).toHaveLength(2);
            expect(component.budgetFilterConfigs()[1]?.key).toBe('facultyId');

            mockBudgetStore.canMutateFunds.set(false);
            expect(component.budgetFilterConfigs()).toHaveLength(1);
        });

        it('should shift fiscal year options to 2028..2025 when instantiated on 2027-01-01', () => {
            jest.setSystemTime(new Date('2027-01-01T12:00:00.000Z'));
            const nextYearFixture = TestBed.createComponent(BudgetManager);
            const nextYearComponent = nextYearFixture.componentInstance;

            expect(nextYearComponent.activeFilters()).toEqual({ year: 2027, facultyId: 'ALL' });
            expect(nextYearComponent.budgetFilterConfigs()[0]?.defaultValue).toBe(2027);
            expect(nextYearComponent.budgetFilterConfigs()[0]?.options).toEqual([
                { value: 2028, labelKey: '2028', label: '2028' },
                { value: 2027, labelKey: '2027', label: '2027' },
                { value: 2026, labelKey: '2026', label: '2026' },
                { value: 2025, labelKey: '2025', label: '2025' },
            ]);
        });
    });

    describe('ngOnInit', () => {
        it('should set faculty filter to ALL before loading overview for fiscal year 2026', () => {
            mockBudgetStore.canMutateFunds.set(true);

            component.ngOnInit();

            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith('ALL');
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2026);
            expect(getInvocationOrder(mockBudgetStore.setFacultyFilter)).toBeLessThan(
                getInvocationOrder(mockBudgetStore.loadOverview)
            );
        });

        // [ASSUMPTION] Assumes pre-populated string year and specific facultyId are supported before ngOnInit runs.
        it('should coerce pre-set string year and preserve pre-set facultyId during init', () => {
            component.activeFilters.set({ year: '2025', facultyId: FACULTY_IT });

            component.ngOnInit();

            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith(FACULTY_IT);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2025);
        });

        // [BUG-CHECK] Number(undefined) evaluates to NaN and passes NaN straight into BudgetStore.loadOverview.
        it('should not pass NaN to loadOverview when activeFilters.year is undefined on init', () => {
            component.activeFilters.set({ year: undefined, facultyId: 'ALL' });

            component.ngOnInit();

            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalledWith(NaN);
        });
    });

    describe('onBudgetFiltersChanged', () => {
        beforeEach(() => {
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.selectedYear.set(2026);
        });

        it('should update activeFilters and reload overview when year changes', () => {
            component.onBudgetFiltersChanged({ year: 2025, facultyId: FACULTY_IT });

            expect(component.activeFilters()).toEqual({ year: 2025, facultyId: FACULTY_IT });
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2025);
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith(FACULTY_IT);
        });

        it('should parse numeric string year and reload overview when different from selectedYear', () => {
            component.onBudgetFiltersChanged({ year: '2024', facultyId: 'ALL' });

            expect(component.activeFilters()).toEqual({ year: 2024, facultyId: 'ALL' });
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2024);
        });

        it('should skip loadOverview when submitted year matches store selectedYear', () => {
            component.onBudgetFiltersChanged({ year: 2026, facultyId: FACULTY_ECON });

            expect(component.activeFilters()).toEqual({ year: 2026, facultyId: FACULTY_ECON });
            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith(FACULTY_ECON);
        });

        it('should fall back to store selectedYear when year is undefined', () => {
            mockBudgetStore.selectedYear.set(2025);

            component.onBudgetFiltersChanged({ year: undefined, facultyId: 'ALL' });

            expect(component.activeFilters()).toEqual({ year: 2025, facultyId: 'ALL' });
            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
        });

        it('should fall back to ALL when facultyId is undefined', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });

            component.onBudgetFiltersChanged({ year: 2026, facultyId: undefined });

            expect(component.activeFilters()).toEqual({ year: 2026, facultyId: 'ALL' });
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith('ALL');
        });

        // [BUG-CHECK] ngOnInit calls setFacultyFilter before loadOverview, whereas onBudgetFiltersChanged reverses the order.
        it('should update faculty filter before calling loadOverview when fiscal year changes', () => {
            component.onBudgetFiltersChanged({ year: 2025, facultyId: FACULTY_IT });

            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledTimes(1);
            expect(getInvocationOrder(mockBudgetStore.setFacultyFilter)).toBeLessThan(
                getInvocationOrder(mockBudgetStore.loadOverview)
            );
        });

        // [BUG-CHECK] Nullish coalescing does not guard empty strings; Number('') yields 0 and calls loadOverview(0).
        it('should reject empty string year instead of coercing it to fiscal year 0', () => {
            component.onBudgetFiltersChanged({ year: '', facultyId: 'ALL' });

            expect(component.activeFilters().year).toBe(2026);
            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Non-numeric strings coerce to NaN, satisfy NaN !== 2026, and call loadOverview(NaN).
        it('should reject non-numeric string year instead of coercing it to NaN', () => {
            component.onBudgetFiltersChanged({ year: 'invalid', facultyId: 'ALL' });

            expect(component.activeFilters().year).toBe(2026);
            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Missing integer/range validation allows negative or fractional fiscal years to trigger loadOverview.
        it.each([-2026, 2026.5])(
            'should reject invalid numeric year %s instead of calling loadOverview',
            (invalidYear) => {
                component.onBudgetFiltersChanged({ year: invalidYear, facultyId: 'ALL' });

                expect(component.activeFilters().year).toBe(2026);
                expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
            }
        );

        // [BUG-CHECK] Empty string facultyId bypasses ?? 'ALL' and leaks '' to the store filter.
        it('should normalize empty string facultyId to ALL', () => {
            component.onBudgetFiltersChanged({
                year: 2026,
                facultyId: '' as unknown as FacultyId,
            });

            expect(component.activeFilters().facultyId).toBe('ALL');
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith('ALL');
        });

        // [ASSUMPTION] Assumes read-only users cannot bypass the hidden facultyId filter via programmatic/emitted values.
        it('should ignore unauthorized facultyId filter changes when user cannot mutate funds', () => {
            mockBudgetStore.canMutateFunds.set(false);

            component.onBudgetFiltersChanged({ year: 2026, facultyId: FACULTY_ECON });

            expect(mockBudgetStore.setFacultyFilter).not.toHaveBeenCalledWith(FACULTY_ECON);
        });
    });

    describe('triggerRefresh', () => {
        it('should invoke budgetStore.loadOverview with activeFilters.year', () => {
            component.triggerRefresh();

            expect(mockBudgetStore.loadOverview).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2026);
        });

        // [BUG-CHECK] Calling loadOverview() with no args reloads store.selectedYear instead of activeFilters.year if the two ever diverge.
        it('should reload activeFilters.year when it differs from store selectedYear', () => {
            component.activeFilters.set({ year: 2025, facultyId: 'ALL' });
            mockBudgetStore.selectedYear.set(2026);

            component.triggerRefresh();

            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2025);
        });
    });

    describe('openInitializeDialog', () => {
        beforeEach(() => {
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.selectedYear.set(2026);
        });

        it('should open InitializeFundDialogComponent with store data, active facultyId, and modal options', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_ECON });

            component.openInitializeDialog();

            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            const { component: openedComponent, config } = getFirstDialogCall(mockDialog.open);
            expect(openedComponent).toBe(InitializeFundDialogComponent);
            expect(config.data).toEqual({
                year: 2026,
                availableFaculties: [{ id: FACULTY_ECON, name: 'Economics' }],
                selectedFacultyId: FACULTY_ECON,
            });
            expect(config.viewContainerRef).toBeInstanceOf(ViewContainerRef);
            expect(config.disableClose).toBe(true);
            expect(config.autoFocus).toBe(false);
            expect(config.width).toBe('auto');
            expect(config.maxWidth).toBe('96vw');
            expect(config.panelClass).toBe('floating-multi-modal-panel');
        });

        it('should pass undefined selectedFacultyId when active faculty filter is ALL', () => {
            component.activeFilters.set({ year: 2026, facultyId: 'ALL' });

            component.openInitializeDialog();

            const { config } = getFirstDialogCall(mockDialog.open);
            expect(config.data).toEqual({
                year: 2026,
                availableFaculties: [{ id: FACULTY_ECON, name: 'Economics' }],
                selectedFacultyId: undefined,
            });
        });

        it('should not modify activeFilters or store filter when dialog closes with null', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });

            component.openInitializeDialog();
            afterClosedSubject.next(null);
            afterClosedSubject.complete();

            expect(component.activeFilters()).toEqual({ year: 2026, facultyId: FACULTY_IT });
            expect(mockBudgetStore.setFacultyFilter).not.toHaveBeenCalled();
        });

        it('should sync only year without calling loadOverview again (BudgetStore.initializeFund handles year reload)', () => {
            component.activeFilters.set({ year: 2026, facultyId: 'ALL' });

            component.openInitializeDialog();
            afterClosedSubject.next({
                year: 2027,
                facultyId: FACULTY_ECON,
            } as unknown as InitializeFundDialogResult);
            afterClosedSubject.complete();

            expect(component.activeFilters()).toEqual({ year: 2027, facultyId: 'ALL' });
            expect(mockBudgetStore.setFacultyFilter).not.toHaveBeenCalled();
            expect(mockBudgetStore.loadOverview).not.toHaveBeenCalled();
        });

        it('should sync only facultyId and update store filter when result faculty differs in the same year', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });

            component.openInitializeDialog();
            afterClosedSubject.next({
                year: 2026,
                facultyId: FACULTY_ECON,
            } as unknown as InitializeFundDialogResult);
            afterClosedSubject.complete();

            expect(component.activeFilters()).toEqual({ year: 2026, facultyId: FACULTY_ECON });
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith(FACULTY_ECON);
        });

        it('should sync both year and facultyId and update store filter when both differ', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });

            component.openInitializeDialog();
            afterClosedSubject.next({
                year: 2027,
                facultyId: FACULTY_ECON,
            } as unknown as InitializeFundDialogResult);
            afterClosedSubject.complete();

            expect(component.activeFilters()).toEqual({ year: 2027, facultyId: FACULTY_ECON });
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.setFacultyFilter).toHaveBeenCalledWith(FACULTY_ECON);
        });

        it('should leave activeFilters and store filter untouched when result matches current year and faculty', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });

            component.openInitializeDialog();
            afterClosedSubject.next({
                year: 2026,
                facultyId: FACULTY_IT,
            } as unknown as InitializeFundDialogResult);
            afterClosedSubject.complete();

            expect(component.activeFilters()).toEqual({ year: 2026, facultyId: FACULTY_IT });
            expect(mockBudgetStore.setFacultyFilter).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Unlike onDrawerAdjustRequested and the template @if block, openInitializeDialog lacks a canMutateFunds() guard.
        it('should not open InitializeFundDialogComponent when user lacks mutation permission', () => {
            mockBudgetStore.canMutateFunds.set(false);

            component.openInitializeDialog();

            expect(mockDialog.open).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Template disables the button when uninitializedFaculties is empty, but the method itself does not enforce the same guard.
        it('should not open InitializeFundDialogComponent when uninitializedFaculties is empty', () => {
            mockBudgetStore.uninitializedFaculties.set([]);

            component.openInitializeDialog();

            expect(mockDialog.open).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Passes activeFilters.facultyId directly even when that faculty is absent from uninitializedFaculties.
        it('should not pre-select active facultyId when it is not in uninitializedFaculties', () => {
            component.activeFilters.set({ year: 2026, facultyId: FACULTY_IT });
            mockBudgetStore.uninitializedFaculties.set([{ id: FACULTY_ECON, name: 'Economics' }]);

            component.openInitializeDialog();

            const { config } = getFirstDialogCall(mockDialog.open);
            expect((config.data as { selectedFacultyId?: FacultyId }).selectedFacultyId).toBeUndefined();
        });
    });

    describe('openAdjustDialog', () => {
        beforeEach(() => {
            mockBudgetStore.canMutateFunds.set(true);
        });

        it('should open AdjustFundDialogComponent with default TOP_UP mode and modal options', () => {
            const fund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });

            component.openAdjustDialog(fund);

            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            const { component: openedComponent, config } = getFirstDialogCall(mockDialog.open);
            expect(openedComponent).toBe(AdjustFundDialogComponent);
            expect(config.data).toEqual({
                fund,
                initialMode: 'TOP_UP',
            });
            expect(config.viewContainerRef).toBeInstanceOf(ViewContainerRef);
            expect(config.disableClose).toBe(true);
            expect(config.autoFocus).toBe(false);
            expect(config.width).toBe('auto');
            expect(config.maxWidth).toBe('96vw');
            expect(config.panelClass).toBe('floating-multi-modal-panel');
        });

        it('should forward explicit DEDUCTION mode matching BudgetStore.adjustFund contract', () => {
            const fund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });
            const deductionMode = 'DEDUCTION' as unknown as FundAdjustmentMode;

            component.openAdjustDialog(fund, deductionMode);

            const { config } = getFirstDialogCall(mockDialog.open);
            expect(config.data).toEqual({
                fund,
                initialMode: deductionMode,
            });
        });

        // [BUG-CHECK] Unlike onDrawerAdjustRequested and the template @if block, openAdjustDialog does not check canMutateFunds().
        it('should not open AdjustFundDialogComponent when user lacks mutation permission', () => {
            mockBudgetStore.canMutateFunds.set(false);
            const fund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });

            component.openAdjustDialog(fund);

            expect(mockDialog.open).not.toHaveBeenCalled();
        });

        // [BUG-CHECK] Unlike onDrawerAdjustRequested and the table button [disabled] binding, openAdjustDialog does not reject FROZEN or CLOSED funds.
        it.each(['FROZEN', 'CLOSED'])(
            'should not open AdjustFundDialogComponent when fund status is %s',
            (inactiveStatus) => {
                const fund = createFundFixture({
                    status: inactiveStatus as unknown as DepartmentFundViewItem['status'],
                });

                component.openAdjustDialog(fund);

                expect(mockDialog.open).not.toHaveBeenCalled();
            }
        );
    });

    describe('audit drawer methods', () => {
        it('should call budgetStore.openAuditLedger with the selected fund', () => {
            const fund = createFundFixture();

            component.openAuditDrawer(fund);

            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledWith(fund);
        });

        it('should call budgetStore.closeAuditLedger when an active audit fund exists', () => {
            mockBudgetStore.activeAuditFund.set(createFundFixture());

            component.closeAuditDrawer();

            expect(mockBudgetStore.closeAuditLedger).toHaveBeenCalledTimes(1);
        });

        it('should not call budgetStore.closeAuditLedger when activeAuditFund is null', () => {
            mockBudgetStore.activeAuditFund.set(null);

            component.closeAuditDrawer();

            expect(mockBudgetStore.closeAuditLedger).not.toHaveBeenCalled();
        });
    });

    describe('onDrawerAdjustRequested', () => {
        it('should open AdjustFundDialogComponent in TOP_UP mode when fund is ACTIVE and user can mutate', () => {
            const activeFund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });
            mockBudgetStore.activeAuditFund.set(activeFund);
            mockBudgetStore.canMutateFunds.set(true);

            component.onDrawerAdjustRequested();

            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            const { component: openedComponent, config } = getFirstDialogCall(mockDialog.open);
            expect(openedComponent).toBe(AdjustFundDialogComponent);
            expect(config.data).toEqual({
                fund: activeFund,
                initialMode: 'TOP_UP',
            });
        });

        it('should do nothing when activeAuditFund is null', () => {
            mockBudgetStore.activeAuditFund.set(null);
            mockBudgetStore.canMutateFunds.set(true);

            component.onDrawerAdjustRequested();

            expect(mockDialog.open).not.toHaveBeenCalled();
        });

        it.each(['FROZEN', 'CLOSED'])(
            'should do nothing when activeAuditFund status is %s',
            (inactiveStatus) => {
                mockBudgetStore.activeAuditFund.set(
                    createFundFixture({
                        status: inactiveStatus as unknown as DepartmentFundViewItem['status'],
                    })
                );
                mockBudgetStore.canMutateFunds.set(true);

                component.onDrawerAdjustRequested();

                expect(mockDialog.open).not.toHaveBeenCalled();
            }
        );

        it('should do nothing when user cannot mutate funds', () => {
            mockBudgetStore.activeAuditFund.set(createFundFixture({ status: DepartmentFundStatus.ACTIVE }));
            mockBudgetStore.canMutateFunds.set(false);

            component.onDrawerAdjustRequested();

            expect(mockDialog.open).not.toHaveBeenCalled();
        });
    });

    describe('template bindings and DOM interactions', () => {
        function getNormalizedText(selector: string): string {
            const element = fixture.nativeElement.querySelector(selector) as HTMLElement | null;
            return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
        }

        it('should bind configs and activeFilters to lib-filter and handle filterChange events', () => {
            mockBudgetStore.canMutateFunds.set(true);
            fixture.detectChanges();
            mockBudgetStore.loadOverview.mockClear();

            const filterDebugEl = fixture.debugElement.query(By.directive(StubFilterComponent));
            const filterStub = filterDebugEl.componentInstance as StubFilterComponent;

            expect(filterStub.configs()).toHaveLength(2);
            expect(filterStub.value()).toEqual({ year: 2026, facultyId: 'ALL' });

            filterStub.filterChange.emit({ year: 2025, facultyId: FACULTY_IT });
            fixture.detectChanges();

            expect(component.activeFilters()).toEqual({ year: 2025, facultyId: FACULTY_IT });
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2025);
        });

        it('should hide Initialize Fund button when user cannot mutate funds', () => {
            mockBudgetStore.canMutateFunds.set(false);
            fixture.detectChanges();

            const initBtn = fixture.nativeElement.querySelector('.budget-toolbar button');
            expect(initBtn).toBeNull();
        });

        it('should disable Initialize Fund button when uninitializedFaculties is empty', () => {
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.uninitializedFaculties.set([]);
            fixture.detectChanges();

            const initBtn = fixture.nativeElement.querySelector(
                '.budget-toolbar button'
            ) as HTMLButtonElement | null;
            expect(initBtn).not.toBeNull();
            expect(initBtn?.disabled).toBe(true);
        });

        it('should open initialize dialog when enabled Initialize Fund button is clicked', () => {
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.uninitializedFaculties.set([{ id: FACULTY_ECON, name: 'Economics' }]);
            fixture.detectChanges();

            const initBtn = fixture.nativeElement.querySelector(
                '.budget-toolbar button'
            ) as HTMLButtonElement | null;
            expect(initBtn?.disabled).toBe(false);

            initBtn?.click();

            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            expect(getFirstDialogCall(mockDialog.open).component).toBe(InitializeFundDialogComponent);
        });

        it('should render formatted summary KPI cards', () => {
            mockBudgetStore.summaryTotals.set({
                totalBudget: 250_000_000,
                allocatedBudget: 175_500_000,
                remainingBudget: 74_500_000,
            });
            fixture.detectChanges();

            expect(getNormalizedText('.budget-kpi-card--primary .kpi-value')).toBe('250,000,000 TWD');
            expect(getNormalizedText('.budget-kpi-card--warning .kpi-value')).toBe('175,500,000 TWD');
            expect(getNormalizedText('.budget-kpi-card--success .kpi-value')).toBe('74,500,000 TWD');
        });

        it('should render table row cells with formatted amounts, dd/MM/yyyy date, and status badge class', () => {
            mockBudgetStore.viewFunds.set([
                createFundFixture({
                    facultyId: FACULTY_IT,
                    facultyName: 'Information Technology',
                    status: DepartmentFundStatus.ACTIVE,
                    totalBudget: 100_000_000,
                    allocatedBudget: 40_000_000,
                    remainingBudget: 60_000_000,
                    utilizationRate: 40,
                    updatedAt: '2026-06-10T12:00:00.000Z',
                }),
            ]);
            fixture.detectChanges();

            // [ASSUMPTION] facultyCode column currently renders fund.facultyId; verify until DepartmentFund confirms whether a distinct facultyCode field exists.
            expect(getNormalizedText('td.identity-code-wrapper code')).toBe('IT');
            expect(getNormalizedText('td.mat-column-facultyName')).toBe('Information Technology');
            expect(
                fixture.nativeElement
                    .querySelector('td.mat-column-status .badge-fund-status')
                    ?.classList.contains('fund-status-active')
            ).toBe(true);
            expect(getNormalizedText('td.mat-column-totalBudget')).toBe('100,000,000 TWD');
            expect(getNormalizedText('td.mat-column-allocatedBudget span')).toBe('40,000,000 TWD');
            expect(getNormalizedText('.utilization-percent')).toBe('40%');
            expect(getNormalizedText('td.mat-column-remainingBudget')).toBe('60,000,000 TWD');
            expect(getNormalizedText('td.mat-column-updatedAt')).toBe('10/06/2026');
        });

        it.each([
            { status: 'ACTIVE', expectedClass: 'fund-status-active' },
            { status: 'FROZEN', expectedClass: 'fund-status-frozen' },
            { status: 'CLOSED', expectedClass: 'fund-status-closed' },
        ])('should apply $expectedClass for status $status', ({ status, expectedClass }) => {
            mockBudgetStore.viewFunds.set([
                createFundFixture({
                    status: status as unknown as DepartmentFundViewItem['status'],
                }),
            ]);
            fixture.detectChanges();

            const badge = fixture.nativeElement.querySelector(
                'td.mat-column-status .badge-fund-status'
            ) as HTMLElement | null;
            expect(badge?.classList.contains(expectedClass)).toBe(true);
        });

        it.each([
            { rate: 0, expectMedium: false, expectHigh: false, expectedWidth: '0%' },
            { rate: 59, expectMedium: false, expectHigh: false, expectedWidth: '59%' },
            { rate: 60, expectMedium: true, expectHigh: false, expectedWidth: '60%' },
            { rate: 84, expectMedium: true, expectHigh: false, expectedWidth: '84%' },
            { rate: 85, expectMedium: false, expectHigh: true, expectedWidth: '85%' },
            { rate: 120, expectMedium: false, expectHigh: true, expectedWidth: '100%' },
        ])(
            'should style utilization bar correctly at rate=$rate%',
            ({ rate, expectMedium, expectHigh, expectedWidth }) => {
                mockBudgetStore.viewFunds.set([createFundFixture({ utilizationRate: rate })]);
                fixture.detectChanges();

                const fillEl = fixture.nativeElement.querySelector('.utilization-fill') as HTMLElement | null;
                expect(fillEl?.classList.contains('utilization-fill--medium')).toBe(expectMedium);
                expect(fillEl?.classList.contains('utilization-fill--high')).toBe(expectHigh);
                expect(fillEl?.style.width).toBe(expectedWidth);
            }
        );

        // [BUG-CHECK] Template only clamps utilizationRate above 100%; negative values are bound raw instead of clamped to 0%.
        it('should clamp negative utilizationRate bar width to 0%', () => {
            mockBudgetStore.viewFunds.set([createFundFixture({ utilizationRate: -10 })]);
            fixture.detectChanges();

            const fillEl = fixture.nativeElement.querySelector('.utilization-fill') as HTMLElement | null;
            expect(fillEl?.style.width).toBe('0%');
        });

        it('should open audit drawer when clicking a table data cell', () => {
            const fund = createFundFixture();
            mockBudgetStore.viewFunds.set([fund]);
            fixture.detectChanges();

            const nameCell = fixture.nativeElement.querySelector(
                'td.mat-column-facultyName'
            ) as HTMLElement | null;
            nameCell?.click();

            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledWith(fund);
        });

        it('should stop propagation when clicking History button so openAuditLedger runs only once', () => {
            const fund = createFundFixture();
            mockBudgetStore.viewFunds.set([fund]);
            fixture.detectChanges();

            const historyBtn = fixture.nativeElement.querySelector(
                'button.action-history'
            ) as HTMLButtonElement | null;
            historyBtn?.click();

            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.openAuditLedger).toHaveBeenCalledWith(fund);
        });

        it('should hide Adjust button when user cannot mutate funds', () => {
            mockBudgetStore.canMutateFunds.set(false);
            mockBudgetStore.viewFunds.set([createFundFixture({ status: DepartmentFundStatus.ACTIVE })]);
            fixture.detectChanges();

            expect(fixture.nativeElement.querySelector('button.action-adjust')).toBeNull();
        });

        it.each(['FROZEN', 'CLOSED'])(
            'should disable Adjust button when fund status is %s',
            (inactiveStatus) => {
                mockBudgetStore.canMutateFunds.set(true);
                mockBudgetStore.viewFunds.set([
                    createFundFixture({
                        status: inactiveStatus as unknown as DepartmentFundViewItem['status'],
                    }),
                ]);
                fixture.detectChanges();

                const adjustBtn = fixture.nativeElement.querySelector(
                    'button.action-adjust'
                ) as HTMLButtonElement | null;
                expect(adjustBtn).not.toBeNull();
                expect(adjustBtn?.disabled).toBe(true);
            }
        );

        it('should open adjust dialog without opening audit drawer when clicking enabled Adjust button', () => {
            const fund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.viewFunds.set([fund]);
            fixture.detectChanges();

            const adjustBtn = fixture.nativeElement.querySelector(
                'button.action-adjust'
            ) as HTMLButtonElement | null;
            expect(adjustBtn?.disabled).toBe(false);

            adjustBtn?.click();

            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            expect(getFirstDialogCall(mockDialog.open).component).toBe(AdjustFundDialogComponent);
            expect(mockBudgetStore.openAuditLedger).not.toHaveBeenCalled();
        });

        it('should pass store loading state to seLoading directive and hide empty state while loading', () => {
            mockBudgetStore.isLoading.set(true);
            mockBudgetStore.viewFunds.set([]);
            mockBudgetStore.errorMessage.set(null);
            fixture.detectChanges();

            const loadingDebugEl = fixture.debugElement.query(By.directive(StubLoadingDirective));
            const loadingStub = loadingDebugEl.injector.get(StubLoadingDirective);
            expect(loadingStub.seLoading()).toBe(true);
            expect(fixture.nativeElement.querySelector('.empty-state-wrapper')).toBeNull();
            expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
        });

        it('should render empty state when no data, no error, and not loading', () => {
            mockBudgetStore.isLoading.set(false);
            mockBudgetStore.viewFunds.set([]);
            mockBudgetStore.errorMessage.set(null);
            fixture.detectChanges();

            expect(fixture.nativeElement.querySelector('.empty-state-wrapper')).not.toBeNull();
            expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
        });

        it('should render error alert in empty table and invoke triggerRefresh on retry click', () => {
            mockBudgetStore.isLoading.set(false);
            mockBudgetStore.viewFunds.set([]);
            mockBudgetStore.errorMessage.set('finance.budgetManager.errors.loadFailed');
            fixture.detectChanges();
            mockBudgetStore.loadOverview.mockClear();

            const alertEl = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement | null;
            expect(alertEl?.textContent).toContain('finance.budgetManager.errors.loadFailed');

            const retryBtn = fixture.nativeElement.querySelector(
                'button.retry-btn'
            ) as HTMLButtonElement | null;
            retryBtn?.click();

            expect(mockBudgetStore.loadOverview).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.loadOverview).toHaveBeenCalledWith(2026);
        });

        // [BUG-CHECK] BudgetStore preserves stale funds when a refresh or year switch fails and sets errorMessage, but the alert only lives inside *matNoDataRow so the error is completely hidden.
        it('should display error alert even when stale funds remain in viewFunds after failed refresh', () => {
            mockBudgetStore.isLoading.set(false);
            mockBudgetStore.viewFunds.set([createFundFixture()]);
            mockBudgetStore.errorMessage.set('finance.budgetManager.errors.loadFailed');
            fixture.detectChanges();

            const alertEl = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement | null;
            expect(alertEl).not.toBeNull();
        });

        it('should bind audit drawer inputs/outputs and wire mat-drawer closed event', () => {
            const activeFund = createFundFixture({ status: DepartmentFundStatus.ACTIVE });
            const sampleLogs = [{ id: 'log-1' }];
            mockBudgetStore.canMutateFunds.set(true);
            mockBudgetStore.activeAuditFund.set(activeFund);
            mockBudgetStore.auditLogs.set(sampleLogs);
            mockBudgetStore.isLoadingLogs.set(true);
            mockBudgetStore.isLoadingMoreLogs.set(true);
            mockBudgetStore.auditNextCursor.set('cursor-2');
            mockBudgetStore.auditError.set('finance.budgetManager.errors.loadLogsFailed');
            fixture.detectChanges();

            const drawerDebugEl = fixture.debugElement.query(By.directive(MatDrawer));
            const matDrawer = drawerDebugEl.componentInstance as MatDrawer;
            const closeSpy = jest.spyOn(matDrawer, 'close');

            expect(matDrawer.opened).toBe(true);

            const auditStubDebugEl = fixture.debugElement.query(
                By.directive(StubBudgetAuditDrawerComponent)
            );
            const auditStub = auditStubDebugEl.componentInstance as StubBudgetAuditDrawerComponent;

            expect(auditStub.fund()).toBe(activeFund);
            expect(auditStub.auditLogs()).toEqual(sampleLogs);
            expect(auditStub.isLoading()).toBe(true);
            expect(auditStub.isLoadingMore()).toBe(true);
            expect(auditStub.hasMore()).toBe(true);
            expect(auditStub.error()).toBe('finance.budgetManager.errors.loadLogsFailed');
            expect(auditStub.canAdjust()).toBe(true);

            auditStub.loadMore.emit();
            auditStub.retry.emit();
            auditStub.adjustRequested.emit();
            auditStub.closed.emit();

            expect(mockBudgetStore.loadMoreAuditLogs).toHaveBeenCalledTimes(1);
            expect(mockBudgetStore.retryAuditLogs).toHaveBeenCalledTimes(1);
            expect(mockDialog.open).toHaveBeenCalledTimes(1);
            expect(closeSpy).toHaveBeenCalledTimes(1);

            drawerDebugEl.triggerEventHandler('closed', undefined);
            expect(mockBudgetStore.closeAuditLedger).toHaveBeenCalledTimes(1);
        });

        it('should report hasMore=false when auditNextCursor is null and close mat-drawer without extra store call if already cleared', () => {
            mockBudgetStore.activeAuditFund.set(null);
            mockBudgetStore.auditNextCursor.set(null);
            fixture.detectChanges();

            const drawerDebugEl = fixture.debugElement.query(By.directive(MatDrawer));
            const matDrawer = drawerDebugEl.componentInstance as MatDrawer;
            const auditStub = fixture.debugElement.query(By.directive(StubBudgetAuditDrawerComponent))
                .componentInstance as StubBudgetAuditDrawerComponent;

            expect(matDrawer.opened).toBe(false);
            expect(auditStub.hasMore()).toBe(false);

            drawerDebugEl.triggerEventHandler('closed', undefined);
            expect(mockBudgetStore.closeAuditLedger).not.toHaveBeenCalled();
        });
    });
});