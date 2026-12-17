import { Injectable, Inject } from '@nestjs/common';
import * as admin from 'firebase-admin';
import { ConflictReason, IAuthIdentityCheck, IConflictResolution, OnboardingData } from '@school-expense-ecosystem/auth/types';
import { UserBase, UserStatus } from '@school-expense-ecosystem/shared/types';
import { AuthUserRepository, StatusTransitionResult } from './auth-user.repository';
import { createHash } from 'crypto';

@Injectable()
export class FirebaseAuthRepository implements AuthUserRepository {
    constructor(
        @Inject('FIRESTORE_INSTANCE') private readonly db: admin.firestore.Firestore
    ) { }

    protected get userCollection() {
        return this.db.collection('users');
    }

    protected get userCodeClaimCollection() {
        return this.db.collection('user_codes');
    }

    private dateToTimestamp(date: Date) {
        return admin.firestore.Timestamp.fromDate(date)
    }

    private toUserCodeClaimDocId(userCode: string): string {
        return createHash('sha256').update(userCode).digest('hex');
    }

    private normalizeUserCode(userCode: string): string {
        return userCode.trim();
    }

    private normalizeEmail(email: unknown): string | undefined {
        if (typeof email !== 'string') return undefined;
        const normalized = email.trim().toLowerCase();
        return normalized.length > 0 ? normalized : undefined;
    }

    private mapToUserBase(docId: string, data: admin.firestore.DocumentData): UserBase {
        const parseTimestamp = (value: unknown, fallback?: Date): Date | undefined => {
            if (value instanceof admin.firestore.Timestamp) {
                return value.toDate();
            }
            return value ? new Date(value as string | number | Date) : fallback;
        };

        return {
            ...data,
            uid: data['uid'] || docId,
            createdAt: parseTimestamp(data['createdAt'], new Date()),
            ...(data['updatedAt'] ? { updatedAt: parseTimestamp(data['updatedAt']) } : {}),
        } as UserBase;
    }

    async findByUid(uid: string): Promise<UserBase | null> {
        const doc = await this.userCollection.doc(uid).get();
        if (!doc.exists) return null;

        const data = doc.data();
        if (!data) return null;

        return this.mapToUserBase(doc.id, data);
    }

    async createUser(userData: UserBase): Promise<UserBase> {
        const nativeDate = userData.createdAt ? new Date(userData.createdAt) : new Date();

        const firestorePayload = {
            ...userData,
            createdAt: this.dateToTimestamp(nativeDate)
        };

        await this.userCollection.doc(userData.uid).set(firestorePayload);
        return userData;
    }

    async updateUser(uid: string, updateData: Partial<UserBase>): Promise<UserBase> {
        const docRef = this.userCollection.doc(uid);

        const firestoreUpdateData: Record<string, unknown> = { ...updateData };

        if (updateData.createdAt) {
            firestoreUpdateData['createdAt'] = this.dateToTimestamp(new Date(updateData.createdAt));
        }

        await docRef.update(firestoreUpdateData);

        const updatedUser = await this.findByUid(uid);
        if (!updatedUser) {
            throw new Error(`Failed to fetch updated user record for identifier: ${uid}`);
        }

        return updatedUser;
    }

    async validateIdentityConflict(check: IAuthIdentityCheck): Promise<IConflictResolution> {
        const normalizedUserCode = this.normalizeUserCode(check.userCode);
        if (!normalizedUserCode) {
            return { isConflict: true, reason: ConflictReason.CAD, shouldLinkPreCreatedAccount: false };
        }

        // Perform a highly optimized targeted query to locate an existing profile using the provided userCode
        const codeSnap = await this.userCollection
            .where('userCode', '==', normalizedUserCode)
            .limit(1)
            .get();

        // Scenario 1: The designated userCode is completely clean and unclaimed
        if (codeSnap.empty) {
            return { isConflict: false, reason: ConflictReason.NONE, shouldLinkPreCreatedAccount: false };
        }

        const existingUser = codeSnap.docs[0].data();
        const existingEmail = this.normalizeEmail(existingUser['email']);
        const checkEmail = this.normalizeEmail(check.email);

        // Scenario 2: Idempotent operation - The duplicate code belongs to the current user (Re-submission)
        if (existingUser['uid'] === check.uid) {
            return { isConflict: false, reason: ConflictReason.NONE, shouldLinkPreCreatedAccount: false };
        }

        // Scenario 3: Pre-allocated match - The record was pre-created by Admin via Excel and email matches canonically
        if (!existingUser['uid'] && existingEmail && checkEmail && existingEmail === checkEmail) {
            return { isConflict: false, reason: ConflictReason.NONE, shouldLinkPreCreatedAccount: true };
        }

        // Scenario 4: Identity Collision - The code is already explicitly claimed and linked to a different Firebase UID
        if (existingUser['uid'] && existingUser['uid'] !== check.uid) {
            return { isConflict: true, reason: ConflictReason.CAD, shouldLinkPreCreatedAccount: false };
        }

        // Scenario 5: Security Anomaly - The code is pre-created without a valid matching email
        if (!existingUser['uid']) {
            return { isConflict: true, reason: ConflictReason.EMWP, shouldLinkPreCreatedAccount: false };
        }

        return { isConflict: true, reason: ConflictReason.CAD, shouldLinkPreCreatedAccount: false };
    }

    async executeOnboarding(
        uid: string,
        data: OnboardingData,
        shouldLink: boolean,
        expectedEmail?: string
    ): Promise<StatusTransitionResult> {
        const canonicalUserRef = this.userCollection.doc(uid);
        const editableStatuses: UserStatus[] = [UserStatus.ONBOARDING, UserStatus.DRAFT];

        // Isolate all reads and writes inside a single Firestore transaction
        return this.db.runTransaction<StatusTransitionResult>(async (transaction) => {
            // 1. Perform all transactional reads before any writes
            const canonicalUserDoc = await transaction.get(canonicalUserRef);
            if (!canonicalUserDoc.exists) {
                return { outcome: 'NOT_FOUND' };
            }

            const existingCanonicalData = canonicalUserDoc.data() as admin.firestore.DocumentData;
            const currentStatus = existingCanonicalData['status'] as UserStatus;

            // Prevent overwriting if Admin already approved/rejected while request was in flight
            if (!editableStatuses.includes(currentStatus)) {
                return { outcome: 'STATUS_MISMATCH', currentStatus };
            }

            // Read userCode index inside the transaction for both flows to serialize concurrent claims
            const normalizedUserCode = this.normalizeUserCode(data.userCode);
            if (!normalizedUserCode) {
                return { outcome: 'CONFLICT', reason: ConflictReason.CAD };
            }

            const rawPreviousUserCode = existingCanonicalData['userCode'] as string | undefined;
            const previousUserCode = rawPreviousUserCode
                ? this.normalizeUserCode(rawPreviousUserCode)
                : undefined;
            const claimRef = this.userCodeClaimCollection.doc(
                this.toUserCodeClaimDocId(normalizedUserCode)
            );
            const oldClaimRef =
                previousUserCode && previousUserCode !== normalizedUserCode
                    ? this.userCodeClaimCollection.doc(this.toUserCodeClaimDocId(previousUserCode))
                    : null;

            // Lock the deterministic claim document path to serialize concurrent claims on an unclaimed userCode
            const claimDoc = await transaction.get(claimRef);
            const oldClaimDoc = oldClaimRef ? await transaction.get(oldClaimRef) : null;

            // Also query users collection to detect pre-created Excel records or legacy entries without a claim doc
            const userCodeQuery = this.userCollection
                .where('userCode', '==', normalizedUserCode)
                .limit(2);
            const querySnap = await transaction.get(userCodeQuery);

            if (claimDoc.exists && claimDoc.data()?.['uid'] !== uid) {
                return { outcome: 'CONFLICT', reason: ConflictReason.CAD };
            }

            const now = new Date();
            const existingCreatedAt = existingCanonicalData['createdAt'];
            const verifiedEmail = this.normalizeEmail(
                expectedEmail ?? existingCanonicalData['email']
            );

            if (shouldLink) {
                const preCreatedDoc =
                    querySnap.docs.find((doc) => doc.id !== uid) ?? querySnap.docs[0];

                // Re-validate pre-created slot existence and ownership under transaction lock
                if (!preCreatedDoc) {
                    return { outcome: 'CONFLICT', reason: ConflictReason.CAD };
                }

                const preCreatedData = preCreatedDoc.data();
                const preCreatedEmail = this.normalizeEmail(preCreatedData['email']);

                if (preCreatedData['uid'] && preCreatedData['uid'] !== uid) {
                    return { outcome: 'CONFLICT', reason: ConflictReason.CAD };
                }

                // Fail-closed check: require both pre-created and authenticated emails to exist and match
                if (!preCreatedEmail || !verifiedEmail || preCreatedEmail !== verifiedEmail) {
                    return { outcome: 'CONFLICT', reason: ConflictReason.EMWP };
                }

                const preservedCreatedAt = existingCreatedAt ?? preCreatedData['createdAt'];

                // Merge into users/{uid} so document ID stays consistent across guards and listeners
                const mergedFirestorePayload: Record<string, unknown> = {
                    ...existingCanonicalData,
                    ...data,
                    ...preCreatedData, // Preserve pre-assigned role/userType from Admin Excel import
                    uid,
                    fullName: data.fullName,
                    facultyId: data.facultyId,
                    userType: preCreatedData['userType'] ?? data.userType,
                    userCode: normalizedUserCode,
                    dateOfBirth: data.dateOfBirth,
                    status: UserStatus.PENDING,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    createdAt: preservedCreatedAt ?? admin.firestore.FieldValue.serverTimestamp(),
                };

                transaction.set(canonicalUserRef, mergedFirestorePayload, { merge: true });
                transaction.set(
                    claimRef,
                    {
                        uid,
                        userCode: normalizedUserCode,
                        email: verifiedEmail,
                        claimedAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    { merge: true }
                );

                if (oldClaimDoc?.exists && oldClaimDoc.data()?.['uid'] === uid) {
                    transaction.delete(oldClaimDoc.ref);
                }

                // Delete the temporary Excel-imported skeleton document once merged
                if (preCreatedDoc.id !== uid) {
                    transaction.delete(preCreatedDoc.ref);
                }

                const normalizedUser = this.mapToUserBase(uid, {
                    ...mergedFirestorePayload,
                    createdAt: preservedCreatedAt ?? now,
                    updatedAt: now,
                });

                return { outcome: 'SUCCESS', user: normalizedUser };
            }

            // 2. Standard onboarding flow: verify no other user or concurrent pre-created record claimed this userCode
            const conflictingDoc = querySnap.docs.find((doc) => {
                const docData = doc.data();
                return doc.id !== uid && docData['uid'] !== uid;
            });

            if (conflictingDoc) {
                const conflictingData = conflictingDoc.data();
                const conflictingEmail = this.normalizeEmail(conflictingData['email']);

                if (
                    !conflictingData['uid'] &&
                    conflictingEmail &&
                    verifiedEmail &&
                    conflictingEmail !== verifiedEmail
                ) {
                    return { outcome: 'CONFLICT', reason: ConflictReason.EMWP };
                }

                return { outcome: 'CONFLICT', reason: ConflictReason.CAD };
            }

            const standardFirestorePayload: Record<string, unknown> = {
                ...data,
                uid,
                userCode: normalizedUserCode,
                status: UserStatus.PENDING,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                ...(existingCreatedAt
                    ? {}
                    : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
            };

            transaction.set(canonicalUserRef, standardFirestorePayload, { merge: true });
            transaction.set(
                claimRef,
                {
                    uid,
                    userCode: normalizedUserCode,
                    ...(verifiedEmail ? { email: verifiedEmail } : {}),
                    claimedAt: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
            );

            if (oldClaimDoc?.exists && oldClaimDoc.data()?.['uid'] === uid) {
                transaction.delete(oldClaimDoc.ref);
            }

            const normalizedUser = this.mapToUserBase(uid, {
                ...existingCanonicalData,
                ...standardFirestorePayload,
                createdAt: existingCreatedAt ?? now,
                updatedAt: now,
            });

            return { outcome: 'SUCCESS', user: normalizedUser };
        });
    }

    async transitionStatusAtomic(
        uid: string,
        allowedCurrentStatuses: UserStatus[],
        nextStatus: UserStatus
    ): Promise<StatusTransitionResult> {
        const userRef = this.userCollection.doc(uid);

        return this.db.runTransaction<StatusTransitionResult>(async (transaction) => {
            // Read document under pessimistic lock to prevent concurrent state overwrite
            const doc = await transaction.get(userRef);

            if (!doc.exists) {
                return { outcome: 'NOT_FOUND' };
            }

            const rawData = doc.data() as admin.firestore.DocumentData;
            const currentStatus = rawData['status'] as UserStatus;

            if (!allowedCurrentStatuses.includes(currentStatus)) {
                return { outcome: 'STATUS_MISMATCH', currentStatus };
            }

            transaction.update(userRef, {
                status: nextStatus,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            const normalizedUser = this.mapToUserBase(uid, {
                ...rawData,
                status: nextStatus,
                updatedAt: new Date(),
            });

            return { outcome: 'SUCCESS', user: normalizedUser };
        });
    }
}