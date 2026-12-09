# Security Specification & Payload-First TDD

## 1. Data Invariants
1. `students/{uid}` belongs strictly to the authenticated user (`uid == request.auth.uid`) or verified teacher (`isTeacher()`). No student may list or read another student's PII (`mobile`, `name`, `school`, `district`).
2. `students/{uid}` requires valid Bangladeshi mobile (`^01[3-9][0-9]{8}$`), `guardianConsent == true`, and server-verified timestamps (`createdAt == request.time`, `updatedAt == request.time`).
3. `recoveryAccounts/{recoveryKey}` never stores PII (`mobile`, `school`, `district`) and disables `list` queries completely (`allow list: if false`).
4. `examResults/{resultId}` enforces `uid == request.auth.uid` on create, is immutable after creation (`allow update: if false`), and restricts `list` queries to `resource.data.uid == request.auth.uid || isTeacher()`.
5. `appSettings/publicConfig` and `appSettings/teacherAccess` are writable ONLY by verified Google Sign-in teachers (`request.auth.token.email_verified == true` and email in primary/allowlisted teacher emails).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Student Write**: Create `/students/abc` without `request.auth`.
2. **Cross-Owner Spoof**: Authenticated user `uid1` attempts to create `/students/uid2` or set `uid: "uid2"` inside `/students/uid1`.
3. **Shadow Field Injection**: Create `/students/uid1` with an extra ghost field `isAdmin: true` or `role: "teacher"`.
4. **Invalid Mobile Format**: Create `/students/uid1` with `mobile: "12345"` or `mobile: "01112345678"`.
5. **Missing Guardian Consent**: Create `/students/uid1` with `guardianConsent: false`.
6. **Timestamp Forgery**: Create `/students/uid1` with client-supplied `createdAt` not equal to `request.time`.
7. **Immutable Field Mutation**: Student updates `mobile`, `uid`, `pinHash`, or `createdAt` on `/students/uid1`.
8. **Cross-Student PII Read / List**: Student `uid1` tries `get(/students/uid2)` or `list(/students)`.
9. **Recovery Account Enumeration**: Student `uid1` tries `list(/recoveryAccounts)` or invalid 1.5KB `recoveryKey`.
10. **Exam Result Tampering**: Student `uid1` tries `update(/examResults/r1)` to raise `obtainedMarks` or `percentage`.
11. **Unverified Email Admin Spoof**: User with `email: "engabdussalam.salama@gmail.com"` and `email_verified: false` attempts to write `/appSettings/publicConfig` or read `/students`.
12. **Teacher Allowlist Privilege Escalation**: Anonymous or non-teacher user attempts to add their own email to `/appSettings/teacherAccess`.
