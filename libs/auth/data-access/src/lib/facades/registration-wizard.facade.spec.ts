import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  CompleteOnboardingPayload,
  RegistrationWizardStep,
} from '@school-expense-ecosystem/auth/types';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';
import { FacultyId, UserBase, UserStatus } from '@school-expense-ecosystem/shared/types';
import { Subject } from 'rxjs';
import {
  ApprovalWatchOutcome,
  AuthRealtimeService,
} from '../services/auth-realtime.service';
import { AuthService } from '../services/auth.service';
import { RegistrationWizardFacade } from './registration-wizard.facade';

@Component({
  selector: 'lib-test-wizard-host',
  standalone: true,
  template: '',
  providers: [RegistrationWizardFacade],
})
class TestWizardHostComponent {
  readonly facade = inject(RegistrationWizardFacade);
}

describe('RegistrationWizardFacade', () => {
  let fixture: ComponentFixture<TestWizardHostComponent>;
  let facade: RegistrationWizardFacade;

  let userSignal: ReturnType<typeof signal<UserBase | null>>;
  let isSubmittingSignal: ReturnType<typeof signal<boolean>>;
  let isRevertingSignal: ReturnType<typeof signal<boolean>>;
  let isActivatingSignal: ReturnType<typeof signal<boolean>>;
  let approvalOutcome$: Subject<ApprovalWatchOutcome>;

  let authServiceMock: {
    isOnboardingSubmitting: ReturnType<typeof signal<boolean>>;
    isRevertingToDraft: ReturnType<typeof signal<boolean>>;
    completeOnboarding: jest.Mock;
    revertOnboardingToDraft: jest.Mock;
    signOut: jest.Mock;
  };

  let authRealtimeServiceMock: {
    isActivating: ReturnType<typeof signal<boolean>>;
    watchApprovalOutcome: jest.Mock;
  };

  let routerMock: {
    navigate: jest.Mock;
  };

  const createMockUser = (overrides: Partial<UserBase> = {}): UserBase =>
    ({
      uid: 'user-123',
      email: 'student@ntust.edu.tw',
      fullName: 'Nguyen Van A',
      facultyId: 'FIT' as FacultyId,
      userCode: 'M11315001',
      status: UserStatus.ONBOARDING,
      ...overrides,
    }) as UserBase;

  beforeEach(async () => {
    jest.useFakeTimers();

    userSignal = signal<UserBase | null>(null);
    isSubmittingSignal = signal(false);
    isRevertingSignal = signal(false);
    isActivatingSignal = signal(false);
    
    approvalOutcome$ = new Subject<ApprovalWatchOutcome>();

    authServiceMock = {
      isOnboardingSubmitting: isSubmittingSignal,
      isRevertingToDraft: isRevertingSignal,
      completeOnboarding: jest.fn(),
      revertOnboardingToDraft: jest.fn().mockResolvedValue(undefined),
      signOut: jest.fn().mockResolvedValue(undefined),
    };

    authRealtimeServiceMock = {
      isActivating: isActivatingSignal,
      watchApprovalOutcome: jest.fn().mockReturnValue(approvalOutcome$.asObservable()),
    };

    routerMock = {
      navigate: jest.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [TestWizardHostComponent],
      providers: [
        {
          provide: AuthSignalStore,
          useValue: {
            user: userSignal.asReadonly(),
          },
        },
        { provide: AuthService, useValue: authServiceMock },
        { provide: AuthRealtimeService, useValue: authRealtimeServiceMock },
        { provide: Router, useValue: routerMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TestWizardHostComponent);
    facade = fixture.componentInstance.facade;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('Computed State & Stepper Mapping', () => {
    it('should default to PROFILE_SETUP when user is null', () => {
      expect(facade.status()).toBeNull();
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.PROFILE_SETUP);
      expect(facade.isDraftMode()).toBe(false);
      expect(facade.isApproved()).toBe(false);
    });

    it('should map ONBOARDING and DRAFT statuses to PROFILE_SETUP and reflect draft mode', () => {
      userSignal.set(createMockUser({ status: UserStatus.ONBOARDING }));
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.PROFILE_SETUP);
      expect(facade.isDraftMode()).toBe(false);

      userSignal.set(createMockUser({ status: UserStatus.DRAFT }));
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.PROFILE_SETUP);
      expect(facade.isDraftMode()).toBe(true);
    });

    it('should map PENDING status to WAITING_APPROVAL', () => {
      userSignal.set(createMockUser({ status: UserStatus.PENDING }));
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.WAITING_APPROVAL);
    });

    it('should map REJECTED status to REJECTED and expose custom or fallback reason', () => {
      userSignal.set(createMockUser({ status: UserStatus.REJECTED, reason: undefined }));
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.REJECTED);
      expect(facade.rejectionReason()).toBe('Registration onboarding credentials rejected.');

      userSignal.set(
        createMockUser({
          status: UserStatus.REJECTED,
          reason: 'Student ID card image is blurry.',
        })
      );
      expect(facade.rejectionReason()).toBe('Student ID card image is blurry.');
    });

    it('should compute isBusy when either submitting or reverting is active', () => {
      expect(facade.isBusy()).toBe(false);

      isSubmittingSignal.set(false);
      isRevertingSignal.set(true);
      expect(facade.isBusy()).toBe(true);

      isRevertingSignal.set(false);
      isActivatingSignal.set(true);
      expect(facade.isBusy()).toBe(true);
    });
  });

  describe('Realtime Approval Listener Lifecycle', () => {
    it('should not subscribe to Firestore updates while user is not PENDING', () => {
      userSignal.set(createMockUser({ status: UserStatus.ONBOARDING }));
      fixture.detectChanges();

      userSignal.set(createMockUser({ status: UserStatus.DRAFT }));
      fixture.detectChanges();

      expect(authRealtimeServiceMock.watchApprovalOutcome).not.toHaveBeenCalled();
    });

    it('should start watching approval outcome once status becomes PENDING and clean up on status change', () => {
      userSignal.set(createMockUser({ uid: 'uid-pending-1', status: UserStatus.PENDING }));
      fixture.detectChanges();

      expect(authRealtimeServiceMock.watchApprovalOutcome).toHaveBeenCalledTimes(1);
      expect(authRealtimeServiceMock.watchApprovalOutcome).toHaveBeenCalledWith('uid-pending-1');
      expect(approvalOutcome$.observed).toBe(true);

      // Re-emitting a new user object with the same pending UID should not re-subscribe
      userSignal.set(
        createMockUser({
          uid: 'uid-pending-1',
          status: UserStatus.PENDING,
          fullName: 'Updated Name',
        })
      );
      fixture.detectChanges();
      expect(authRealtimeServiceMock.watchApprovalOutcome).toHaveBeenCalledTimes(1);

      // Transitioning away from PENDING should tear down the active subscription immediately
      userSignal.set(createMockUser({ uid: 'uid-pending-1', status: UserStatus.DRAFT }));
      fixture.detectChanges();
      expect(approvalOutcome$.observed).toBe(false);
    });

    it('should compute isBusy when submitting, reverting, or activating is active', () => {
      expect(facade.isBusy()).toBe(false);

      isSubmittingSignal.set(true);
      expect(facade.isBusy()).toBe(true);

      isSubmittingSignal.set(false);
      isRevertingSignal.set(true);
      expect(facade.isBusy()).toBe(true);

      isRevertingSignal.set(false);
      isActivatingSignal.set(true);
      expect(facade.isBusy()).toBe(true);
    });
  });

  describe('Approval Outcomes & 5-Second Redirect State Machine', () => {
    beforeEach(() => {
      userSignal.set(createMockUser({ uid: 'uid-pending-1', status: UserStatus.PENDING }));
      fixture.detectChanges();
    });

    it('should set isApproved, keep stepper on WAITING_APPROVAL, and redirect to /dashboard after 5000ms', () => {
      const activatedUser = createMockUser({
        uid: 'uid-pending-1',
        status: UserStatus.ACTIVE,
      });

      approvalOutcome$.next({ status: 'ACTIVATED', user: activatedUser });
      // Simulate store updating user status to ACTIVE concurrently
      userSignal.set(activatedUser);
      fixture.detectChanges();

      expect(facade.isApproved()).toBe(true);
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.WAITING_APPROVAL);
      expect(routerMock.navigate).not.toHaveBeenCalled();

      // Advance just before the 5-second threshold
      jest.advanceTimersByTime(4999);
      expect(routerMock.navigate).not.toHaveBeenCalled();

      // Complete the 5-second confirmation window
      jest.advanceTimersByTime(1);
      expect(routerMock.navigate).toHaveBeenCalledTimes(1);
      expect(routerMock.navigate).toHaveBeenCalledWith(['/dashboard']);
    });

    it('should ignore duplicate ACTIVATED events so redirect is only scheduled once', () => {
      const localStream$ = new Subject<ApprovalWatchOutcome>();
      authRealtimeServiceMock.watchApprovalOutcome.mockReturnValue(localStream$.asObservable());

      userSignal.set(createMockUser({ uid: 'uid-pending-2', status: UserStatus.PENDING }));
      fixture.detectChanges();

      const activeUser = createMockUser({ uid: 'uid-pending-2', status: UserStatus.ACTIVE });
      localStream$.next({ status: 'ACTIVATED', user: activeUser });
      localStream$.next({ status: 'ACTIVATED', user: activeUser });

      jest.advanceTimersByTime(5000);
      expect(routerMock.navigate).toHaveBeenCalledTimes(1);
    });

    it('should clear the pending redirect timer if facade is destroyed before 5000ms', () => {
      const activeUser = createMockUser({ uid: 'uid-pending-1', status: UserStatus.ACTIVE });
      approvalOutcome$.next({ status: 'ACTIVATED', user: activeUser });
      fixture.detectChanges();

      expect(facade.isApproved()).toBe(true);

      // Destroy host component before the 5s delay finishes
      fixture.destroy();
      jest.advanceTimersByTime(5000);

      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('should sign out when outcome is FE_SESSION_EXPIRED', () => {
      approvalOutcome$.next({ status: 'FE_SESSION_EXPIRED' });

      expect(facade.isApproved()).toBe(false);
      expect(authServiceMock.signOut).toHaveBeenCalledTimes(1);
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('should not trigger approval or signOut when outcome is REJECTED', () => {
      approvalOutcome$.next({ status: 'REJECTED', reason: 'Invalid faculty' });
      userSignal.set(
        createMockUser({
          uid: 'uid-pending-1',
          status: UserStatus.REJECTED,
          reason: 'Invalid faculty',
        })
      );
      fixture.detectChanges();

      expect(facade.isApproved()).toBe(false);
      expect(facade.currentStepIndex()).toBe(RegistrationWizardStep.REJECTED);
      expect(authServiceMock.signOut).not.toHaveBeenCalled();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });
  });

  describe('User Actions (submitOnboarding & backToDraft)', () => {
    const mockPayload: CompleteOnboardingPayload = {
      fullName: 'Nguyen Van A',
      facultyId: 'FIT' as FacultyId,
      userCode: 'M11315001',
      dateOfBirth: '1997-01-01T00:00:00.000Z',
    };

    it('should navigate immediately to /dashboard if submitOnboarding returns ACTIVE status', async () => {
      authServiceMock.completeOnboarding.mockResolvedValue({
        user: createMockUser({ status: UserStatus.ACTIVE }),
      });

      await facade.submitOnboarding(mockPayload);

      expect(authServiceMock.completeOnboarding).toHaveBeenCalledWith(mockPayload);
      expect(routerMock.navigate).toHaveBeenCalledWith(['/dashboard']);
    });

    it('should stay on wizard when submitOnboarding returns PENDING status', async () => {
      authServiceMock.completeOnboarding.mockResolvedValue({
        user: createMockUser({ status: UserStatus.PENDING }),
      });

      await facade.submitOnboarding(mockPayload);

      expect(authServiceMock.completeOnboarding).toHaveBeenCalledWith(mockPayload);
      expect(routerMock.navigate).not.toHaveBeenCalled();
    });

    it('should allow backToDraft while not approved and block it during activation or after approval', async () => {
      userSignal.set(createMockUser({ uid: 'uid-pending-1', status: UserStatus.PENDING }));
      fixture.detectChanges();

      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);

      // Block revert while realtime token synchronization is in flight
      isActivatingSignal.set(true);
      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
      isActivatingSignal.set(false);

      // Trigger approval confirmation state
      approvalOutcome$.next({
        status: 'ACTIVATED',
        user: createMockUser({ uid: 'uid-pending-1', status: UserStatus.ACTIVE }),
      });
      fixture.detectChanges();

      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
    });

    it('should allow backToDraft while not approved and block it during activation or after approval', async () => {
      userSignal.set(createMockUser({ uid: 'uid-pending-1', status: UserStatus.PENDING }));
      fixture.detectChanges();

      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);

      // Block revert while realtime token synchronization is in flight
      isActivatingSignal.set(true);
      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
      isActivatingSignal.set(false);

      // Trigger approval confirmation state
      approvalOutcome$.next({
        status: 'ACTIVATED',
        user: createMockUser({ uid: 'uid-pending-1', status: UserStatus.ACTIVE }),
      });
      fixture.detectChanges();

      await facade.backToDraft();
      expect(authServiceMock.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
    });
  });
});