# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Unauthenticated Visitors can `get` only the public `/parkingStations/default` document, which contains zero PII (no emails, phones, or addresses).
2. Unauthenticated or non-admin users cannot `create`, `update`, `delete`, or `list` `/parkingStations/{stationId}` or `/admins/{userId}`.
3. Admin privileges require `request.auth != null && request.auth.token.email_verified == true` and either the bootstrapped admin email (`bobokontiang@gmail.com`) or a matching verified `/admins/{uid}` document.
4. No user can self-register into `/admins/{userId}` unless their verified email is `bobokontiang@gmail.com`.
5. `ownerUid` and `createdAt` on `/parkingStations/default` are immutable after creation; `updatedAt` must equal `request.time`.
6. Every string has strict length bounds, `slots` is bounded to `<= 60` items, and shadow fields are rejected via `hasAll` / `hasOnly` and `affectedKeys().hasOnly(...)`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `create` on `/parkingStations/default`.
2. Unauthenticated `update` on `/parkingStations/default` modifying `slots`.
3. Non-admin authenticated user (`attacker@example.com`) `create` or `update` on `/parkingStations/default`.
4. Non-admin authenticated user attempting self-privilege escalation via `create` on `/admins/{theirUid}` with `{ uid: theirUid, role: "admin" }`.
5. Verified email spoofing check: token has `email: "bobokontiang@gmail.com"` with `email_verified: false` attempting write.
6. Shadow field injection on `create`/`update` adding `isSuperUser: true` to `/parkingStations/default`.
7. Identity spoofing on `create` setting `ownerUid` to another user's UID.
8. Immortal field tampering on `update` changing `ownerUid` or `createdAt`.
9. Client timestamp tampering setting `updatedAt` to a past/future hardcoded timestamp instead of `request.time`.
10. Resource poisoning / Denial-of-Wallet attack with a `10KB` `stationName` or `> 60` items in `slots`.
11. Path ID poisoning with oversized or special-character `{stationId}` (`"a".repeat(200)` or `"foo$bar"`).
12. Unauthenticated `list` scraping across `/parkingStations` or `/admins`.
