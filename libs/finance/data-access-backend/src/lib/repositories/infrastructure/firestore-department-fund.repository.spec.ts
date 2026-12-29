import {
  BudgetLedgerSourceType,
  BudgetReferenceDocType,
  BudgetTransactionType,
  CreateDepartmentFundPayload,
  DepartmentFundStatus,
} from '@school-expense-ecosystem/finance/types';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import * as admin from 'firebase-admin';
import {
  DepartmentFundAlreadyExistsException,
  DepartmentFundInactiveException,
  DepartmentFundNotFoundException,
  InsufficientDepartmentBudgetException,
} from '../../exceptions/budget.exception';
import { FirestoreDepartmentFundRepository } from './firestore-department-fund.repository';

describe('FirestoreDepartmentFundRepository', () => {
  const actor = { uid: 'u-1', email: 'finance@school.edu' };
  const initAuditPayload = {
    referenceDocType: BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
    referenceDocNo: 'QD-01',
    reason: 'Initial allocation',
  };
  const deductAuditPayload = {
    referenceDocType: BudgetReferenceDocType.SETTLEMENT_REPORT,
    referenceDocNo: 'SR-01',
    reason: 'Reclaim unused balance',
  };
  const topUpAuditPayload = {
    referenceDocType: BudgetReferenceDocType.OFFICIAL_MEMO,
    referenceDocNo: 'OM-01',
    reason: 'Supplemental funding',
  };
  const createPayload: CreateDepartmentFundPayload = {
    fundId: 'FIT_DEPT_2026',
    facultyId: FacultyId.FIT,
    year: 2026,
    totalBudget: 100000,
    allocatedBudget: 0,
    remainingBudget: 100000,
    status: DepartmentFundStatus.ACTIVE,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  let mockTx: { get: jest.Mock; set: jest.Mock; update: jest.Mock };
  let fundDocRef: { id: string };
  let auditDocRef: { id: string; get: jest.Mock };
  let mockQuery: {
    where: jest.Mock;
    orderBy: jest.Mock;
    startAfter: jest.Mock;
    limit: jest.Mock;
    get: jest.Mock;
  };
  let auditCollection: {
    doc: jest.Mock;
    where: jest.Mock;
    orderBy: jest.Mock;
    limit: jest.Mock;
    get: jest.Mock;
  };
  let repo: FirestoreDepartmentFundRepository;

  beforeEach(() => {
    fundDocRef = { id: 'FIT_DEPT_2026' };
    auditDocRef = { id: 'audit-1', get: jest.fn() };
    mockTx = {
      get: jest.fn(),
      set: jest.fn(),
      update: jest.fn(),
    };

    mockQuery = {
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      startAfter: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      get: jest.fn(),
    };

    const fundCollection = {
      doc: jest.fn(() => fundDocRef),
      where: jest.fn(() => mockQuery),
    };
    auditCollection = {
      doc: jest.fn(() => auditDocRef),
      where: jest.fn(() => mockQuery),
      orderBy: jest.fn(() => mockQuery),
      limit: jest.fn(() => mockQuery),
      get: jest.fn(),
    };
    const mockDb = {
      collection: jest.fn((name: string) =>
        name === 'department_funds' ? fundCollection : auditCollection
      ),
      runTransaction: jest.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
    } as unknown as admin.firestore.Firestore;

    repo = new FirestoreDepartmentFundRepository(mockDb);
  });

  it('creates fund and INITIAL_ALLOCATION audit log inside a transaction', async () => {
    mockTx.get.mockResolvedValue({ exists: false });

    const result = await repo.createFund(createPayload, initAuditPayload, actor);

    expect(result).toEqual(createPayload);
    expect(mockTx.set).toHaveBeenCalledTimes(2);
    expect(mockTx.set).toHaveBeenNthCalledWith(1, fundDocRef, createPayload);
    expect(mockTx.set).toHaveBeenNthCalledWith(
      2,
      auditDocRef,
      expect.objectContaining({
        id: 'audit-1',
        type: BudgetTransactionType.INITIAL_ALLOCATION,
        sourceType: BudgetLedgerSourceType.MANUAL_FINANCE_ACTION,
        amount: 100000,
        newRemainingBudget: 100000,
        referenceDocType: BudgetReferenceDocType.BUDGET_COMMITTEE_APPROVAL,
      })
    );
  });

  it('throws DepartmentFundAlreadyExistsException when fund already exists', async () => {
    mockTx.get.mockResolvedValue({ exists: true });

    await expect(repo.createFund(createPayload, initAuditPayload, actor)).rejects.toThrow(
      DepartmentFundAlreadyExistsException
    );
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('throws DepartmentFundNotFoundException on adjust when fund is missing', async () => {
    mockTx.get.mockResolvedValue({ exists: false });

    await expect(
      repo.adjustFundBalance(
        'MISSING',
        BudgetTransactionType.TOP_UP,
        { ...topUpAuditPayload, amount: 1000 },
        actor
      )
    ).rejects.toThrow(DepartmentFundNotFoundException);
  });

  it('throws DepartmentFundInactiveException when fund status is not ACTIVE', async () => {
    mockTx.get.mockResolvedValue({
      exists: true,
      id: createPayload.fundId,
      data: () => ({ ...createPayload, status: 'CLOSED' as DepartmentFundStatus }),
    });

    await expect(
      repo.adjustFundBalance(
        createPayload.fundId,
        BudgetTransactionType.TOP_UP,
        { ...topUpAuditPayload, amount: 1000 },
        actor
      )
    ).rejects.toThrow(DepartmentFundInactiveException);
  });

  it('throws InsufficientDepartmentBudgetException when deduction exceeds remainingBudget', async () => {
    mockTx.get.mockResolvedValue({
      exists: true,
      id: createPayload.fundId,
      data: () => ({ ...createPayload, allocatedBudget: 70000, remainingBudget: 30000 }),
    });

    await expect(
      repo.adjustFundBalance(
        createPayload.fundId,
        BudgetTransactionType.DEDUCTION,
        { ...deductAuditPayload, amount: 40000 },
        actor
      )
    ).rejects.toThrow(InsufficientDepartmentBudgetException);
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('updates balances and writes negative delta audit log on valid deduction', async () => {
    mockTx.get.mockResolvedValue({
      exists: true,
      id: createPayload.fundId,
      data: () => ({ ...createPayload, allocatedBudget: 20000, remainingBudget: 80000 }),
    });

    const updated = await repo.adjustFundBalance(
      createPayload.fundId,
      BudgetTransactionType.DEDUCTION,
      { ...deductAuditPayload, amount: 30000 },
      actor
    );

    expect(updated.totalBudget).toBe(70000);
    expect(updated.remainingBudget).toBe(50000);
    expect(mockTx.update).toHaveBeenCalledTimes(1);
    expect(mockTx.set).toHaveBeenCalledWith(
      auditDocRef,
      expect.objectContaining({
        type: BudgetTransactionType.DEDUCTION,
        amount: -30000,
        previousRemainingBudget: 80000,
        newRemainingBudget: 50000,
        referenceDocType: BudgetReferenceDocType.SETTLEMENT_REPORT,
      })
    );
  });

  it('returns nextCursor and applies startAfter when cursor exists', async () => {
    const cursorSnap = { exists: true, id: 'log-0' };
    auditDocRef.get.mockResolvedValue(cursorSnap);

    const doc = (id: string) => ({
      id,
      data: () => ({
        fundId: 'FIT_DEPT_2026',
        facultyId: FacultyId.FIT,
        year: 2026,
        type: BudgetTransactionType.TOP_UP,
        sourceType: BudgetLedgerSourceType.MANUAL_FINANCE_ACTION,
        amount: 5000,
        reason: 'ok',
        performedByUid: 'u-1',
        performedByEmail: 'finance@school.edu',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    });

    mockQuery.get.mockResolvedValue({
      empty: false,
      docs: [doc('log-1'), doc('log-2'), doc('log-3')],
    });

    const page = await repo.findAuditLogs({
      fundId: 'fit_dept_2026',
      limit: 2,
      cursor: 'log-0',
    });

    expect(auditCollection.where).toHaveBeenCalledWith('fundId', '==', 'FIT_DEPT_2026');
    expect(mockQuery.startAfter).toHaveBeenCalledWith(cursorSnap);
    expect(mockQuery.limit).toHaveBeenCalledWith(3);
    expect(page.items.map((i) => i.id)).toEqual(['log-1', 'log-2']);
    expect(page.nextCursor).toBe('log-2');
  });
});