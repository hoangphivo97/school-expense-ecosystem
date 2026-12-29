import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BudgetApiService, BudgetStore } from '@school-expense-ecosystem/finance/data-access';
import {
  BudgetReferenceDocType,
  DepartmentFund,
  DepartmentFundStatus,
} from '@school-expense-ecosystem/finance/types';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { Faculty, FacultyId } from '@school-expense-ecosystem/shared/types';
import { of, Subject, throwError } from 'rxjs';
import {
  InitializeFundDialogComponent,
  InitializeFundDialogData,
} from './initialize-fund-dialog.component';

describe('InitializeFundDialogComponent', () => {
  const fitFaculty: Faculty = { id: FacultyId.FIT, name: 'Faculty of IT', isActive: true };
  const dialogData: InitializeFundDialogData = {
    year: 2026,
    availableFaculties: [fitFaculty],
    selectedFacultyId: FacultyId.FIT,
  };

  let component: InitializeFundDialogComponent;
  let fixture: ComponentFixture<InitializeFundDialogComponent>;
  let dialogRefMock: { close: jest.Mock };
  let budgetApiMock: { getAnnualOverview: jest.Mock };
  let budgetStoreMock: {
    isMutating: ReturnType<typeof signal<boolean>>;
    initializeFund: jest.Mock;
  };
  let snackBarMock: { open: jest.Mock };

  const setup = async (overviewReturn: unknown = of([])) => {
    dialogRefMock = { close: jest.fn() };
    budgetApiMock = { getAnnualOverview: jest.fn(() => overviewReturn) };
    budgetStoreMock = {
      isMutating: signal(false),
      initializeFund: jest.fn(() =>
        of<DepartmentFund>({
          fundId: 'FIT_DEPT_2026',
          facultyId: FacultyId.FIT,
          year: 2026,
          totalBudget: 100000,
          allocatedBudget: 0,
          remainingBudget: 100000,
          status: DepartmentFundStatus.ACTIVE,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })
      ),
    };
    snackBarMock = { open: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [
        InitializeFundDialogComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
        { provide: MatDialogRef, useValue: dialogRefMock },
        { provide: BudgetApiService, useValue: budgetApiMock },
        { provide: BudgetStore, useValue: budgetStoreMock },
        { provide: MasterDataStore, useValue: { faculties: signal([fitFaculty]) } },
        { provide: MatSnackBar, useValue: snackBarMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InitializeFundDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('should create', async () => {
    await setup();
    expect(component).toBeTruthy();
  });

  it('shows primary error banner and blocks review when overview request fails', async () => {
    await setup(throwError(() => new Error('timeout')));

    expect(component.yearFacultiesLoadError()).toBe('finance.budgetManager.errors.loadFailed');
    expect(component.availableFacultiesForYear()).toEqual([]);
    expect(component.canProceedToReview()).toBe(false);

    const errorBanner = fixture.nativeElement.querySelector('.themed-alert.danger');
    expect(errorBanner).not.toBeNull();
  });

  it('keeps loading flag true when an older year request is cancelled by switchMap', async () => {
    const req2026$ = new Subject<DepartmentFund[]>();
    const req2027$ = new Subject<DepartmentFund[]>();
    await setup(req2026$);

    expect(component.isLoadingYearFaculties()).toBe(true);

    budgetApiMock.getAnnualOverview.mockReturnValueOnce(req2027$);
    component.form.controls.year.setValue(2027);

    expect(req2026$.observed).toBe(false);
    expect(component.isLoadingYearFaculties()).toBe(true);

    req2027$.next([]);
    req2027$.complete();
    expect(component.isLoadingYearFaculties()).toBe(false);
    expect(component.availableFacultiesForYear()).toEqual([fitFaculty]);
  });

  it('submits trimmed payload only after review and confirmation', async () => {
    await setup();

    component.form.patchValue({
      referenceDocType: BudgetReferenceDocType.OFFICIAL_DISPATCH,
      referenceDocNo: '  QD-100  ',
      reason: '  Annual budget init  ',
    });

    component.openReviewCard();
    component.onSubmit();
    expect(budgetStoreMock.initializeFund).not.toHaveBeenCalled();

    component.isConfirmed.set(true);
    component.onSubmit();

    expect(budgetStoreMock.initializeFund).toHaveBeenCalledWith({
      facultyId: FacultyId.FIT,
      year: 2026,
      totalBudget: 100000,
      referenceDocType: BudgetReferenceDocType.OFFICIAL_DISPATCH,
      referenceDocNo: 'QD-100',
      reason: 'Annual budget init',
    });
    expect(dialogRefMock.close).toHaveBeenCalledWith({
      year: 2026,
      facultyId: FacultyId.FIT,
    });
  });
});