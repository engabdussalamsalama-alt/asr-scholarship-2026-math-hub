/**
 * Security Rules Test Suite for ASR Academy Math Learning Hub 2026
 * Validates the "Dirty Dozen" adversarial payloads against firestore.rules.
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when emulator is active.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Student Write',
    collectionPath: 'students/anon_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects creating a student document when request.auth is null.',
  },
  {
    id: 2,
    name: 'Cross-Owner UID Spoof',
    collectionPath: 'students/uid2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects uid1 creating /students/uid2 or spoofing uid field.',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    collectionPath: 'students/uid1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects extra ghost fields like isAdmin: true via keys().hasOnly().',
  },
  {
    id: 4,
    name: 'Invalid Bangladeshi Mobile',
    collectionPath: 'students/uid1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects mobile numbers failing ^01[3-9][0-9]{8}$ regex.',
  },
  {
    id: 5,
    name: 'Missing Guardian Consent',
    collectionPath: 'students/uid1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects registration when guardianConsent is false.',
  },
  {
    id: 6,
    name: 'Timestamp Forgery',
    collectionPath: 'students/uid1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects client-forged createdAt != request.time.',
  },
  {
    id: 7,
    name: 'Immutable Field Mutation',
    collectionPath: 'students/uid1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects student altering mobile, pinHash, recoveryKey, or createdAt.',
  },
  {
    id: 8,
    name: 'Cross-Student PII List/Get',
    collectionPath: 'students',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects non-teacher listing or reading another student PII.',
  },
  {
    id: 9,
    name: 'Recovery Account Enumeration',
    collectionPath: 'recoveryAccounts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Blocks listing recoveryAccounts and non-64-hex key reads.',
  },
  {
    id: 10,
    name: 'Exam Result Score Tampering',
    collectionPath: 'examResults/res1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects any update to submitted examResults (allow update: if false).',
  },
  {
    id: 11,
    name: 'Unverified Email Admin Spoof',
    collectionPath: 'appSettings/publicConfig',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects teacher email when email_verified == false.',
  },
  {
    id: 12,
    name: 'Teacher Allowlist Escalation',
    collectionPath: 'appSettings/teacherAccess',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Rejects non-teacher reads/writes to teacherAccess allowlist.',
  },
];
