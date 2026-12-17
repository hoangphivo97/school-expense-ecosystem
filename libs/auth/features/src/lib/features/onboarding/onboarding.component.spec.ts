import { StepperSelectionEvent } from '@angular/cdk/stepper';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import {
  AuthRealtimeService,
  AuthService,
} from '@school-expense-ecosystem/auth/data-access';
import { RegistrationWizardStep } from '@school-expense-ecosystem/auth/types';
import {
  AuthSignalStore,
  MasterDataStore,
} from '@school-expense-ecosystem/shared/data-access';
import {
  FacultyId,
  UserBase,
  UserStatus,
} from '@school-expense-ecosystem/shared/types';
import { ErrorModalService } from '@school-expense-ecosystem/shared/ui';
import { EMPTY } from 'rxjs';
import { OnboardingComponent } from './onboarding.component';

describe('OnboardingComponent', () => {
  let component: OnboardingComponent;
  let fixture: ComponentFixture<OnboardingComponent>;

  let userSignal: WritableSignal<UserBase | null>;
  let isSubmittingSignal: WritableSignal<boolean>;
  let isRevertingSignal: WritableSignal<boolean>;
  let isActivatingSignal: WritableSignal<boolean>;

  let mockRouter: {
    navigate: jest.Mock;
    currentNavigation: jest.Mock;
  };

  let mockAuthService: {
    isOnboardingSubmitting: WritableSignal<boolean>;
    isRevertingToDraft: WritableSignal<boolean>;
    completeOnboarding: jest.Mock;
    revertOnboardingToDraft: jest.Mock;
    signOut: jest.Mock;
  };

  let mockAuthRealtimeService: {
    isActivating: WritableSignal<boolean>;
    watchApprovalOutcome: jest.Mock;
  };

  let mockAuthStore: {
    user: ReturnType<WritableSignal<UserBase | null>['asReadonly']>;
    updateAuthState: jest.Mock;
  };
  let mockErrorModalService: { openErrorModal: jest.Mock };
  let mockMasterDataStore: {
    isLoading: WritableSignal<boolean>;
    facultyOptions: WritableSignal<
      Array<{ value: string; labelKey: string; label: string }>
    >;
  };

  const createMockUser = (overrides: Partial<UserBase> = {}): UserBase =>
    ({
      uid: 'uid-student-01',
      email: 'm11315001@ntust.edu.tw',
      fullName: '',
      facultyId: '' as FacultyId,
      userCode: '',
      status: UserStatus.ONBOARDING,
      ...overrides,
    }) as UserBase;

  beforeEach(async () => {
    jest.clearAllMocks();

    userSignal = signal<UserBase | null>(null);
    isSubmittingSignal = signal(false);
    isRevertingSignal = signal(false);
    isActivatingSignal = signal(false);

    mockRouter = {
      navigate: jest.fn().mockResolvedValue(true),
      currentNavigation: jest.fn().mockReturnValue(null),
    };

    mockAuthService = {
      isOnboardingSubmitting: isSubmittingSignal,
      isRevertingToDraft: isRevertingSignal,
      completeOnboarding: jest.fn(),
      revertOnboardingToDraft: jest.fn().mockResolvedValue(undefined),
      signOut: jest.fn().mockResolvedValue(undefined),
    };

    mockAuthRealtimeService = {
      isActivating: isActivatingSignal,
      watchApprovalOutcome: jest.fn().mockReturnValue(EMPTY),
    };

    mockAuthStore = {
      user: userSignal.asReadonly(),
      updateAuthState: jest.fn(),
    };

    mockErrorModalService = {
      openErrorModal: jest.fn(),
    };

    mockMasterDataStore = {
      isLoading: signal(false),
      facultyOptions: signal([
        {
          value: 'ALL',
          labelKey: 'shared:filter.options.faculties.ALL',
          label: 'All Faculties',
        },
        {
          value: FacultyId.FIT,
          labelKey: `shared:filter.options.faculties.${FacultyId.FIT}`,
          label: 'Faculty of Information Technology',
        },
        {
          value: FacultyId.FBE,
          labelKey: `shared:filter.options.faculties.${FacultyId.FBE}`,
          label: 'Faculty of Business and Economics',
        },
      ]),
    };

    await TestBed.configureTestingModule({
      imports: [
        OnboardingComponent,
        ReactiveFormsModule,
        NoopAnimationsModule,
        TranslocoTestingModule.forRoot({
          langs: { en: {}, tw: {}, vi: {} },
          translocoConfig: {
            availableLangs: ['en', 'tw', 'vi'],
            defaultLang: 'en',
          },
        }),
      ],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: AuthService, useValue: mockAuthService },
        { provide: AuthRealtimeService, useValue: mockAuthRealtimeService },
        { provide: AuthSignalStore, useValue: mockAuthStore },
        { provide: ErrorModalService, useValue: mockErrorModalService },
        { provide: MasterDataStore, useValue: mockMasterDataStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  describe('Initialization & Form Hydration', () => {
    it('should create component and initialize form with empty values when user is null', () => {
      expect(component).toBeTruthy();
      expect(component.onboardingForm).toBeDefined();
      expect(component.onboardingForm.get('fullName')?.value).toBe('');
      expect(component.onboardingForm.get('userType')).toBeNull();
      expect(component.onboardingForm.invalid).toBe(true);
    });

    it('should hydrate form fields from existing user profile on init', () => {
      userSignal.set(
        createMockUser({
          status: UserStatus.DRAFT,
          fullName: 'Vo Hoang Phi',
          facultyId: FacultyId.FIT,
          userCode: 'M11315001',
          dateOfBirth: '1997-01-11T00:00:00.000Z',
        })
      );

      const hydratedFixture = TestBed.createComponent(OnboardingComponent);
      const hydratedComponent = hydratedFixture.componentInstance;
      hydratedFixture.detectChanges();

      expect(hydratedComponent.onboardingForm.get('fullName')?.value).toBe(
        'Vo Hoang Phi'
      );
      expect(hydratedComponent.onboardingForm.get('facultyId')?.value).toBe(
        FacultyId.FIT
      );
      expect(hydratedComponent.onboardingForm.get('userCode')?.value).toBe(
        'M11315001'
      );
      const dobValue = hydratedComponent.onboardingForm.get('dateOfBirth')?.value;
      expect(dobValue).toBeInstanceOf(Date);
      expect((dobValue as Date).toISOString()).toBe('1997-01-11T00:00:00.000Z');
    });

    it('should filter out ALL option from MasterDataStore facultyOptions', () => {
      const options = component.facultyOptions();
      expect(options.length).toBe(2);
      expect(options.some((opt) => opt.value === 'ALL')).toBe(false);
      expect(options[0].value).toBe(FacultyId.FIT);
    });
  });

  describe('Form Validation Logic', () => {
    it('should validate fullName required, minLength(4), and maxLength(50) rules', () => {
      const fullNameControl = component.onboardingForm.get('fullName');

      fullNameControl?.setValue('');
      expect(fullNameControl?.hasError('required')).toBe(true);

      fullNameControl?.setValue('Phi');
      expect(fullNameControl?.hasError('minlength')).toBe(true);

      fullNameControl?.setValue('Nguyen Hoang Phi');
      expect(fullNameControl?.valid).toBe(true);

      fullNameControl?.setValue('A'.repeat(50));
      expect(fullNameControl?.hasError('maxlength')).toBe(false);

      fullNameControl?.setValue('A'.repeat(51));
      expect(fullNameControl?.hasError('maxlength')).toBe(true);
    });

    it('should validate fullName regex pattern (English, unaccented Vietnamese, or Traditional Chinese)', () => {
      const fullNameControl = component.onboardingForm.get('fullName');

      fullNameControl?.setValue('Nguyễn Phi');
      expect(fullNameControl?.hasError('pattern')).toBe(true);

      fullNameControl?.setValue('Phi1997!');
      expect(fullNameControl?.hasError('pattern')).toBe(true);

      fullNameControl?.setValue('王偉');
      expect(fullNameControl?.hasError('pattern')).toBe(false);
    });

    it('should require all institutional fields', () => {
      const form = component.onboardingForm;

      expect(form.get('facultyId')?.hasError('required')).toBe(true);
      expect(form.get('userCode')?.hasError('required')).toBe(true);
      expect(form.get('dateOfBirth')?.hasError('required')).toBe(true);
    });
  });

  describe('Stepper State & Navigation Guards', () => {
    it('should compute isProfileStep and isReadyToSubmit based on wizard step and form validity', () => {
      userSignal.set(createMockUser({ status: UserStatus.ONBOARDING }));
      expect(component.isProfileStep()).toBe(true);
      expect(component.isReadyToSubmit()).toBe(false);

      component.onboardingForm.setValue({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: new Date('1997-01-11T00:00:00.000Z'),
      });
      expect(component.isReadyToSubmit()).toBe(true);

      userSignal.set(createMockUser({ status: UserStatus.PENDING }));
      expect(component.isProfileStep()).toBe(false);
      expect(component.isReadyToSubmit()).toBe(false);
    });

    it('should prevent manual stepper header clicks from desyncing selectedIndex from server step', () => {
      userSignal.set(createMockUser({ status: UserStatus.ONBOARDING }));
      const mockStepper = {
        selectedIndex: RegistrationWizardStep.WAITING_APPROVAL,
      };
      const event = {
        selectedIndex: RegistrationWizardStep.WAITING_APPROVAL,
        selectedStep: { _stepper: mockStepper },
      } as unknown as StepperSelectionEvent;

      component.onStepSelectionChange(event);

      expect(mockStepper.selectedIndex).toBe(RegistrationWizardStep.PROFILE_SETUP);
    });
  });

  describe('Form Submission & Draft Revert Actions', () => {
    it('should mark all fields as touched and abort submission when form is invalid', async () => {
      const spyMarkAllAsTouched = jest.spyOn(
        component.onboardingForm,
        'markAllAsTouched'
      );

      component.onboardingForm.setValue({
        fullName: '',
        facultyId: '',
        userCode: '',
        dateOfBirth: null,
      });

      await component.onSubmit();

      expect(spyMarkAllAsTouched).toHaveBeenCalled();
      expect(mockAuthService.completeOnboarding).not.toHaveBeenCalled();
    });

    it('should serialize Date to ISO string, submit onboarding, mark form pristine, and stay on wizard for PENDING', async () => {
      const dobDate = new Date('1997-01-11T00:00:00.000Z');
      const pendingUser = createMockUser({
        status: UserStatus.PENDING,
        fullName: 'Vo Hoang Phi',
      });
      mockAuthService.completeOnboarding.mockResolvedValue({
        token: 'pending-jwt',
        user: pendingUser,
      });

      component.onboardingForm.setValue({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: dobDate,
      });
      component.onboardingForm.markAsDirty();

      await component.onSubmit();

      expect(mockAuthService.completeOnboarding).toHaveBeenCalledWith({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: '1997-01-11T00:00:00.000Z',
      });
      expect(component.onboardingForm.pristine).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should ignore revert clicks and suppress conflict error modal if approval lands in flight', async () => {
      // 1. Ignore click when realtime activation is already in progress
      isActivatingSignal.set(true);
      await component.onRevertToDraft();
      expect(mockAuthService.revertOnboardingToDraft).not.toHaveBeenCalled();

      // 2. Suppress 409 error modal if approval lands while revert HTTP request is in flight
      isActivatingSignal.set(false);
      mockAuthService.revertOnboardingToDraft.mockImplementationOnce(async () => {
        isActivatingSignal.set(true);
        throw new Error('STATUS_MISMATCH');
      });

      await component.onRevertToDraft();

      expect(mockAuthService.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
      expect(mockErrorModalService.openErrorModal).not.toHaveBeenCalled();
    });

    it('should handle string dateOfBirth fallback and navigate to /dashboard when response status is ACTIVE', async () => {
      mockAuthService.completeOnboarding.mockResolvedValue({
        token: 'active-jwt',
        user: createMockUser({ status: UserStatus.ACTIVE }),
      });

      component.onboardingForm.setValue({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: '1997-01-11',
      });

      await component.onSubmit();

      expect(mockAuthService.completeOnboarding).toHaveBeenCalledWith({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: '1997-01-11',
      });
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/dashboard']);
    });

    it('should catch submission errors and open error modal', async () => {
      const mockError = new Error('Identity conflict');
      mockAuthService.completeOnboarding.mockRejectedValue(mockError);

      component.onboardingForm.setValue({
        fullName: 'Vo Hoang Phi',
        facultyId: FacultyId.FIT,
        userCode: 'M11315001',
        dateOfBirth: new Date('1997-01-11T00:00:00.000Z'),
      });

      await component.onSubmit();

      expect(mockErrorModalService.openErrorModal).toHaveBeenCalledWith(mockError);
    });

    it('should revert to draft via facade and re-hydrate form from user store', async () => {
      userSignal.set(
        createMockUser({
          status: UserStatus.PENDING,
          fullName: 'Saved Name',
          facultyId: FacultyId.FBE,
          userCode: 'FBE002',
        })
      );

      mockAuthService.revertOnboardingToDraft.mockImplementation(async () => {
        userSignal.set(
          createMockUser({
            status: UserStatus.DRAFT,
            fullName: 'Saved Name',
            facultyId: FacultyId.FBE,
            userCode: 'FBE002',
          })
        );
      });

      await component.onRevertToDraft();

      expect(mockAuthService.revertOnboardingToDraft).toHaveBeenCalledTimes(1);
      expect(component.onboardingForm.get('fullName')?.value).toBe('Saved Name');
      expect(component.onboardingForm.get('facultyId')?.value).toBe(FacultyId.FBE);
    });

    it('should open error modal when reverting to draft fails', async () => {
      const revertError = new Error('Admin already approved');
      mockAuthService.revertOnboardingToDraft.mockRejectedValueOnce(revertError);

      await component.onRevertToDraft();

      expect(mockErrorModalService.openErrorModal).toHaveBeenCalledWith(revertError);
    });
  });
});