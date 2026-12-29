import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, TemplateRef } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoModule } from '@jsverse/transloco';
import { BudgetReferenceDocType } from '@school-expense-ecosystem/finance/types';

@Component({
  selector: 'lib-budget-mutation-layout',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoModule,
  ],
  templateUrl: './budget-mutation-layout.component.html',
  styleUrl: './budget-mutation-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetMutationLayoutComponent {
  // Required form and domain template slots
  readonly form = input.required<FormGroup>();
  readonly primaryFieldsSlot = input.required<TemplateRef<unknown>>();
  readonly reviewSummarySlot = input.required<TemplateRef<unknown>>();
  readonly allowedDocTypes = input.required<readonly BudgetReferenceDocType[]>();

  // Header and banner metadata
  readonly headerIcon = input.required<string>();
  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
  readonly badgeText = input.required<string>();
  readonly noticeText = input.required<string>();
  readonly noticeVariant = input<'info' | 'warning'>('info');
  readonly themeVariant = input<'primary' | 'success' | 'warning'>('primary');

  // Secondary verification panel metadata
  readonly reviewCardTitle = input.required<string>();
  readonly reviewWarningText = input.required<string>();
  readonly confirmCheckboxText = input.required<string>();
  readonly confirmButtonLabel = input.required<string>();
  readonly confirmButtonIcon = input<string>('verified');

  // Interactive states
  readonly isReviewing = input<boolean>(false);
  readonly isConfirmed = input<boolean>(false);
  readonly isMutating = input<boolean>(false);
  readonly canProceedToReview = input<boolean>(true);
  readonly submitError = input<string | null>(null);
  readonly primaryError = input<string | null>(null);

  // User action outputs
  readonly cancelModal = output<void>();
  readonly openReview = output<void>();
  readonly returnToEdit = output<void>();
  readonly confirmedChange = output<boolean>();
  readonly confirmSubmit = output<void>();
}