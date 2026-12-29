import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoModule } from '@jsverse/transloco';
import {
  BUDGET_LEDGER_SOURCE_META,
  BUDGET_TRANSACTION_TYPE_META,
  BudgetAuditLog,
  BudgetLedgerSourceType,
  BudgetTransactionType,
  DepartmentFund,
} from '@school-expense-ecosystem/finance/types';

// Local structural contract keeps libs/finance/ui decoupled from libs/finance/data-access
export interface BudgetAuditFundSnapshot extends DepartmentFund {
  facultyName: string;
  utilizationRate: number;
}

interface BalanceChangeItem {
  labelKey: string;
  previous: number;
  next: number;
}

@Component({
  selector: 'lib-budget-audit-drawer',
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    TranslocoModule,
  ],
  templateUrl: './budget-audit-drawer.component.html',
  styleUrl: './budget-audit-drawer.component.scss',
})
export class BudgetAuditDrawerComponent {
  readonly fund = input<BudgetAuditFundSnapshot | null>(null);
  readonly auditLogs = input<BudgetAuditLog[]>([]);
  readonly isLoading = input<boolean>(false);
  readonly isLoadingMore = input<boolean>(false);
  readonly hasMore = input<boolean>(false);
  readonly error = input<string | null>(null);
  readonly canAdjust = input<boolean>(false);

  readonly closed = output<void>();
  readonly loadMore = output<void>();
  readonly retry = output<void>();
  readonly adjustRequested = output<void>();

  readonly isFundActive = computed(() => this.fund()?.status === 'ACTIVE');

  readonly clampedUtilization = computed(() => {
    const rate = this.fund()?.utilizationRate ?? 0;
    return Math.min(Math.max(rate, 0), 100);
  });

  readonly adjustTooltipKey = computed(() =>
    this.isFundActive()
      ? 'finance.budgetManager.actions.adjustFund'
      : 'finance.budgetManager.audit.adjustDisabledInactive'
  );

  getTypeMeta(type: BudgetTransactionType) {
    return BUDGET_TRANSACTION_TYPE_META[type];
  }

  getSourceMeta(source: BudgetLedgerSourceType) {
    return BUDGET_LEDGER_SOURCE_META[source];
  }

  // Render only balance pairs that actually mutated in this ledger entry
  getBalanceChanges(log: BudgetAuditLog): BalanceChangeItem[] {
    const changes: BalanceChangeItem[] = [];

    if (log.previousTotalBudget !== log.newTotalBudget) {
      changes.push({
        labelKey: 'finance.budgetManager.kpis.totalCeiling',
        previous: log.previousTotalBudget,
        next: log.newTotalBudget,
      });
    }

    if (log.previousAllocatedBudget !== log.newAllocatedBudget) {
      changes.push({
        labelKey: 'finance.budgetManager.kpis.allocated',
        previous: log.previousAllocatedBudget,
        next: log.newAllocatedBudget,
      });
    }

    if (log.previousRemainingBudget !== log.newRemainingBudget) {
      changes.push({
        labelKey: 'finance.budgetManager.kpis.remaining',
        previous: log.previousRemainingBudget,
        next: log.newRemainingBudget,
      });
    }

    return changes;
  }
}