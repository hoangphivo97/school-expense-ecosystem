import { FacultyId } from '@school-expense-ecosystem/shared/types';
import { BudgetTransactionType } from '../enums/budget-transaction.enum';
import { BudgetAuditLog } from '../interfaces/budget-audit.interface';

/**
 * Database-agnostic query parameters for retrieving budget ledger audit logs.
 */
export interface GetBudgetAuditLogsQueryPayload {
  fundId?: string;
  facultyId?: FacultyId;
  year?: number;
  type?: BudgetTransactionType;
  limit?: number;
  /** Opaque cursor token representing the last fetched record from the previous page */
  cursor?: string;
}

/**
 * Cursor-paginated response envelope for budget audit ledger entries.
 */
export interface PaginatedBudgetAuditLogs {
  items: BudgetAuditLog[];
  nextCursor: string | null;
}