/**
 * Security Rules Verification Suite for Prostuti Exam Preparation Studio.
 * Verifies all 12 Dirty Dozen payloads from security_spec.md are denied.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity spoofing on subject create',
    collection: 'subjects/sub1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB', name: 'Physics', code: 'PHY-101', description: '' },
  },
  {
    id: 2,
    name: 'Unverified email write blocked',
    collection: 'subjects/sub1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'unverifiedUser', name: 'Physics', code: 'PHY-101', description: '' },
  },
  {
    id: 3,
    name: 'Shadow field injection blocked by hasOnly',
    collection: 'subjects/sub1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', name: 'Physics', code: 'PHY-101', description: '', isAdmin: true },
  },
  {
    id: 4,
    name: 'Orphaned chapter create blocked by parent subject check',
    collection: 'chapters/ch1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', subjectId: 'nonexistent', name: 'Vectors', code: 'CH-01', description: '' },
  },
  {
    id: 5,
    name: 'Cross-subject material mismatch blocked by chapter relational check',
    collection: 'materials/mat1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', subjectId: 'wrongSub', chapterId: 'ch1', title: 'Notes' },
  },
  {
    id: 6,
    name: 'ID poisoning rejected by isValidId regex',
    collection: 'subjects/invalid$id!name',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized extractedText rejected by size bound',
    collection: 'materials/mat1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { extractedText: 'x'.repeat(60001) },
  },
  {
    id: 8,
    name: 'Client-forged timestamp rejected by request.time check',
    collection: 'subjects/sub1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'Immutable ownerId tampering blocked on update',
    collection: 'subjects/sub1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB' },
  },
  {
    id: 10,
    name: 'Completed examAttempt score tampering blocked by terminal lock',
    collection: 'examAttempts/att1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { earnedScore: 100, percentage: 100 },
  },
  {
    id: 11,
    name: 'Mastered mistake mutation blocked by terminal state lock',
    collection: 'mistakes/m1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'needs_review', reviewCount: 99 },
  },
  {
    id: 12,
    name: 'Cross-user query scraping blocked by ownerId list guard',
    collection: 'examAttempts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
];
