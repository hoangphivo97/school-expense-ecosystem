import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { AuthService } from '@school-expense-ecosystem/auth/data-access';
import { enAuth, twAuth } from '@school-expense-ecosystem/shared/assets';
import { provideSharedTranslocoTesting } from '@school-expense-ecosystem/shared/test-utils-frontend';
import { UserStatus } from '@school-expense-ecosystem/shared/types';
import { RejectedComponent } from './rejected.component';

describe('RejectedComponent', () => {
  let component: RejectedComponent;
  let fixture: ComponentFixture<RejectedComponent>;

  let mockRouter: {
    currentNavigation: jest.Mock;
  };

  let mockAuthService: {
    signOut: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    window.history.replaceState({}, '', '/');

    mockRouter = {
      currentNavigation: jest.fn().mockReturnValue(null),
    };

    mockAuthService = {
      signOut: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [
        RejectedComponent,
        provideSharedTranslocoTesting({
          en: { auth: enAuth },
          tw: { auth: twAuth },
        }),
      ],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RejectedComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  describe('Initialization & Default Inputs', () => {
    it('should create and initialize default input states', () => {
      expect(component).toBeTruthy();
      expect(component.embedded()).toBe(false);
      expect(component.status()).toBeUndefined();
      expect(component.reason()).toBeUndefined();
      expect(component['restrictionData']()).toEqual({
        status: undefined,
        reason: undefined,
      });
    });
  });

  describe('Restriction State Resolution Hierarchy (restrictionData)', () => {
    it('should resolve status, reason, and embedded mode directly from signal inputs', () => {
      fixture.componentRef.setInput('embedded', true);
      fixture.componentRef.setInput('status', UserStatus.REJECTED);
      fixture.componentRef.setInput('reason', 'Invalid student ID card');
      fixture.detectChanges();

      expect(component.embedded()).toBe(true);
      expect(component['restrictionData']()).toEqual({
        status: UserStatus.REJECTED,
        reason: 'Invalid student ID card',
      });
    });

   it('should resolve status and reason from active router navigation extras state when inputs are omitted', () => {
      mockRouter.currentNavigation.mockReturnValue({
        extras: {
          state: {
            status: UserStatus.SUSPENDED,
            reason: 'Account suspended by finance admin',
          },
        },
      });

      const navFixture = TestBed.createComponent(RejectedComponent);
      const navComponent = navFixture.componentInstance;
      navFixture.detectChanges();

      expect(navComponent['restrictionData']()).toEqual({
        status: UserStatus.SUSPENDED,
        reason: 'Account suspended by finance admin',
      });
    });

    it('should fallback to persistent browser history.state after a page reload', () => {
      window.history.replaceState(
        {
          status: UserStatus.REJECTED,
          reason: 'Mismatched faculty enrollment record',
        },
        '',
        '/auth/rejected'
      );

      const reloadFixture = TestBed.createComponent(RejectedComponent);
      const reloadComponent = reloadFixture.componentInstance;
      reloadFixture.detectChanges();

      expect(reloadComponent['restrictionData']()).toEqual({
        status: UserStatus.REJECTED,
        reason: 'Mismatched faculty enrollment record',
      });
    });

    it('should prioritize explicit inputs over router navigation state and history.state', () => {
      window.history.replaceState(
        {
          status: UserStatus.SUSPENDED,
          reason: 'Reason from browser history',
        },
        '',
        '/auth/rejected'
      );

      mockRouter.currentNavigation.mockReturnValue({
        extras: {
          state: {
            status: UserStatus.SUSPENDED,
            reason: 'Reason from router navigation',
          },
        },
      });

      fixture.componentRef.setInput('status', UserStatus.REJECTED);
      fixture.detectChanges();

      // status comes from explicit input, while omitted reason falls back to active navigation state
      expect(component['restrictionData']()).toEqual({
        status: UserStatus.REJECTED,
        reason: 'Reason from router navigation',
      });
    });
  });

  describe('Session Sign-Out Action', () => {
    it('should call AuthService.signOut when navigateToLogin is triggered', () => {
      component.navigateToLogin();

      expect(mockAuthService.signOut).toHaveBeenCalledTimes(1);
    });
  });
});