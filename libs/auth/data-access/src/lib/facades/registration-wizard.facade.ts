import { computed, effect, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { CompleteOnboardingPayload, RegistrationWizardStep } from '@school-expense-ecosystem/auth/types';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';
import { UserStatus } from '@school-expense-ecosystem/shared/types';
import { AuthRealtimeService } from '../services/auth-realtime.service';
import { AuthService } from '../services/auth.service';

@Injectable()
export class RegistrationWizardFacade {
  private readonly authStore = inject(AuthSignalStore);
  private readonly authService = inject(AuthService);
  private readonly authRealtimeService = inject(AuthRealtimeService);
  private readonly router = inject(Router);

  readonly user = this.authStore.user;
  readonly status = computed(() => this.user()?.status ?? null);

  // Map backend user status directly to the UI stepper index
  readonly currentStepIndex = computed<RegistrationWizardStep>(() => {
    switch (this.status()) {
      case UserStatus.ONBOARDING:
      case UserStatus.DRAFT:
        return RegistrationWizardStep.PROFILE_SETUP;
      case UserStatus.PENDING:
        return RegistrationWizardStep.WAITING_APPROVAL;
      case UserStatus.REJECTED:
        return RegistrationWizardStep.REJECTED;
      default:
        return RegistrationWizardStep.PROFILE_SETUP;
    }
  });

  readonly isDraftMode = computed(() => this.status() === UserStatus.DRAFT);
  readonly rejectionReason = computed(
    () => this.user()?.reason || 'Registration onboarding credentials rejected.'
  );

  readonly isSubmitting = this.authService.isOnboardingSubmitting;
  readonly isReverting = this.authService.isRevertingToDraft;
  readonly isBusy = computed(() => this.isSubmitting() || this.isReverting());

  // Track UID only while waiting for admin approval to control the realtime listener lifecycle
  private readonly pendingUserUid = computed(() => {
    const currentUser = this.user();
    return currentUser?.status === UserStatus.PENDING ? currentUser.uid : null;
  });

  constructor() {
    effect((onCleanup) => {
      const uid = this.pendingUserUid();
      if (!uid) return;

      const subscription = this.authRealtimeService
        .watchApprovalOutcome(uid)
        .subscribe((outcome) => {
          if (outcome.status === 'ACTIVATED') {
            void this.router.navigate(['/dashboard']);
          } else if (outcome.status === 'FE_SESSION_EXPIRED') {
            void this.authService.signOut();
          }
          // For 'REJECTED', AuthRealtimeService updates AuthSignalStore,
          // automatically advancing currentStepIndex to Step 3 (index 2).
        });

      // Tear down Firestore listener immediately when reverting to DRAFT or leaving the wizard
      onCleanup(() => subscription.unsubscribe());
    });
  }

  async submitOnboarding(payload: CompleteOnboardingPayload): Promise<void> {
    const response = await this.authService.completeOnboarding(payload);

    if (response.user.status === UserStatus.ACTIVE) {
      await this.router.navigate(['/dashboard']);
    }
  }

  async backToDraft(): Promise<void> {
    await this.authService.revertOnboardingToDraft();
  }

  async signOut(): Promise<void> {
    await this.authService.signOut();
  }
}