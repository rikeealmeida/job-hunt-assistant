# Challenge #1 — Offline Sync Queue

You're joining a team building a mobile sales app for an ERP. Sales reps work
offline in the field. Every change they make (create order, update customer...)
goes into a local queue and is synced when the network comes back.

## Task
Implement `SyncQueue` (TypeScript in `ts/` **or** Dart in `dart/`).

## Requirements
1. **Ordering:** operations on the *same entity* (`entityType` + `entityId`) must be sent in order.
   Different entities may be sent in any order.
2. **Coalescing:**
   - `update` after a pending `update` on the same entity → merge payloads (later keys win), send one request.
   - `delete` after a pending `create` on the same entity → both cancel out, nothing is sent.
3. **Retry:** if `send` throws, retry with exponential backoff (1s, 2s, 4s, ...).
   The delay function must be injectable so tests run instantly.
4. **Dead letter:** after 5 failed attempts, move the op to `deadLetters()`
   **and block the following ops of that same entity**. (Think about why.)
5. **Tests:** at least 4 meaningful unit tests covering the tricky cases.

## Written questions (answer in `ANSWERS.md`, in English)
- What's the time complexity of `enqueue`? Which data structure did you choose and why?
- What happens if the app is killed in the middle of `processAll`? How would you make
  the queue survive a restart? (Design only, no code.)

Time box: ~60–90 min (no hard limit). Asking clarifying questions is encouraged.
