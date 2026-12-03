import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Auth, onAuthStateChanged } from '@angular/fire/auth';
import { Router } from '@angular/router';
import { CompleteOnboardingPayload } from '@school-expense-ecosystem/auth/types';
import { AuthSignalStore } from '@school-expense-ecosystem/shared/data-access';
import { API_BASE_URL } from '@school-expense-ecosystem/shared/tokens';
import { FacultyId, UserBase, UserStatus } from '@school-expense-ecosystem/shared/types';
import { AuthService } from './auth.service';

jest.mock('@angular/fire/auth', () => ({
  Auth: class {},
  onAuthStateChanged: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signInWithPopup: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let mockAuth: {
    currentUser: unknown;
    authStateReady: jest.Mock;
    signOut: jest.Mock;
  };
  let mockRouter: { navigate: jest.Mock };
  let mockAuthStore: { updateAuthState: jest.Mock };

  beforeEach(() => {
    mockAuth = {
      currentUser: null,
      authStateReady: jest.fn().mockResolvedValue(undefined),
      signOut: jest.fn().mockResolvedValue(undefined),
    };

    mockRouter = {
      navigate: jest.fn().mockResolvedValue(true),
    };

    mockAuthStore = {
      updateAuthState: jest.fn(),
    };

    (onAuthStateChanged as jest.Mock).mockImplementation((_auth, callback: () => void) => {
      callback();
      return jest.fn();
    });

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: mockAuth },
        { provide: API_BASE_URL, useValue: 'http://localhost:3000' },
        { provide: Router, useValue: mockRouter },
        { provide: AuthSignalStore, useValue: mockAuthStore },
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    jest.clearAllMocks();
  });

  it('should be created and complete auth initialization state', () => {
    expect(service).toBeTruthy();
    expect(service.isAuthInitializing()).toBe(false);
    expect(service.isSystemLoading()).toBe(false);
  });

  describe('Onboarding State Transitions', () => {
    const payload: CompleteOnboardingPayload = {
      fullName: 'Vo Hoang Phi',
      facultyId: 'FIT' as FacultyId,
      userCode: 'M11315001',
      dateOfBirth: '1997-01-01T00:00:00.000Z',
    };

    it('should submit onboarding payload, toggle loading signals, and update AuthSignalStore', async () => {
      const pendingUser = {
        uid: 'uid-01',
        status: UserStatus.PENDING,
        fullName: 'Vo Hoang Phi',
      } as UserBase;

      const submitPromise = service.completeOnboarding(payload);
      expect(service.isOnboardingSubmitting()).toBe(true);
      expect(service.isSystemLoading()).toBe(true);

      const req = httpMock.expectOne('http://localhost:3000/api/auth/onboarding');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(payload);

      req.flush({ token: 'updated-jwt', user: pendingUser });

      const response = await submitPromise;
      expect(response.user).toEqual(pendingUser);
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith('updated-jwt', pendingUser);
      expect(service.isOnboardingSubmitting()).toBe(false);
      expect(service.isSystemLoading()).toBe(false);
    });

    it('should reset isOnboardingSubmitting signal when completeOnboarding fails', async () => {
      const submitPromise = service.completeOnboarding(payload);
      expect(service.isOnboardingSubmitting()).toBe(true);

      const req = httpMock.expectOne('http://localhost:3000/api/auth/onboarding');
      req.flush({ message: 'Validation failed' }, { status: 400, statusText: 'Bad Request' });

      await expect(submitPromise).rejects.toBeTruthy();
      expect(service.isOnboardingSubmitting()).toBe(false);
      expect(mockAuthStore.updateAuthState).not.toHaveBeenCalled();
    });

    it('should revert onboarding to draft, toggle loading signals, and update AuthSignalStore', async () => {
      const draftUser = {
        uid: 'uid-01',
        status: UserStatus.DRAFT,
      } as UserBase;

      const revertPromise = service.revertOnboardingToDraft();
      expect(service.isRevertingToDraft()).toBe(true);
      expect(service.isSystemLoading()).toBe(true);

      const req = httpMock.expectOne('http://localhost:3000/api/auth/onboarding/revert');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});

      req.flush({ token: 'draft-jwt', user: draftUser });

      const response = await revertPromise;
      expect(response.user).toEqual(draftUser);
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith('draft-jwt', draftUser);
      expect(service.isRevertingToDraft()).toBe(false);
      expect(service.isSystemLoading()).toBe(false);
    });

    it('should reset isRevertingToDraft signal when revertOnboardingToDraft fails', async () => {
      const revertPromise = service.revertOnboardingToDraft();
      expect(service.isRevertingToDraft()).toBe(true);

      const req = httpMock.expectOne('http://localhost:3000/api/auth/onboarding/revert');
      req.flush({ message: 'Cannot revert' }, { status: 409, statusText: 'Conflict' });

      await expect(revertPromise).rejects.toBeTruthy();
      expect(service.isRevertingToDraft()).toBe(false);
    });
  });

  describe('Session Refresh & Sign-Out', () => {
    it('should clear auth state and return null in restoreOrRefreshSession when no Firebase user exists', async () => {
      mockAuth.currentUser = null;

      const token = await service.restoreOrRefreshSession();

      expect(token).toBeNull();
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith(null, null);
    });

    it('should exchange Firebase token via google-login and update AuthSignalStore for Google users', async () => {
      const mockUser = { uid: 'google-uid-01', email: 'test@ntust.edu.tw' } as UserBase;
      mockAuth.currentUser = {
        uid: 'google-uid-01',
        providerData: [{ providerId: 'google.com' }],
        getIdToken: jest.fn().mockResolvedValue('firebase-id-token'),
      };

      const refreshPromise = service.restoreOrRefreshSession();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const req = httpMock.expectOne('http://localhost:3000/api/auth/google-login');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        uid: 'google-uid-01',
        token: 'firebase-id-token',
      });

      req.flush({ token: 'nestjs-jwt-token', user: mockUser });

      const result = await refreshPromise;
      expect(result).toBe('nestjs-jwt-token');
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith('nestjs-jwt-token', mockUser);
    });

    it('should exchange Firebase token via standard login and accept accessToken fallback for password users', async () => {
      const mockUser = { uid: 'admin-uid-01', email: 'admin@ntust.edu.tw' } as UserBase;
      mockAuth.currentUser = {
        uid: 'admin-uid-01',
        providerData: [{ providerId: 'password' }],
        getIdToken: jest.fn().mockResolvedValue('firebase-admin-token'),
      };

      const refreshPromise = service.restoreOrRefreshSession();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const req = httpMock.expectOne('http://localhost:3000/api/auth/login');
      expect(req.request.method).toBe('POST');
      req.flush({ accessToken: 'fallback-access-token', user: mockUser });

      const result = await refreshPromise;
      expect(result).toBe('fallback-access-token');
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith('fallback-access-token', mockUser);
    });

    it('should clear auth state and return null when backend response lacks a token', async () => {
      mockAuth.currentUser = {
        uid: 'google-uid-01',
        providerData: [{ providerId: 'google.com' }],
        getIdToken: jest.fn().mockResolvedValue('firebase-id-token'),
      };

      const refreshPromise = service.restoreOrRefreshSession();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const req = httpMock.expectOne('http://localhost:3000/api/auth/google-login');
      req.flush({});

      const result = await refreshPromise;
      expect(result).toBeNull();
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith(null, null);
    });

    it('should sign out from Firebase, clear auth state, and navigate to /auth', async () => {
      await service.signOut();

      expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith(null, null);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/auth']);
    });

    it('should still clear local auth state and navigate to /auth even if Firebase signOut throws', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockAuth.signOut.mockRejectedValue(new Error('Firebase signOut error'));

      await service.signOut();

      expect(mockAuthStore.updateAuthState).toHaveBeenCalledWith(null, null);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/auth']);
      consoleErrorSpy.mockRestore();
    });
  });
});