import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  CompleteOnboardingPayload,
  ConflictReason,
  IdentityProvider,
} from '@school-expense-ecosystem/auth/types';
import {
  FacultyId,
  Role,
  UserBase,
  UserStatus,
  UserType,
} from '@school-expense-ecosystem/shared/types';
import { AccountRestrictedException } from '@school-expense-ecosystem/shared/utils-backend';
import {
  IdentityConflictClaimedException,
  IdentityConflictEmailException,
  InvalidTokenException,
  UserNotFoundException,
  UserReSubmitConflictException,
} from '../exceptions/auth.exception';
import { AuthUserRepository } from '../infrastructure/auth-user.repository';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  let jwtServiceMock: {
    sign: jest.Mock;
  };

  let authUserRepoMock: {
    findByUid: jest.Mock;
    createUser: jest.Mock;
    validateIdentityConflict: jest.Mock;
    executeOnboarding: jest.Mock;
    transitionStatusAtomic: jest.Mock;
  };

  let identityProviderMock: {
    verifyToken: jest.Mock;
  };

  const createMockUser = (overrides: Partial<UserBase> = {}): UserBase =>
    ({
      uid: 'uid-student-01',
      email: 'm11315001@ntust.edu.tw',
      username: 'Vo Hoang Phi',
      role: Role.LEVEL_3_USER,
      facultyId: 'FIT' as FacultyId,
      userType: UserType.STUDENT,
      status: UserStatus.ONBOARDING,
      fullName: 'Vo Hoang Phi',
      createdAt: new Date('2026-07-01T00:00:00.000Z'),
      ...overrides,
    }) as UserBase;

  beforeEach(async () => {
    jwtServiceMock = {
      sign: jest.fn().mockReturnValue('signed-nestjs-jwt'),
    };

    authUserRepoMock = {
      findByUid: jest.fn(),
      createUser: jest.fn(),
      validateIdentityConflict: jest.fn(),
      executeOnboarding: jest.fn(),
      transitionStatusAtomic: jest.fn(),
    };

    identityProviderMock = {
      verifyToken: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: AuthUserRepository, useValue: authUserRepoMock },
        { provide: IdentityProvider, useValue: identityProviderMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Repository Delegation & JWT Signing', () => {
    it('should delegate findByUid to AuthUserRepository', async () => {
      const user = createMockUser();
      authUserRepoMock.findByUid.mockResolvedValue(user);

      const result = await service.findByUid('uid-student-01');

      expect(authUserRepoMock.findByUid).toHaveBeenCalledWith('uid-student-01');
      expect(result).toEqual(user);
    });

    it('should delegate createUser to AuthUserRepository', async () => {
      const user = createMockUser();
      authUserRepoMock.createUser.mockResolvedValue(user);

      const result = await service.createUser(user);

      expect(authUserRepoMock.createUser).toHaveBeenCalledWith(user);
      expect(result).toEqual(user);
    });

    it('should sign JWT with exact domain claims in generateJWT', () => {
      const user = createMockUser({
        reason: 'Sensitive internal remark that should not be in JWT',
      } as Partial<UserBase>);

      const token = service.generateJWT(user);

      expect(token).toBe('signed-nestjs-jwt');
      expect(jwtServiceMock.sign).toHaveBeenCalledWith({
        uid: user.uid,
        email: user.email,
        username: user.username,
        role: user.role,
        facultyId: user.facultyId,
        userType: user.userType,
        status: user.status,
        fullName: user.fullName,
        createdAt: user.createdAt,
      });
    });
  });

  describe('handleFirebaseLogin', () => {
    it('should return token and existing user when Firebase token is valid and account is active/onboarding', async () => {
      const existingUser = createMockUser({ status: UserStatus.ACTIVE });
      identityProviderMock.verifyToken.mockResolvedValue({
        uid: existingUser.uid,
        email: existingUser.email,
        name: existingUser.username,
      });
      authUserRepoMock.findByUid.mockResolvedValue(existingUser);

      const result = await service.handleFirebaseLogin('valid-firebase-token');

      expect(identityProviderMock.verifyToken).toHaveBeenCalledWith('valid-firebase-token');
      expect(authUserRepoMock.createUser).not.toHaveBeenCalled();
      expect(result).toEqual({
        token: 'signed-nestjs-jwt',
        user: existingUser,
      });
    });

    it('should JIT-provision a new LEVEL_3_USER in ONBOARDING status on first login', async () => {
      const newlyCreatedUser = createMockUser({
        uid: 'new-uid-99',
        email: 'no-email-new-uid-99@example.com',
        username: 'Unknown User',
        status: UserStatus.ONBOARDING,
      });

      identityProviderMock.verifyToken.mockResolvedValue({
        uid: 'new-uid-99',
        email: undefined,
        name: undefined,
      });
      authUserRepoMock.findByUid.mockResolvedValue(null);
      authUserRepoMock.createUser.mockResolvedValue(newlyCreatedUser);

      const result = await service.handleFirebaseLogin('first-time-token');

      expect(authUserRepoMock.createUser).toHaveBeenCalledWith({
        uid: 'new-uid-99',
        email: 'no-email-new-uid-99@example.com',
        username: 'Unknown User',
        role: Role.LEVEL_3_USER,
        status: UserStatus.ONBOARDING,
        createdAt: expect.any(Date),
      });
      expect(result).toEqual({
        token: 'signed-nestjs-jwt',
        user: newlyCreatedUser,
      });
    });

    it('should throw AccountRestrictedException when user status is SUSPENDED or REJECTED', async () => {
      const suspendedUser = createMockUser({
        status: UserStatus.SUSPENDED,
        reason: 'Violated institutional policy',
      });
      identityProviderMock.verifyToken.mockResolvedValue({
        uid: suspendedUser.uid,
        email: suspendedUser.email,
        name: suspendedUser.username,
      });
      authUserRepoMock.findByUid.mockResolvedValue(suspendedUser);

      await expect(service.handleFirebaseLogin('valid-token')).rejects.toThrow(
        AccountRestrictedException
      );

      const rejectedUser = createMockUser({
        status: UserStatus.REJECTED,
        reason: 'Invalid student ID',
      });
      authUserRepoMock.findByUid.mockResolvedValue(rejectedUser);

      await expect(service.handleFirebaseLogin('valid-token')).rejects.toThrow(
        AccountRestrictedException
      );
    });

    it('should throw AccountRestrictedException when Firebase reports auth/user-disabled', async () => {
      identityProviderMock.verifyToken.mockRejectedValue({
        code: 'auth/user-disabled',
        message: 'The user record has been disabled by an administrator.',
      });

      await expect(service.handleFirebaseLogin('disabled-user-token')).rejects.toThrow(
        AccountRestrictedException
      );
    });

    it('should throw InvalidTokenException when Firebase token verification fails with generic error', async () => {
      identityProviderMock.verifyToken.mockRejectedValue(new Error('Malformed JWT signature'));

      await expect(service.handleFirebaseLogin('invalid-token')).rejects.toThrow(
        InvalidTokenException
      );
    });
  });

  describe('completeOnboarding', () => {
    const onboardingPayload: CompleteOnboardingPayload = {
      fullName: 'Vo Hoang Phi',
      facultyId: 'FIT' as FacultyId,
      userCode: 'M11315001',
      dateOfBirth: '1997-01-01T00:00:00.000Z',
    };

    it('should complete onboarding from ONBOARDING or DRAFT status and return fresh JWT', async () => {
      const draftUser = createMockUser({ status: UserStatus.DRAFT });
      const pendingUser = createMockUser({
        status: UserStatus.PENDING,
        userCode: 'M11315001',
      });

      authUserRepoMock.findByUid.mockResolvedValueOnce(draftUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: false,
        shouldLinkPreCreatedAccount: true,
      });
      authUserRepoMock.executeOnboarding.mockResolvedValue({
        outcome: 'SUCCESS',
        user: pendingUser,
      });

      const result = await service.completeOnboarding(
        draftUser.uid,
        draftUser.email,
        onboardingPayload
      );

      expect(authUserRepoMock.findByUid).toHaveBeenCalledTimes(1);
      expect(authUserRepoMock.validateIdentityConflict).toHaveBeenCalledWith({
        uid: draftUser.uid,
        email: draftUser.email,
        userCode: onboardingPayload.userCode,
      });
      expect(authUserRepoMock.executeOnboarding).toHaveBeenCalledWith(
        draftUser.uid,
        {
          fullName: onboardingPayload.fullName,
          facultyId: onboardingPayload.facultyId,
          userType: UserType.STUDENT,
          userCode: onboardingPayload.userCode,
          dateOfBirth: onboardingPayload.dateOfBirth,
        },
        true,
        draftUser.email
      );
      expect(result).toEqual({
        token: 'signed-nestjs-jwt',
        user: pendingUser,
      });
    });

    it('should throw UserNotFoundException when user does not exist before or during transaction', async () => {
      authUserRepoMock.findByUid.mockResolvedValueOnce(null);

      await expect(
        service.completeOnboarding('missing-uid', 'test@ntust.edu.tw', onboardingPayload)
      ).rejects.toThrow(UserNotFoundException);

      // Simulate record deleted concurrently before transaction lock completes
      const onboardingUser = createMockUser({ status: UserStatus.ONBOARDING });
      authUserRepoMock.findByUid.mockResolvedValueOnce(onboardingUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: false,
        shouldLinkPreCreatedAccount: false,
      });
      authUserRepoMock.executeOnboarding.mockResolvedValue({
        outcome: 'NOT_FOUND',
      });

      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(UserNotFoundException);
    });

    it('should throw AccountRestrictedException when user status is not ONBOARDING or DRAFT', async () => {
      const pendingUser = createMockUser({ status: UserStatus.PENDING });
      authUserRepoMock.findByUid.mockResolvedValue(pendingUser);

      await expect(
        service.completeOnboarding(pendingUser.uid, pendingUser.email, onboardingPayload)
      ).rejects.toThrow(AccountRestrictedException);

      expect(authUserRepoMock.validateIdentityConflict).not.toHaveBeenCalled();
    });

    it('should throw AccountRestrictedException when transaction detects concurrent STATUS_MISMATCH', async () => {
      const onboardingUser = createMockUser({ status: UserStatus.ONBOARDING });
      authUserRepoMock.findByUid.mockResolvedValueOnce(onboardingUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: false,
        shouldLinkPreCreatedAccount: false,
      });
      authUserRepoMock.executeOnboarding.mockResolvedValue({
        outcome: 'STATUS_MISMATCH',
        currentStatus: UserStatus.ACTIVE,
      });

      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(AccountRestrictedException);
    });

    it('should throw IdentityConflictEmailException when identity conflict reason is EMWP', async () => {
      const onboardingUser = createMockUser({ status: UserStatus.ONBOARDING });
      authUserRepoMock.findByUid.mockResolvedValue(onboardingUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: true,
        reason: ConflictReason.EMWP,
      });

      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(IdentityConflictEmailException);

      expect(authUserRepoMock.executeOnboarding).not.toHaveBeenCalled();
    });

    it('should throw IdentityConflictClaimedException when userCode is already claimed by another account', async () => {
      const onboardingUser = createMockUser({ status: UserStatus.ONBOARDING });
      authUserRepoMock.findByUid.mockResolvedValue(onboardingUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: true,
        reason: ConflictReason.CAD,
      });

      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(IdentityConflictClaimedException);

      expect(authUserRepoMock.executeOnboarding).not.toHaveBeenCalled();
    });

    it('should map transactional CONFLICT outcomes to domain conflict exceptions', async () => {
      const onboardingUser = createMockUser({ status: UserStatus.ONBOARDING });
      authUserRepoMock.findByUid.mockResolvedValue(onboardingUser);
      authUserRepoMock.validateIdentityConflict.mockResolvedValue({
        isConflict: false,
        shouldLinkPreCreatedAccount: true,
      });

      authUserRepoMock.executeOnboarding.mockResolvedValueOnce({
        outcome: 'CONFLICT',
        reason: ConflictReason.EMWP,
      });
      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(IdentityConflictEmailException);

      authUserRepoMock.executeOnboarding.mockResolvedValueOnce({
        outcome: 'CONFLICT',
        reason: ConflictReason.CAD,
      });
      await expect(
        service.completeOnboarding(
          onboardingUser.uid,
          onboardingUser.email,
          onboardingPayload
        )
      ).rejects.toThrow(IdentityConflictClaimedException);
    });
  });

  describe('revertOnboardingToDraft', () => {
    it('should atomically transition status from PENDING to DRAFT and return new JWT', async () => {
      const draftedUser = createMockUser({ status: UserStatus.DRAFT });
      authUserRepoMock.transitionStatusAtomic.mockResolvedValue({
        outcome: 'SUCCESS',
        user: draftedUser,
      });

      const result = await service.revertOnboardingToDraft('uid-student-01');

      expect(authUserRepoMock.transitionStatusAtomic).toHaveBeenCalledWith(
        'uid-student-01',
        [UserStatus.PENDING],
        UserStatus.DRAFT
      );
      expect(result).toEqual({
        token: 'signed-nestjs-jwt',
        user: draftedUser,
      });
    });

    it('should throw UserNotFoundException when atomic transition returns NOT_FOUND', async () => {
      authUserRepoMock.transitionStatusAtomic.mockResolvedValue({
        outcome: 'NOT_FOUND',
      });

      await expect(service.revertOnboardingToDraft('unknown-uid')).rejects.toThrow(
        UserNotFoundException
      );
    });

    it('should throw UserReSubmitConflictException when atomic transition returns STATUS_MISMATCH', async () => {
      authUserRepoMock.transitionStatusAtomic.mockResolvedValue({
        outcome: 'STATUS_MISMATCH',
      });

      await expect(service.revertOnboardingToDraft('uid-student-01')).rejects.toThrow(
        UserReSubmitConflictException
      );
    });
  });
});