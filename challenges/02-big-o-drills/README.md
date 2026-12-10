# Challenge #2 — Big O Drills

Five short problems from our ERP's mobile app. For each one:

1. Implement it in `dart/lib/drills.dart`.
2. Add **at least 2 edge-case tests** in `dart/test/drills_test.dart`
   (empty list, one item, no answer found, duplicates...).
3. In `ANSWERS.md`, write the **time** and **space** complexity and **one sentence
   explaining why**, in English.

**Rules:** no `.sort()`, no `package:collection` helpers. The point is to
choose the right data structure yourself.

---

## Drill 1 — Duplicate invoice numbers
`bool hasDuplicateInvoice(List<String> invoiceNumbers)`
Return `true` if any invoice number appears more than once.

- First think of the **brute-force** solution (compare every pair). What's its Big O?
- Then implement a **faster** one. Hint: which structure answers "have I seen this?" in O(1)?
- Write the Big O of **both** in ANSWERS.md.

## Drill 2 — Coupon combo
`(int, int)? findPairForCoupon(List<int> pricesInCents, int target)`
A promotion gives a discount if the customer buys **exactly two** products whose
prices add up to `target`. Return the **indices** of any such pair, or `null`.
Must be **O(n)**.

## Drill 3 — Most sold product
`String? mostSoldProduct(List<String> salesProductIds)`
Each item is the product id of one sale. Return the id with the most sales
(any one if there's a tie), or `null` for an empty list. Must be **O(n)**.

## Drill 4 — First sync after a timestamp
`int firstIndexAtOrAfter(List<DateTime> sortedSyncTimes, DateTime t)`
The list is **already sorted** (ascending) and can have millions of entries.
Return the index of the first entry `>= t`, or `-1` if none.
Must be **O(log n)**. Implement binary search yourself.

## Drill 5 — Merge two sorted order lists
`List<int> mergeSorted(List<int> a, List<int> b)`
Two devices each send their order ids, already sorted. Merge them into one sorted
list (keep duplicates). Must be **O(n + m)**. Hint: two pointers.

---

## Big O cheat sheet
| Big O | Typical cause |
|---|---|
| O(1) | map/set lookup, list index, `add`, `removeLast` |
| O(log n) | halving the search space each step (binary search) |
| O(n) | one pass over the data |
| O(n log n) | efficient sorting |
| O(n²) | loop inside a loop over the same data |

Rules: sequence → keep the biggest · nested → multiply · drop constants.
**Space complexity** = extra memory you allocate (a new Set of n items = O(n) space).
