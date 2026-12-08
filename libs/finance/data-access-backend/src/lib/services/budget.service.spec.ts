import {
  BudgetReferenceDocType,
  BudgetTransactionType,
  DepartmentFund,
  DepartmentFundStatus,
  PaginatedBudgetAuditLogs,
} from '@school-expense-ecosystem/finance/types';
import {
  AuthenticatedUser,
  FacultyId,
  Role,
  UserStatus,
  UserType,
} from '@school-expense-ecosystem/shared/types';
import {
  BudgetAccessDeniedException,
  DepartmentFacultyNotFoundException,
  DepartmentFundNotFoundException,
  InvalidBudgetAmountException,
  InvalidBudgetAuditMetadataException,
} from '../exceptions/budget.exception';
import { DepartmentFundRepository } from '../repositories/abstracts/department-fund.repository';
import { FacultyRepository } from '../repositories/abstracts/faculty.repository';
import { BudgetBackendService } from './budget.service';

describe('BudgetBackendService', () => {
  let service: BudgetBackendService;
  let departmentFundRepo: jest.Mocked<DepartmentFundRepository>;
  let facultyRepo: jest.Mocked<FacultyRepository>;

  const financeUser: AuthenticatedUser = {
    uid: 'fin-001',
    email: 'finance@university.edu.tw',
    fullName: 'Finance Officer',
    userCode: 'FIN001',
    role: Role.LEVEL_1_FINANCE,
    userType: UserType.STAFF,
    facultyId: FacultyId.FIT,
    status: UserStatus.ACTIVE,
  };

  const fitDeanUser: AuthenticatedUser = {
    uid: 'dean-fit-001',
    email: 'dean.fit@university.edu.tw',
    fullName: 'FIT Dean',
    userCode: 'DEAN001',
    role: Role.LEVEL_2_DEAN,
    userType: UserType.TEACHER,
    facultyId: FacultyId.FIT,
    status: UserStatus.ACTIVE,
  };

  const regularStudentUser: AuthenticatedUser = {
    uid: 'stu-001',
    email: 'student@university.edu.tw',
    fullName: 'Student User',
    userCode: 'STU001',
    role: Role.LEVEL_3_USER,
    userType: UserType.STUDENT,
    facultyId: FacultyId.FIT,
    status: UserStatus.ACTIVE,
  };

  const mockFitFund: DepartmentFund = {
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    year: 2026,
    totalBudget: 500000,
    allocatedBudget: 120000,
    remainingBudget: 380000,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-10T08:00:00.000Z',
    updatedAt: '2026-01-10T08:00:00.000Z',
  };

  beforeEach(() => {
    departmentFundRepo = {
      getDepartmentFund: jest.fn(),
      findById: jest.fn(),
      findAllByYear: jest.fn(),
      createFund: jest.fn(),
      adjustFundBalance: jest.fn(),
      findAuditLogs: jest.fn(),
    };

    facultyRepo = {
      findAllActive: jest.fn(),
      findById: jest.fn(),
    };

    service = new BudgetBackendService(departmentFundRepo, facultyRepo);
  });

  describe('initializeDepartmentFund', () => {
    const validPayload = {
      facultyId: FacultyId.FIT,
      year: 2026,
      totalBudget: 500000,
      referenceDocType: BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
      referenceDocNo: 'DOC-2026-001',
      reason: 'Annual departmental budget allocation for 2026',
    };

    it('should initialize fund when requested by Finance officer with valid data', async () => {
      facultyRepo.findById.mockResolvedValue({
        id: FacultyId.FIT,
        name: 'Faculty of Information Technology',
        isActive: true,
      });
      departmentFundRepo.createFund.mockResolvedValue(mockFitFund);

      const result = await service.initializeDepartmentFund(financeUser, validPayload);

      expect(result).toEqual(mockFitFund);
      expect(departmentFundRepo.createFund).toHaveBeenCalledWith(
        expect.objectContaining({
          fundId: 'FIT_DEPT_2026',
          facultyId: FacultyId.FIT,
          year: 2026,
          totalBudget: 500000,
          allocatedBudget: 0,
          remainingBudget: 500000,
          status: DepartmentFundStatus.ACTIVE,
        }),
        {
          referenceDocType: BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
          referenceDocNo: 'DOC-2026-001',
          reason: 'Annual departmental budget allocation for 2026',
        },
        { uid: financeUser.uid, email: financeUser.email }
      );
    });

    it('should forbid Dean from initializing a fund', async () => {
      await expect(
        service.initializeDepartmentFund(fitDeanUser, validPayload)
      ).rejects.toThrow(BudgetAccessDeniedException);
    });

    it('should reject non-positive or NaN totalBudget', async () => {
      await expect(
        service.initializeDepartmentFund(financeUser, { ...validPayload, totalBudget: 0 })
      ).rejects.toThrow(InvalidBudgetAmountException);

      await expect(
        service.initializeDepartmentFund(financeUser, { ...validPayload, totalBudget: Number.NaN })
      ).rejects.toThrow(InvalidBudgetAmountException);
    });

    it('should reject short referenceDocNo or short reason', async () => {
      await expect(
        service.initializeDepartmentFund(financeUser, { ...validPayload, referenceDocNo: 'AB' })
      ).rejects.toThrow(InvalidBudgetAuditMetadataException);

      await expect(
        service.initializeDepartmentFund(financeUser, { ...validPayload, reason: '1234' })
      ).rejects.toThrow(InvalidBudgetAuditMetadataException);
    });

    it('should throw DepartmentFacultyNotFoundException when faculty does not exist', async () => {
      facultyRepo.findById.mockResolvedValue(null);

      await expect(
        service.initializeDepartmentFund(financeUser, validPayload)
      ).rejects.toThrow(DepartmentFacultyNotFoundException);
    });
  });

  describe('topUpDepartmentFund & deductDepartmentFund', () => {
    const adjustmentPayload = {
      amount: 50000,
      referenceDocType: BudgetReferenceDocType.OFFICIAL_MEMO,
      referenceDocNo: 'MEMO-2026-09',
      reason: 'Mid-year supplemental equipment grant',
    };

    it('should normalize fundId and delegate top-up to repository', async () => {
      departmentFundRepo.adjustFundBalance.mockResolvedValue({
        ...mockFitFund,
        totalBudget: 550000,
        remainingBudget: 430000,
      });

      const result = await service.topUpDepartmentFund(
        financeUser,
        ' fit_dept_2026 ',
        adjustmentPayload
      );

      expect(result.totalBudget).toBe(550000);
      expect(departmentFundRepo.adjustFundBalance).toHaveBeenCalledWith(
        'FIT_DEPT_2026',
        BudgetTransactionType.TOP_UP,
        adjustmentPayload,
        { uid: financeUser.uid, email: financeUser.email }
      );
    });

    it('should delegate deduction to repository when valid', async () => {
      departmentFundRepo.adjustFundBalance.mockResolvedValue({
        ...mockFitFund,
        totalBudget: 450000,
        remainingBudget: 330000,
      });

      const result = await service.deductDepartmentFund(
        financeUser,
        'FIT_DEPT_2026',
        adjustmentPayload
      );

      expect(result.remainingBudget).toBe(330000);
      expect(departmentFundRepo.adjustFundBalance).toHaveBeenCalledWith(
        'FIT_DEPT_2026',
        BudgetTransactionType.DEDUCTION,
        adjustmentPayload,
        { uid: financeUser.uid, email: financeUser.email }
      );
    });

    it('should reject deduction when amount <= 0', async () => {
      await expect(
        service.deductDepartmentFund(financeUser, 'FIT_DEPT_2026', {
          ...adjustmentPayload,
          amount: -100,
        })
      ).rejects.toThrow(InvalidBudgetAmountException);
    });
  });

  describe('getAnnualDepartmentFundsOverview', () => {
    it('should allow Finance officer to fetch all faculties for a given year', async () => {
      departmentFundRepo.findAllByYear.mockResolvedValue([mockFitFund]);

      const result = await service.getAnnualDepartmentFundsOverview(financeUser, { year: 2026 });

      expect(result).toEqual([mockFitFund]);
      expect(departmentFundRepo.findAllByYear).toHaveBeenCalledWith(2026, undefined);
    });

    it('should scope Dean overview query strictly to their own faculty', async () => {
      departmentFundRepo.findAllByYear.mockResolvedValue([mockFitFund]);

      await service.getAnnualDepartmentFundsOverview(fitDeanUser, { year: 2026 });

      expect(departmentFundRepo.findAllByYear).toHaveBeenCalledWith(2026, FacultyId.FIT);
    });

    it('should forbid Dean from querying another faculty overview', async () => {
      await expect(
        service.getAnnualDepartmentFundsOverview(fitDeanUser, {
          year: 2026,
          facultyId: FacultyId.FBE,
        })
      ).rejects.toThrow(BudgetAccessDeniedException);
    });

    it('should forbid LEVEL_3_USER from viewing department funds overview', async () => {
      await expect(
        service.getAnnualDepartmentFundsOverview(regularStudentUser, { year: 2026 })
      ).rejects.toThrow(BudgetAccessDeniedException);
    });
  });

  describe('getBudgetAuditLogs', () => {
    const emptyPage: PaginatedBudgetAuditLogs = { items: [], nextCursor: null };

    it('should allow Finance officer to query audit logs across any faculty', async () => {
      departmentFundRepo.findAuditLogs.mockResolvedValue(emptyPage);

      const query = { facultyId: FacultyId.FBE, year: 2026, limit: 10 };
      const result = await service.getBudgetAuditLogs(financeUser, query);

      expect(result).toEqual(emptyPage);
      expect(departmentFundRepo.findAuditLogs).toHaveBeenCalledWith(query);
    });

    it('should allow Dean to query audit logs for a fund belonging to their own faculty', async () => {
      departmentFundRepo.findById.mockResolvedValue(mockFitFund);
      departmentFundRepo.findAuditLogs.mockResolvedValue(emptyPage);

      await service.getBudgetAuditLogs(fitDeanUser, { fundId: 'fit_dept_2026', limit: 15 });

      expect(departmentFundRepo.findAuditLogs).toHaveBeenCalledWith({
        fundId: 'FIT_DEPT_2026',
        facultyId: FacultyId.FIT,
        limit: 15,
      });
    });

    it('should throw DepartmentFundNotFoundException if Dean queries a non-existent fundId', async () => {
      departmentFundRepo.findById.mockResolvedValue(null);

      await expect(
        service.getBudgetAuditLogs(fitDeanUser, { fundId: 'FIT_DEPT_2099' })
      ).rejects.toThrow(DepartmentFundNotFoundException);
    });

    it('should forbid Dean from querying audit logs of a fund belonging to another faculty', async () => {
      departmentFundRepo.findById.mockResolvedValue({
        ...mockFitFund,
        fundId: 'FBE_DEPT_2026',
        facultyId: FacultyId.FBE,
      });

      await expect(
        service.getBudgetAuditLogs(fitDeanUser, { fundId: 'FBE_DEPT_2026' })
      ).rejects.toThrow(BudgetAccessDeniedException);
    });
  });
});