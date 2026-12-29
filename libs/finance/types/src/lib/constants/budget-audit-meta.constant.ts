import { BudgetLedgerSourceType } from '../enums/budget-ledger-source.enum';
import { BudgetTransactionType } from '../enums/budget-transaction.enum';

export type BudgetAuditBadgeTheme = 'primary' | 'success' | 'warning' | 'neutral';

export interface BudgetAuditTypeMeta {
  icon: string;
  theme: BudgetAuditBadgeTheme;
  labelKey: string;
}

export interface BudgetLedgerSourceMeta {
  icon: string;
  labelKey: string;
}

export const BUDGET_TRANSACTION_TYPE_META: Record<
  BudgetTransactionType,
  BudgetAuditTypeMeta
> = {
  [BudgetTransactionType.INITIAL_ALLOCATION]: {
    icon: 'account_balance',
    theme: 'primary',
    labelKey: 'finance.budgetManager.audit.types.INITIAL_ALLOCATION',
  },
  [BudgetTransactionType.TOP_UP]: {
    icon: 'add_circle_outline',
    theme: 'success',
    labelKey: 'finance.budgetManager.audit.types.TOP_UP',
  },
  [BudgetTransactionType.DEDUCTION]: {
    icon: 'remove_circle_outline',
    theme: 'warning',
    labelKey: 'finance.budgetManager.audit.types.DEDUCTION',
  },
  [BudgetTransactionType.PROJECT_ALLOCATION]: {
    icon: 'work_outline',
    theme: 'warning',
    labelKey: 'finance.budgetManager.audit.types.PROJECT_ALLOCATION',
  },
  [BudgetTransactionType.PROJECT_REFUND_RECLAIM]: {
    icon: 'undo',
    theme: 'success',
    labelKey: 'finance.budgetManager.audit.types.PROJECT_REFUND_RECLAIM',
  },
  [BudgetTransactionType.EVENT_ALLOCATION]: {
    icon: 'event',
    theme: 'warning',
    labelKey: 'finance.budgetManager.audit.types.EVENT_ALLOCATION',
  },
  [BudgetTransactionType.EVENT_REFUND_RECLAIM]: {
    icon: 'replay',
    theme: 'success',
    labelKey: 'finance.budgetManager.audit.types.EVENT_REFUND_RECLAIM',
  },
  [BudgetTransactionType.YEAR_END_LAPSE]: {
    icon: 'archive',
    theme: 'neutral',
    labelKey: 'finance.budgetManager.audit.types.YEAR_END_LAPSE',
  },
};

export const BUDGET_LEDGER_SOURCE_META: Record<
  BudgetLedgerSourceType,
  BudgetLedgerSourceMeta
> = {
  [BudgetLedgerSourceType.MANUAL_FINANCE_ACTION]: {
    icon: 'person_outline',
    labelKey: 'finance.budgetManager.audit.sources.MANUAL_FINANCE_ACTION',
  },
  [BudgetLedgerSourceType.PROJECT]: {
    icon: 'work_outline',
    labelKey: 'finance.budgetManager.audit.sources.PROJECT',
  },
  [BudgetLedgerSourceType.EVENT]: {
    icon: 'event',
    labelKey: 'finance.budgetManager.audit.sources.EVENT',
  },
  [BudgetLedgerSourceType.YEAR_END_CLOSING]: {
    icon: 'lock',
    labelKey: 'finance.budgetManager.audit.sources.YEAR_END_CLOSING',
  },
};