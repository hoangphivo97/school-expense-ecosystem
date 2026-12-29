import { TestBed } from "@angular/core/testing";
import { BudgetApiService } from "./budget-api.service";
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpErrorResponse, provideHttpClient } from "@angular/common/http";
import { API_BASE_URL } from "@school-expense-ecosystem/shared/tokens";
import { AdjustDepartmentFundPayload, BudgetTransactionType, DepartmentFund, InitializeDepartmentFundPayload, PaginatedBudgetAuditLogs } from "@school-expense-ecosystem/finance/types";
import { FacultyId } from "@school-expense-ecosystem/shared/types";

describe('BudgetApi', () => {
    let service: BudgetApiService;
    let httpMock: HttpTestingController

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                BudgetApiService,
                provideHttpClient(),
                provideHttpClientTesting(),
                {
                    provide: API_BASE_URL, useValue: 'http://localhost:3000'
                },
            ]
        })

        service = TestBed.inject(BudgetApiService);
        httpMock = TestBed.inject(HttpTestingController);
    })

    afterEach(() => {
        httpMock.verify();
    })

    describe('getAnnualOverview', () => {
        it('sends GET without query params when query is omitted', () => {
            const mockFunds = [{ fundId: "FIT_DEPT_2026" }];
            let actual: DepartmentFund[] | undefined;

            service.getAnnualOverview().subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/overview'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual([]);

            req.flush(mockFunds);
            expect(actual).toEqual(mockFunds);
        });

        it('sends year and facultyId query params when provided', () => {
            const mockFunds = [{ fundId: 'FIT_DEPT_2026' }] as DepartmentFund[];
            let actual: DepartmentFund[] | undefined;

            service
                .getAnnualOverview({ year: 2026, facultyId: FacultyId.FIT })
                .subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/overview'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual(['year', 'facultyId']);
            expect(req.request.params.get('year')).toBe('2026');
            expect(req.request.params.get('facultyId')).toBe('FIT');

            req.flush(mockFunds);
            expect(actual).toEqual(mockFunds);
        });

        it('includes year=0 and omits empty facultyId', () => {
            service
                .getAnnualOverview({ year: 0, facultyId: '' as FacultyId })
                .subscribe();

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/overview'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual(['year']);
            expect(req.request.params.get('year')).toBe('0');
            expect(req.request.params.has('facultyId')).toBe(false);

            req.flush([]);
        });
    });

    describe('initializeFund', () => {
        it('sends POST with payload body and returns created fund', () => {
            // Minimal cast used until shared finance test fixtures are extracted in a follow-up PR
            const payload = {
                facultyId: FacultyId.FIT,
                year: 2026,
            } as unknown as InitializeDepartmentFundPayload;
            const mockCreated = { fundId: 'FIT_DEPT_2026' } as DepartmentFund;
            let actual: DepartmentFund | undefined;

            service.initializeFund(payload).subscribe((res) => (actual = res));

            const req = httpMock.expectOne('http://localhost:3000/api/budgets/initialize');
            expect(req.request.method).toBe('POST');
            expect(req.request.body).toEqual(payload);

            req.flush(mockCreated);
            expect(actual).toEqual(mockCreated);
        });
    });

    describe('topUpFund', () => {
        const payload = {
            amount: 50000,
            referenceDocType: 'OFFICIAL_MEMO',
            referenceDocNo: 'OM-2026-01',
            reason: 'Supplemental allocation',
        } as unknown as AdjustDepartmentFundPayload;

        it('sends PATCH to top-up endpoint with payload body', () => {
            const mockUpdated = { fundId: 'FIT_DEPT_2026' } as DepartmentFund;
            let actual: DepartmentFund | undefined;

            service.topUpFund('FIT_DEPT_2026', payload).subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                'http://localhost:3000/api/budgets/FIT_DEPT_2026/top-up'
            );
            expect(req.request.method).toBe('PATCH');
            expect(req.request.body).toEqual(payload);

            req.flush(mockUpdated);
            expect(actual).toEqual(mockUpdated);
        });

        it('encodes special characters in fundId path segment', () => {
            service.topUpFund('FIT/2026 A', payload).subscribe();

            // Hardcode encoded URL to verify encodeURIComponent independently from BE naming rules
            const req = httpMock.expectOne(
                'http://localhost:3000/api/budgets/FIT%2F2026%20A/top-up'
            );
            expect(req.request.method).toBe('PATCH');

            req.flush({} as DepartmentFund);
        });
    });

    describe('deductFund', () => {
        const payload = {
            amount: 10000,
            referenceDocType: 'OFFICIAL_MEMO',
            referenceDocNo: 'OM-2026-02',
            reason: 'Budget reallocation',
        } as unknown as AdjustDepartmentFundPayload;

        it('sends PATCH to deduct endpoint with payload body', () => {
            const mockUpdated = { fundId: 'FIT_DEPT_2026' } as DepartmentFund;
            let actual: DepartmentFund | undefined;

            service.deductFund('FIT_DEPT_2026', payload).subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                'http://localhost:3000/api/budgets/FIT_DEPT_2026/deduct'
            );
            expect(req.request.method).toBe('PATCH');
            expect(req.request.body).toEqual(payload);

            req.flush(mockUpdated);
            expect(actual).toEqual(mockUpdated);
        });

        it('encodes special characters in fundId path segment', () => {
            service.deductFund('FIT/2026 A', payload).subscribe();

            // Hardcode encoded URL to verify encodeURIComponent independently from BE naming rules
            const req = httpMock.expectOne(
                'http://localhost:3000/api/budgets/FIT%2F2026%20A/deduct'
            );
            expect(req.request.method).toBe('PATCH');

            req.flush({} as DepartmentFund);
        });
    });

    describe('getAuditLogs', () => {
        it('sends GET without query params when query is omitted', () => {
            const mockResponse = {} as unknown as PaginatedBudgetAuditLogs;
            let actual: PaginatedBudgetAuditLogs | undefined;

            service.getAuditLogs().subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/audit-logs'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual([]);

            req.flush(mockResponse);
            expect(actual).toEqual(mockResponse);
        });

        it('sends all query params when provided', () => {
            const mockResponse = { items: [] } as unknown as PaginatedBudgetAuditLogs;
            let actual: PaginatedBudgetAuditLogs | undefined;

            service
                .getAuditLogs({
                    fundId: 'FIT_DEPT_2026',
                    facultyId: FacultyId.FIT,
                    year: 2026,
                    type: 'TOP_UP' as BudgetTransactionType,
                    limit: 20,
                    cursor: 'cursor-20',
                })
                .subscribe((res) => (actual = res));

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/audit-logs'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual([
                'fundId',
                'facultyId',
                'year',
                'type',
                'limit',
                'cursor',
            ]);
            expect(req.request.params.get('fundId')).toBe('FIT_DEPT_2026');
            expect(req.request.params.get('facultyId')).toBe('FIT');
            expect(req.request.params.get('year')).toBe('2026');
            expect(req.request.params.get('type')).toBe('TOP_UP');
            expect(req.request.params.get('limit')).toBe('20');
            expect(req.request.params.get('cursor')).toBe('cursor-20');

            req.flush(mockResponse);
            expect(actual).toEqual(mockResponse);
        });

        it('includes numeric zero params and omits empty string params', () => {
            service
                .getAuditLogs({
                    fundId: '',
                    facultyId: '' as FacultyId,
                    year: 0,
                    type: '' as BudgetTransactionType,
                    limit: 0,
                    cursor: '',
                })
                .subscribe();

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/audit-logs'
            );
            expect(req.request.method).toBe('GET');
            expect(req.request.params.keys()).toEqual(['year', 'limit']);
            expect(req.request.params.get('year')).toBe('0');
            expect(req.request.params.get('limit')).toBe('0');
            expect(req.request.params.has('fundId')).toBe(false);
            expect(req.request.params.has('facultyId')).toBe(false);
            expect(req.request.params.has('type')).toBe(false);
            expect(req.request.params.has('cursor')).toBe(false);

            req.flush({});
        });
    });

    describe('error propagation', () => {
        it('propagates HTTP error responses without emitting next', () => {
            const nextSpy = jest.fn();
            let capturedError: HttpErrorResponse | undefined;

            service.getAnnualOverview({ year: 2026 }).subscribe({
                next: nextSpy,
                error: (err: HttpErrorResponse) => (capturedError = err),
            });

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/overview'
            );
            req.flush(
                { message: 'Forbidden' },
                { status: 403, statusText: 'Forbidden' }
            );

            expect(nextSpy).not.toHaveBeenCalled();
            expect(capturedError?.status).toBe(403);
            expect(capturedError?.error).toEqual({ message: 'Forbidden' });
        });

        it('propagates network failure as status 0', () => {
            const nextSpy = jest.fn();
            let capturedError: HttpErrorResponse | undefined;

            service.getAnnualOverview({ year: 2026 }).subscribe({
                next: nextSpy,
                error: (err: HttpErrorResponse) => (capturedError = err),
            });

            const req = httpMock.expectOne(
                (r) => r.url === 'http://localhost:3000/api/budgets/overview'
            );
            req.error(new ProgressEvent('error'));

            expect(nextSpy).not.toHaveBeenCalled();
            expect(capturedError?.status).toBe(0);
        });
    });

})

