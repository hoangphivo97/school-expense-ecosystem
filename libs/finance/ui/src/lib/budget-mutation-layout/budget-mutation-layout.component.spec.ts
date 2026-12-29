import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BudgetReferenceDocType } from '@school-expense-ecosystem/finance/types';
import { BudgetMutationLayoutComponent } from './budget-mutation-layout.component';

@Component({
  imports: [BudgetMutationLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #primaryFields>
      <div class="host-primary-slot">Primary Slot Content</div>
    </ng-template>
    <ng-template #reviewSummary>
      <div class="host-review-slot">Review Slot Content</div>
    </ng-template>

    <lib-budget-mutation-layout
      [form]="form"
      [primaryFieldsSlot]="primaryFields"
      [reviewSummarySlot]="reviewSummary"
      [allowedDocTypes]="allowedDocTypes"
      headerIcon="account_balance"
      title="Test Title"
      subtitle="Test Subtitle"
      badgeText="FIT • 2026"
      noticeText="Notice message"
      [noticeVariant]="noticeVariant()"
      [themeVariant]="themeVariant()"
      reviewCardTitle="Review Title"
      reviewWarningText="Review Warning"
      confirmCheckboxText="I confirm this action"
      confirmButtonLabel="Confirm Submit"
      [confirmButtonIcon]="confirmButtonIcon()"
      [isReviewing]="isReviewing()"
      [isConfirmed]="isConfirmed()"
      [isMutating]="isMutating()"
      [canProceedToReview]="canProceedToReview()"
      [submitError]="submitError()"
      [primaryError]="primaryError()"
      (cancelModal)="onCancel()"
      (openReview)="onOpenReview()"
      (returnToEdit)="onReturnToEdit()"
      (confirmedChange)="onConfirmedChange($event)"
      (confirmSubmit)="onConfirmSubmit()"
    />
  `,
})
class TestHostComponent {
  readonly form = new FormGroup({
    referenceDocType: new FormControl<BudgetReferenceDocType>(
      BudgetReferenceDocType.OFFICIAL_MEMO,
      { nonNullable: true, validators: [Validators.required] }
    ),
    referenceDocNo: new FormControl('  OM-2026-01  ', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
    reason: new FormControl('  Supplemental budget allocation  ', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(5)],
    }),
  });

  readonly allowedDocTypes: readonly BudgetReferenceDocType[] = [
    BudgetReferenceDocType.OFFICIAL_MEMO,
    BudgetReferenceDocType.OFFICIAL_DISPATCH,
  ];

  readonly noticeVariant = signal<'info' | 'warning'>('info');
  readonly themeVariant = signal<'primary' | 'success' | 'warning'>('primary');
  readonly confirmButtonIcon = signal<string>('verified');
  readonly isReviewing = signal<boolean>(false);
  readonly isConfirmed = signal<boolean>(false);
  readonly isMutating = signal<boolean>(false);
  readonly canProceedToReview = signal<boolean>(true);
  readonly submitError = signal<string | null>(null);
  readonly primaryError = signal<string | null>(null);

  readonly onCancel = jest.fn();
  readonly onOpenReview = jest.fn();
  readonly onReturnToEdit = jest.fn();
  readonly onConfirmedChange = jest.fn();
  readonly onConfirmSubmit = jest.fn();
}

describe('BudgetMutationLayoutComponent', () => {
  let host: TestHostComponent;
  let fixture: ComponentFixture<TestHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        TestHostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and project primary slot content while hiding review card by default', () => {
    const primarySlot: HTMLElement | null = fixture.nativeElement.querySelector(
      '.primary-modal-card .host-primary-slot'
    );
    expect(host).toBeTruthy();
    expect(primarySlot?.textContent).toContain('Primary Slot Content');
    expect(fixture.nativeElement.querySelector('.primary-modal-card.is-locked')).toBeNull();
    expect(fixture.nativeElement.querySelector('.secondary-modal-card')).toBeNull();
  });

  it('should apply noticeVariant and themeVariant classes', () => {
    const noticeAlert: HTMLElement = fixture.nativeElement.querySelector(
      '.primary-modal-card .themed-alert[role="note"]'
    );
    expect(noticeAlert.classList.contains('info')).toBe(true);
    expect(noticeAlert.textContent).toContain('info_outline');

    host.noticeVariant.set('warning');
    host.themeVariant.set('warning');
    host.isReviewing.set(true);
    fixture.detectChanges();

    expect(noticeAlert.classList.contains('warning')).toBe(true);
    expect(noticeAlert.textContent).toContain('warning_amber');
    expect(
      fixture.nativeElement.querySelector('.title-icon-wrapper').classList.contains('is-warning')
    ).toBe(true);
    expect(
      fixture.nativeElement.querySelector('.year-pill').classList.contains('is-warning')
    ).toBe(true);
    expect(
      fixture.nativeElement
        .querySelector('.secondary-modal-card .header-icon')
        .classList.contains('is-warning')
    ).toBe(true);
  });

  it('should disable continue button when form is invalid or canProceedToReview is false', () => {
    const continueBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.primary-modal-card .submit-btn'
    );
    expect(continueBtn.disabled).toBe(false);

    continueBtn.click();
    expect(host.onOpenReview).toHaveBeenCalledTimes(1);

    host.canProceedToReview.set(false);
    fixture.detectChanges();
    expect(continueBtn.disabled).toBe(true);

    host.canProceedToReview.set(true);
    fixture.detectChanges();
    expect(continueBtn.disabled).toBe(false);

    // Dispatch native input event so the OnPush child runs form validation
    const docNoInput: HTMLInputElement = fixture.nativeElement.querySelector(
      'input[formControlName="referenceDocNo"]'
    );
    docNoInput.value = 'ab';
    docNoInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(host.form.invalid).toBe(true);
    expect(continueBtn.disabled).toBe(true);
  });

  it('should render primaryError in Window 1 and emit cancelModal', () => {
    expect(fixture.nativeElement.querySelector('.primary-modal-card .themed-alert.danger')).toBeNull();

    host.primaryError.set('Failed to load faculties');
    fixture.detectChanges();

    const errorBanner: HTMLElement | null = fixture.nativeElement.querySelector(
      '.primary-modal-card .themed-alert.danger'
    );
    expect(errorBanner?.textContent).toContain('Failed to load faculties');

    const cancelBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.primary-modal-card .cancel-btn'
    );
    cancelBtn.click();
    expect(host.onCancel).toHaveBeenCalledTimes(1);
  });

  it('should render review card with trimmed voucher values and emit returnToEdit', () => {
    host.isReviewing.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.primary-modal-card.is-locked')).not.toBeNull();
    expect(
      (fixture.nativeElement.querySelector('.primary-modal-card .cancel-btn') as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (fixture.nativeElement.querySelector('.primary-modal-card .submit-btn') as HTMLButtonElement)
        .disabled
    ).toBe(true);

    expect(
      fixture.nativeElement.querySelector('.secondary-modal-card .host-review-slot')?.textContent
    ).toContain('Review Slot Content');
    expect(fixture.nativeElement.querySelector('.review-doc-code')?.textContent?.trim()).toBe(
      'OM-2026-01'
    );
    expect(fixture.nativeElement.querySelector('.review-reason-text')?.textContent?.trim()).toBe(
      'Supplemental budget allocation'
    );

    const headerCloseBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.secondary-modal-card .card-header-box button'
    );
    const footerReturnBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.secondary-modal-card button[mat-button]'
    );
    headerCloseBtn.click();
    footerReturnBtn.click();

    expect(host.onReturnToEdit).toHaveBeenCalledTimes(2);
  });

  it('should gate confirmSubmit behind confirmation checkbox and emit confirmedChange', () => {
    host.isReviewing.set(true);
    fixture.detectChanges();

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.secondary-modal-card .submit-btn'
    );
    expect(confirmBtn.disabled).toBe(true);

    const checkboxInput: HTMLInputElement = fixture.nativeElement.querySelector(
      'mat-checkbox input[type="checkbox"]'
    );
    checkboxInput.click();
    fixture.detectChanges();
    expect(host.onConfirmedChange).toHaveBeenCalledWith(true);

    host.isConfirmed.set(true);
    host.confirmButtonIcon.set('check_circle');
    fixture.detectChanges();

    expect(confirmBtn.disabled).toBe(false);
    expect(confirmBtn.querySelector('mat-icon')?.textContent?.trim()).toBe('check_circle');

    confirmBtn.click();
    expect(host.onConfirmSubmit).toHaveBeenCalledTimes(1);
  });

  it('should disable controls, show spinner, and render submitError while mutating', () => {
    host.isReviewing.set(true);
    host.isConfirmed.set(true);
    host.isMutating.set(true);
    host.submitError.set('Server rejected mutation');
    fixture.detectChanges();

    expect(
      (fixture.nativeElement.querySelector('.primary-modal-card .cancel-btn') as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (
        fixture.nativeElement.querySelector(
          '.secondary-modal-card .card-header-box button'
        ) as HTMLButtonElement
      ).disabled
    ).toBe(true);
    expect(
      (
        fixture.nativeElement.querySelector(
          '.secondary-modal-card button[mat-button]'
        ) as HTMLButtonElement
      ).disabled
    ).toBe(true);
    expect(
      (
        fixture.nativeElement.querySelector(
          'mat-checkbox input[type="checkbox"]'
        ) as HTMLInputElement
      ).disabled
    ).toBe(true);

    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.secondary-modal-card .submit-btn'
    );
    expect(confirmBtn.disabled).toBe(true);
    expect(confirmBtn.querySelector('mat-spinner')).not.toBeNull();

    const errorBanner: HTMLElement | null = fixture.nativeElement.querySelector(
      '.secondary-modal-card .themed-alert.danger'
    );
    expect(errorBanner?.textContent).toContain('Server rejected mutation');
  });
});