import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  AdjustDepartmentFundPayload,
  DepartmentFund,
  GetAnnualFundsQueryPayload,
  GetBudgetAuditLogsQueryPayload,
  InitializeDepartmentFundPayload,
  PaginatedBudgetAuditLogs,
} from '@school-expense-ecosystem/finance/types';
import { API_BASE_URL } from '@school-expense-ecosystem/shared/tokens';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class BudgetApiService {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly apiUrl = `${this.baseUrl}/api/budgets`;
  private readonly http = inject(HttpClient);

  getAnnualOverview(query: GetAnnualFundsQueryPayload = {}): Observable<DepartmentFund[]> {
    let params = new HttpParams();

    if (query.year !== undefined) {
      params = params.set('year', query.year.toString());
    }
    if (query.facultyId) {
      params = params.set('facultyId', query.facultyId);
    }

    return this.http.get<DepartmentFund[]>(`${this.apiUrl}/overview`, { params });
  }

  initializeFund(payload: InitializeDepartmentFundPayload): Observable<DepartmentFund> {
    return this.http.post<DepartmentFund>(`${this.apiUrl}/initialize`, payload);
  }

  topUpFund(fundId: string, payload: AdjustDepartmentFundPayload): Observable<DepartmentFund> {
    return this.http.patch<DepartmentFund>(
      `${this.apiUrl}/${encodeURIComponent(fundId)}/top-up`,
      payload
    );
  }

  deductFund(fundId: string, payload: AdjustDepartmentFundPayload): Observable<DepartmentFund> {
    return this.http.patch<DepartmentFund>(
      `${this.apiUrl}/${encodeURIComponent(fundId)}/deduct`,
      payload
    );
  }

  getAuditLogs(query: GetBudgetAuditLogsQueryPayload = {}): Observable<PaginatedBudgetAuditLogs> {
    let params = new HttpParams();

    if (query.fundId) {
      params = params.set('fundId', query.fundId);
    }
    if (query.facultyId) {
      params = params.set('facultyId', query.facultyId);
    }
    if (query.year !== undefined) {
      params = params.set('year', query.year.toString());
    }
    if (query.type) {
      params = params.set('type', query.type);
    }
    if (query.limit !== undefined) {
      params = params.set('limit', query.limit.toString());
    }
    if (query.cursor) {
      params = params.set('cursor', query.cursor);
    }

    return this.http.get<PaginatedBudgetAuditLogs>(`${this.apiUrl}/audit-logs`, { params });
  }
}