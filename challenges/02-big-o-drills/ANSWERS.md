# Answers — Challenge #2

| Drill | Time | Space | Why (one sentence, in English) |
|---|---|---|---|
| 1 — brute force | O(n²) | O(1) | Nested loops compare every pair of invoices, but only two index variables are used. |
| 1 — optimized | O(n) | O(n) | n the worst case (no duplicates), the loop runs once per invoice with an O(1) Set lookup each time, and the Set ends up holding all n invoices. |
| 2 — coupon combo |  |  |  |
| 3 — most sold |  |  |  |
| 4 — binary search |  |  |  |
| 5 — merge sorted |  |  |  |

## Notes / trade-offs (optional)

- **Drill 1 trade-off:** if the environment has limited memory, I'd prefer the brute force. It runs more slowly, but there's no risk of running out of memory (OOM). For large lists, though, O(n²) can take far too long, so brute force only makes sense for small inputs.

