import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal, ViewContainerRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { BudgetStore, DepartmentFundViewItem } from '@school-expense-ecosystem/finance/data-access';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access';
import { FacultyId, FilterFieldConfig } from '@school-expense-ecosystem/shared/types';
import {
  FilterComponent,
  FooterComponent,
  HeaderComponent,
  LoadingDirective,
} from '@school-expense-ecosystem/shared/ui';
import { InitializeFundDialogComponent } from './components/initialize-fund-dialog/initialize-fund-dialog.component';

export interface BudgetFilterState {
  year?: number | string;
  facultyId?: FacultyId | 'ALL';
}

@Component({
  selector: 'lib-budget-manager',
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatTooltipModule,
    TranslocoModule,
    HeaderComponent,
    FilterComponent,
    FooterComponent,
    LoadingDirective,
  ],
  templateUrl: './budget-manager.html',
  styleUrl: './budget-manager.scss',
  providers: [
    { provide: TRANSLOCO_SCOPE, useValue: 'finance' }
  ]
})
export class BudgetManager implements OnInit {
  readonly budgetStore = inject(BudgetStore);
  private readonly masterDataStore = inject(MasterDataStore);
  private readonly dialog = inject(MatDialog);
  private readonly viewContainerRef = inject(ViewContainerRef);

  readonly displayedColumns: string[] = [
    'facultyCode',
    'facultyName',
    'status',
    'totalBudget',
    'allocatedBudget',
    'remainingBudget',
    'updatedAt',
    'action',
  ];

  readonly activeFilters = signal<BudgetFilterState>({
    year: new Date().getFullYear(),
    facultyId: 'ALL',
  });

  readonly budgetFilterConfigs = computed<FilterFieldConfig[]>(() => {
    const currentYear = new Date().getFullYear();
    const years = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];

    const configs: FilterFieldConfig[] = [
      {
        key: 'year',
        type: 'select',
        labelKey: 'finance.budgetManager.filters.fiscalYear',
        defaultValue: currentYear,
        options: years.map((year) => ({
          value: year,
          labelKey: String(year),
          label: String(year),
        })),
      },
    ];

    if (this.budgetStore.canMutateFunds()) {
      configs.push({
        key: 'facultyId',
        type: 'select',
        labelKey: 'shared.filter.labels.faculty',
        defaultValue: 'ALL',
        options: this.masterDataStore.facultyOptions,
      });
    }

    return configs;
  });

  ngOnInit(): void {
    this.budgetStore.loadOverview(Number(this.activeFilters().year));
  }

  onBudgetFiltersChanged(filters: BudgetFilterState): void {
    const parsedYear = Number(filters.year ?? this.budgetStore.selectedYear());
    const facultyFilter = filters.facultyId ?? 'ALL';

    this.activeFilters.set({
      year: parsedYear,
      facultyId: facultyFilter,
    });

    if (parsedYear !== this.budgetStore.selectedYear()) {
      this.budgetStore.loadOverview(parsedYear);
    }

    this.budgetStore.setFacultyFilter(facultyFilter);
  }

  triggerRefresh(): void {
    this.budgetStore.loadOverview();
  }

  openInitializeDialog(): void {
    const dialogRef = this.dialog.open(InitializeFundDialogComponent, {
      data: {
        year: this.budgetStore.selectedYear(),
        availableFaculties: this.budgetStore.uninitializedFaculties(),
      },
      viewContainerRef: this.viewContainerRef,
      disableClose: true,
      autoFocus: false,
      width: 'auto',
      maxWidth: '96vw',
    });

    dialogRef.afterClosed().subscribe((createdYear: number | null | undefined) => {
      if (typeof createdYear === 'number' && createdYear !== this.activeFilters().year) {
        this.activeFilters.update((prev) => ({ ...prev, year: createdYear }));
      }
    });
  }

  openAdjustDialog(_fund: DepartmentFundViewItem, _mode: 'TOP_UP' | 'DEDUCTION'): void {
    // Will be wired to AdjustFundDialogComponent in the modal step
  }

  openAuditDrawer(fund: DepartmentFundViewItem): void {
    this.budgetStore.openAuditLedger(fund);
    // Will be wired to BudgetAuditDrawerComponent in the modal step
  }
}