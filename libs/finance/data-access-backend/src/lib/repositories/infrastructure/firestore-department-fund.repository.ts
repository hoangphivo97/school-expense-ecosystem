import { Inject, Injectable } from '@nestjs/common';
import * as admin from 'firebase-admin';
import {
  AdjustDepartmentFundPayload,
  AuditableBudgetPayload,
  BudgetAuditActor,
  BudgetAuditLog,
  BudgetLedgerSourceType,
  BudgetReferenceDocType,
  BudgetTransactionType,
  CreateDepartmentFundPayload,
  DepartmentFund,
  DepartmentFundStatus,
  GetBudgetAuditLogsQueryPayload,
  PaginatedBudgetAuditLogs,
} from '@school-expense-ecosystem/finance/types';
import { FacultyId } from '@school-expense-ecosystem/shared/types';
import {
  DepartmentFundAlreadyExistsException,
  DepartmentFundInactiveException,
  DepartmentFundNotFoundException,
  InsufficientDepartmentBudgetException,
} from '../../exceptions/budget.exception';
import { DepartmentFundRepository } from '../abstracts/department-fund.repository';

const MAX_QUERY_LIMIT = 100;
const DEFAULT_AUDIT_LOG_LIMIT = 20;

@Injectable()
export class FirestoreDepartmentFundRepository implements DepartmentFundRepository {
  private readonly collection: admin.firestore.CollectionReference;
  private readonly auditLogCollection: admin.firestore.CollectionReference;

  constructor(
    @Inject('FIRESTORE_INSTANCE')
    private readonly db: admin.firestore.Firestore
  ) {
    this.collection = this.db.collection('department_funds');
    this.auditLogCollection = this.db.collection('budget_audit_logs');
  }

  async getDepartmentFund(
    facultyId: FacultyId,
    year: number
  ): Promise<DepartmentFund | null> {
    const fundId = `${facultyId.toUpperCase()}_DEPT_${year}`;
    return this.findById(fundId);
  }

  async findById(fundId: string): Promise<DepartmentFund | null> {
    const docSnap = await this.collection.doc(fundId).get();
    if (!docSnap.exists) {
      return null;
    }

    return this.mapFundDoc(docSnap);
  }

  async findAllByYear(year: number, facultyId?: FacultyId): Promise<DepartmentFund[]> {
    let query: admin.firestore.Query = this.collection.where('year', '==', year);

    if (facultyId) {
      query = query.where('facultyId', '==', facultyId);
    }

    const snapshot = await query.limit(MAX_QUERY_LIMIT).get();
    if (snapshot.empty) {
      return [];
    }

    return snapshot.docs.map((doc) => this.mapFundDoc(doc));
  }

  async createFund(
    payload: CreateDepartmentFundPayload,
    audit: AuditableBudgetPayload,
    actor: BudgetAuditActor
  ): Promise<DepartmentFund> {
    const docRef = this.collection.doc(payload.fundId);
    const auditLogRef = this.auditLogCollection.doc();

    return this.db.runTransaction(async (transaction) => {
      const existing = await transaction.get(docRef);
      if (existing.exists) {
        throw new DepartmentFundAlreadyExistsException(payload.fundId);
      }

      transaction.set(docRef, payload);

      const auditEntry: BudgetAuditLog = {
        id: auditLogRef.id,
        fundId: payload.fundId,
        facultyId: payload.facultyId,
        year: payload.year,
        type: BudgetTransactionType.INITIAL_ALLOCATION,
        sourceType: BudgetLedgerSourceType.MANUAL_FINANCE_ACTION,
        amount: payload.totalBudget,
        previousTotalBudget: 0,
        newTotalBudget: payload.totalBudget,
        previousAllocatedBudget: 0,
        newAllocatedBudget: 0,
        previousRemainingBudget: 0,
        newRemainingBudget: payload.totalBudget,
        referenceDocType: audit.referenceDocType,
        referenceDocNo: audit.referenceDocNo,
        reason: audit.reason,
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        createdAt: payload.createdAt,
      };

      transaction.set(auditLogRef, auditEntry);

      return payload;
    });
  }

  async adjustFundBalance(
    fundId: string,
    type: BudgetTransactionType.TOP_UP | BudgetTransactionType.DEDUCTION,
    payload: AdjustDepartmentFundPayload,
    actor: BudgetAuditActor
  ): Promise<DepartmentFund> {
    const docRef = this.collection.doc(fundId);
    const auditLogRef = this.auditLogCollection.doc();
    const isDeduction = type === BudgetTransactionType.DEDUCTION;
    const delta = isDeduction ? -payload.amount : payload.amount;

    return this.db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      if (!doc.exists) {
        throw new DepartmentFundNotFoundException(fundId);
      }

      const currentFund = this.mapFundDoc(doc);

      if (currentFund.status !== DepartmentFundStatus.ACTIVE) {
        throw new DepartmentFundInactiveException(fundId, currentFund.status);
      }

      // Solvency guard: Prevent deducting into funds already committed to approved activities
      if (isDeduction && payload.amount > currentFund.remainingBudget) {
        throw new InsufficientDepartmentBudgetException(
          currentFund.remainingBudget,
          payload.amount
        );
      }

      const newTotal = currentFund.totalBudget + delta;
      const newRemaining = currentFund.remainingBudget + delta;
      const timestampIso = new Date().toISOString();

      transaction.update(docRef, {
        totalBudget: admin.firestore.FieldValue.increment(delta),
        remainingBudget: admin.firestore.FieldValue.increment(delta),
        updatedAt: timestampIso,
      });

      const auditEntry: BudgetAuditLog = {
        id: auditLogRef.id,
        fundId: currentFund.fundId,
        facultyId: currentFund.facultyId,
        year: currentFund.year,
        type,
        sourceType: BudgetLedgerSourceType.MANUAL_FINANCE_ACTION,
        amount: delta,
        previousTotalBudget: currentFund.totalBudget,
        newTotalBudget: newTotal,
        previousAllocatedBudget: currentFund.allocatedBudget,
        newAllocatedBudget: currentFund.allocatedBudget,
        previousRemainingBudget: currentFund.remainingBudget,
        newRemainingBudget: newRemaining,
        referenceDocType: payload.referenceDocType,
        referenceDocNo: payload.referenceDocNo,
        reason: payload.reason,
        performedByUid: actor.uid,
        performedByEmail: actor.email,
        createdAt: timestampIso,
      };

      transaction.set(auditLogRef, auditEntry);

      return {
        ...currentFund,
        totalBudget: newTotal,
        remainingBudget: newRemaining,
        updatedAt: timestampIso,
      };
    });
  }

  async findAuditLogs(
    query: GetBudgetAuditLogsQueryPayload
  ): Promise<PaginatedBudgetAuditLogs> {
    const rawLimit = Number(query.limit);
    const safeLimit = Number.isFinite(rawLimit)
      ? Math.min(MAX_QUERY_LIMIT, Math.max(1, Math.trunc(rawLimit)))
      : DEFAULT_AUDIT_LOG_LIMIT;

    let firestoreQuery: admin.firestore.Query = this.auditLogCollection;

    if (query.fundId) {
      firestoreQuery = firestoreQuery.where('fundId', '==', query.fundId.trim().toUpperCase());
    } else if (query.facultyId) {
      firestoreQuery = firestoreQuery.where('facultyId', '==', query.facultyId);
    }

    if (query.year !== undefined) {
      const parsedYear = Number(query.year);
      if (Number.isInteger(parsedYear)) {
        firestoreQuery = firestoreQuery.where('year', '==', parsedYear);
      }
    }
    if (query.type) {
      firestoreQuery = firestoreQuery.where('type', '==', query.type);
    }

    firestoreQuery = firestoreQuery.orderBy('createdAt', 'desc');

    if (query.cursor) {
      const cursorSnap = await this.auditLogCollection.doc(query.cursor).get();
      if (cursorSnap.exists) {
        firestoreQuery = firestoreQuery.startAfter(cursorSnap);
      }
    }

    // Fetch one extra document to determine whether another page exists
    const snapshot = await firestoreQuery.limit(safeLimit + 1).get();
    if (snapshot.empty) {
      return { items: [], nextCursor: null };
    }

    const hasMore = snapshot.docs.length > safeLimit;
    const pageDocs = hasMore ? snapshot.docs.slice(0, safeLimit) : snapshot.docs;
    const lastDoc = pageDocs[pageDocs.length - 1];

    return {
      items: pageDocs.map((doc) => this.mapAuditLogDoc(doc)),
      nextCursor: hasMore && lastDoc ? lastDoc.id : null,
    };
  }

  private mapFundDoc(doc: admin.firestore.DocumentSnapshot): DepartmentFund {
    const data = doc.data() ?? {};
    return {
      fundId: doc.id,
      facultyId: data['facultyId'] as FacultyId,
      year: Number(data['year']),
      totalBudget: Number(data['totalBudget'] ?? 0),
      allocatedBudget: Number(data['allocatedBudget'] ?? 0),
      remainingBudget: Number(data['remainingBudget'] ?? 0),
      status: (data['status'] as DepartmentFundStatus) ?? DepartmentFundStatus.ACTIVE,
      createdAt: String(data['createdAt'] ?? ''),
      updatedAt: String(data['updatedAt'] ?? ''),
    };
  }

  private mapAuditLogDoc(doc: admin.firestore.DocumentSnapshot): BudgetAuditLog {
    const data = doc.data() ?? {};
    return {
      id: doc.id,
      fundId: String(data['fundId'] ?? ''),
      facultyId: data['facultyId'] as FacultyId,
      year: Number(data['year']),
      type: data['type'] as BudgetTransactionType,
      sourceType: data['sourceType'] as BudgetLedgerSourceType,
      sourceEntityId:
        typeof data['sourceEntityId'] === 'string' ? data['sourceEntityId'] : undefined,
      amount: Number(data['amount'] ?? 0),
      previousTotalBudget: Number(data['previousTotalBudget'] ?? 0),
      newTotalBudget: Number(data['newTotalBudget'] ?? 0),
      previousAllocatedBudget: Number(data['previousAllocatedBudget'] ?? 0),
      newAllocatedBudget: Number(data['newAllocatedBudget'] ?? 0),
      previousRemainingBudget: Number(data['previousRemainingBudget'] ?? 0),
      newRemainingBudget: Number(data['newRemainingBudget'] ?? 0),
      referenceDocType: data['referenceDocType'] as BudgetReferenceDocType | undefined,
      referenceDocNo:
        typeof data['referenceDocNo'] === 'string' ? data['referenceDocNo'] : undefined,
      reason: String(data['reason'] ?? ''),
      performedByUid: String(data['performedByUid'] ?? ''),
      performedByEmail: String(data['performedByEmail'] ?? ''),
      createdAt: String(data['createdAt'] ?? ''),
    };
  }
}