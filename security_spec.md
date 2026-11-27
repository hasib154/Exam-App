# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every document in `subjects`, `chapters`, `materials`, `examAttempts`, and `mistakes` belongs exclusively to a single verified user (`ownerId == request.auth.uid && request.auth.token.email_verified == true`). No user can read, list, create, update, or delete another user's documents.
2. **Relational Consistency (Master Source of Truth)**:
   - A `chapter` cannot be created unless its parent `subject` exists and is owned by `request.auth.uid`.
   - A `material` cannot be created unless its parent `chapter` exists, belongs to the referenced `subjectId`, and is owned by `request.auth.uid`.
   - An `examAttempt` cannot be created unless its parent `subject` exists and is owned by `request.auth.uid`.
   - A `mistake` cannot be created unless its source `examAttempt` exists and is owned by `request.auth.uid` (and `subjectId` matches).
3. **Zero PII Exposure**: No collection stores email, phone, or physical address. Identity relies strictly on Firebase Auth UID.
4. **Immutability & Terminal State Locking**:
   - `ownerId`, `createdAt`, and parent foreign keys (`subjectId`, `chapterId`, `attemptId`) are immutable after creation.
   - `examAttempts` are written once upon exam completion (`status == 'completed'`) and cannot be modified afterward (`allow update: if false`).
   - `mistakes` lock once `status` transitions to `'mastered'`.
5. **Temporal Integrity & Volumetric Bounds**:
   - `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
   - All document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.
   - All strings and lists enforce strict `.size()` caps synchronized with `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Subject Create**: Authenticated as `userA`, attempt to create `/subjects/sub1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated with `email_verified: false`, attempt to create `/subjects/sub1`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Subject Create**: Include ghost field `isAdmin: true` in `/subjects/sub1`. Expected: `PERMISSION_DENIED`.
4. **Orphaned Chapter Create**: Attempt to create `/chapters/ch1` referencing non-existent or `userB`-owned `subjectId`. Expected: `PERMISSION_DENIED`.
5. **Cross-Subject Material Mismatch**: Attempt to create `/materials/mat1` where `chapterId` belongs to `subA` but `subjectId` is `subB`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: Attempt to create `/subjects/bad$id!with*spaces` or a 200-char document ID. Expected: `PERMISSION_DENIED`.
7. **Denial-of-Wallet Oversized String**: Attempt to create `/materials/mat1` with `extractedText` length > 60000 chars. Expected: `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: Attempt to create `/subjects/sub1` with backdated `createdAt` (`!= request.time`). Expected: `PERMISSION_DENIED`.
9. **Immutable Owner Tampering on Update**: Update `/subjects/sub1` attempting to alter `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
10. **Exam Attempt Post-Completion Tampering**: Attempt to update `earnedScore` or `percentage` on an existing `/examAttempts/att1`. Expected: `PERMISSION_DENIED`.
11. **Terminal State Bypass on Mastered Mistake**: Attempt to update `/mistakes/m1` after `status == 'mastered'` to change `status` or `reviewCount`. Expected: `PERMISSION_DENIED`.
12. **Cross-User Query Scraping**: Authenticated as `userA`, execute `list` on `/examAttempts` without `where('ownerId', '==', 'userA')` or `get` on `userB`'s document. Expected: `PERMISSION_DENIED`.
