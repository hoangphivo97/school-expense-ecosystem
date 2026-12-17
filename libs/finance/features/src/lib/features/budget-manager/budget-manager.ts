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
import { InitializeFundDialogComponent, InitializeFundDialogData, InitializeFundDialogResult } from './components/initialize-fund-dialog/initialize-fund-dialog.component';
import { AdjustFundDialogComponent, AdjustFundDialogData, FundAdjustmentMode } from './components/adjust-fund-dialog/adjust-fund-dialog.component';
import { BudgetAuditDrawerComponent } from '@school-expense-ecosystem/finance/ui';
import { MatSidenavModule } from '@angular/material/sidenav';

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
    BudgetAuditDrawerComponent,
    MatSidenavModule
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
    const initialYear = Number(this.activeFilters().year);
    const initialFaculty = this.activeFilters().facultyId ?? 'ALL';
    this.budgetStore.setFacultyFilter(initialFaculty);
    this.budgetStore.loadOverview(initialYear);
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
    const currentFaculty = this.activeFilters().facultyId;

    const dialogRef = this.dialog.open<
      InitializeFundDialogComponent,
      InitializeFundDialogData,
      InitializeFundDialogResult | null
    >(InitializeFundDialogComponent, {
      data: {
        year: this.budgetStore.selectedYear(),
        availableFaculties: this.budgetStore.uninitializedFaculties(),
        selectedFacultyId:
          currentFaculty && currentFaculty !== 'ALL' ? currentFaculty : undefined,
      },
      viewContainerRef: this.viewContainerRef,
      disableClose: true,
      autoFocus: false,
      width: 'auto',
      maxWidth: '96vw',
      panelClass: 'floating-multi-modal-panel',
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.syncFiltersAfterInitialization(result);
      }
    });
  }

  private syncFiltersAfterInitialization(result: InitializeFundDialogResult): void {
    const current = this.activeFilters();
    const shouldSyncYear = result.year !== Number(current.year);
    const shouldSyncFaculty =
      current.facultyId !== undefined &&
      current.facultyId !== 'ALL' &&
      result.facultyId !== current.facultyId;

    if (!shouldSyncYear && !shouldSyncFaculty) {
      return;
    }

    this.activeFilters.update((prev) => ({
      ...prev,
      year: result.year,
      ...(shouldSyncFaculty ? { facultyId: result.facultyId } : {}),
    }));

    if (shouldSyncFaculty) {
      this.budgetStore.setFacultyFilter(result.facultyId);
    }
  }

  openAdjustDialog(fund: DepartmentFundViewItem, initialMode: FundAdjustmentMode = 'TOP_UP'): void {
    this.dialog.open<AdjustFundDialogComponent, AdjustFundDialogData, boolean>(
      AdjustFundDialogComponent,
      {
        data: { fund, initialMode },
        viewContainerRef: this.viewContainerRef,
        disableClose: true,
        autoFocus: false,
        width: 'auto',
        maxWidth: '96vw',
        panelClass: 'floating-multi-modal-panel',
      }
    );
  }

  openAuditDrawer(fund: DepartmentFundViewItem): void {
    this.budgetStore.openAuditLedger(fund);
  }

  closeAuditDrawer(): void {
    if (this.budgetStore.activeAuditFund()) {
      this.budgetStore.closeAuditLedger();
    }
  }

  onDrawerAdjustRequested(): void {
    const activeFund = this.budgetStore.activeAuditFund();
    if (!activeFund || activeFund.status !== 'ACTIVE' || !this.budgetStore.canMutateFunds()) {
      return;
    }
    this.openAdjustDialog(activeFund);
  }
}