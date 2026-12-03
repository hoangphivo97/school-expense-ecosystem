import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CompleteOnboardingPayload, RegistrationWizardStep } from '@school-expense-ecosystem/auth/types';
import { FacultyId, UserStatus } from '@school-expense-ecosystem/shared/types';

import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatProgressSpinner, MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatStepperModule } from '@angular/material/stepper';

import { ErrorModalService, FormErrorPipe } from '@school-expense-ecosystem/shared/ui';
import { MasterDataStore } from '@school-expense-ecosystem/shared/data-access'
import { TRANSLOCO_SCOPE, TranslocoModule } from '@jsverse/transloco';
import { RegistrationWizardFacade } from '@school-expense-ecosystem/auth/data-access';
import { WaitingApprovalComponent } from '../waiting-approval/waiting-approval.component';
import { RejectedComponent } from '../rejected/rejected.component';
import { StepperSelectionEvent } from '@angular/cdk/stepper';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'lib-onboarding',
  imports: [ReactiveFormsModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatProgressSpinnerModule,
    MatProgressSpinner,
    FormErrorPipe,
    TranslocoModule,
    MatStepperModule,
    WaitingApprovalComponent,
    RejectedComponent,
    MatIconModule
  ],
  templateUrl: './onboarding.component.html',
  styleUrl: './onboarding.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    RegistrationWizardFacade,
    { provide: TRANSLOCO_SCOPE, useValue: ['auth', 'shared'] }
  ],
})

export class OnboardingComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly errorModalService = inject(ErrorModalService);
  private readonly masterDataStore = inject(MasterDataStore);
  protected readonly facade = inject(RegistrationWizardFacade);

  readonly wizardStepEnum = RegistrationWizardStep;
  readonly userStatusEnum = UserStatus;

  readonly onboardingForm = this.fb.nonNullable.group({
    fullName: [
      '',
      [
        Validators.required,
        Validators.minLength(4),
        Validators.maxLength(50),
        Validators.pattern(/^[a-zA-Z\u4e00-\u9fff\s]*$/),
      ],
    ],
    facultyId: ['', Validators.required],
    userCode: ['', Validators.required],
    dateOfBirth: [null as Date | string | null, Validators.required],
  });

  readonly facultyOptions = computed(() =>
    this.masterDataStore.facultyOptions().filter((option) => option.value !== 'ALL')
  );
  readonly isFacultiesLoading = this.masterDataStore.isLoading;

  ngOnInit(): void {
    this.hydrateFormFromUser();
  }

  private hydrateFormFromUser(): void {
    const currentUser = this.facade.user();
    if (!currentUser) return;

    this.onboardingForm.patchValue({
      fullName: currentUser.fullName ?? '',
      facultyId: currentUser.facultyId ?? '',
      userCode: currentUser.userCode ?? '',
      dateOfBirth: currentUser.dateOfBirth ? new Date(currentUser.dateOfBirth) : null,
    });
  }

  private readonly formStatus = toSignal(this.onboardingForm.statusChanges, {
    initialValue: this.onboardingForm.status,
  });

  readonly isProfileStep = computed(
    () => this.facade.currentStepIndex() === RegistrationWizardStep.PROFILE_SETUP
  );

  readonly isReadyToSubmit = computed(
    () =>
      this.facade.currentStepIndex() === RegistrationWizardStep.PROFILE_SETUP &&
      this.formStatus() === 'VALID'
  );

  onStepSelectionChange(event: StepperSelectionEvent): void {
    const serverStep = this.facade.currentStepIndex();
    if (event.selectedIndex !== serverStep) {
      event.selectedStep._stepper.selectedIndex = serverStep;
    }
  }

  async onSubmit(): Promise<void> {
    if (this.onboardingForm.invalid) {
      this.onboardingForm.markAllAsTouched();
      return;
    }

    const rawValue = this.onboardingForm.getRawValue();
    const payload: CompleteOnboardingPayload = {
      fullName: rawValue.fullName,
      facultyId: rawValue.facultyId as FacultyId,
      userCode: rawValue.userCode,
      dateOfBirth:
        rawValue.dateOfBirth instanceof Date
          ? rawValue.dateOfBirth.toISOString()
          : String(rawValue.dateOfBirth ?? ''),
    };

    try {
      await this.facade.submitOnboarding(payload);
      this.onboardingForm.markAsPristine();
    } catch (err: unknown) {
      this.errorModalService.openErrorModal(err);
    }
  }

  async onRevertToDraft(): Promise<void> {
    if (this.facade.isApproved() || this.facade.isBusy()) return;

    try {
      await this.facade.backToDraft();
      this.hydrateFormFromUser();
    } catch (err: unknown) {
      // Ignore conflict errors if admin approval landed while the revert request was in flight
      if (this.facade.isApproved() || this.facade.isActivating()) return;
      this.errorModalService.openErrorModal(err);
    }
  }
}
