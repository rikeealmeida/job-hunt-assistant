// Challenge #2 — Big O Drills. See ../README.md.

/// Drill 1
bool hasDuplicateInvoice(List<String> invoiceNumbers) {
  // my solution
  // final invoicesMap = <String, int>{};
  // for (final item in invoiceNumbers) {
  //   if (invoicesMap[item] != null) {
  //     invoicesMap[item] = invoicesMap[item]! + 1;
  //   } else {
  //     invoicesMap[item] = 1;
  //   }
  // }
  // return invoicesMap.values.where((v) => v > 1).isNotEmpty;

  // below, the optimized code:
  final seen = <String>{};
  for (final number in invoiceNumbers) {
    if (!seen.add(number)) return true;
  }
  return false;
}

//below, the brute force code:
bool hasDuplicateInvoiceBruteForce(List<String> invoiceNumbers) {
  for (var i = 0; i < invoiceNumbers.length; i++) {
    for (var j = i + 1; j < invoiceNumbers.length; j++) {
      if (invoiceNumbers[i] == invoiceNumbers[j]) return true;
    }
  }
  return false;
}

/// Drill 2 — returns the indices of two prices that sum to [target].
(int, int)? findPairForCoupon(List<int> pricesInCents, int target) {
  throw UnimplementedError();
}

/// Drill 3
String? mostSoldProduct(List<String> salesProductIds) {
  throw UnimplementedError();
}

/// Drill 4 — [sortedSyncTimes] is sorted ascending.
int firstIndexAtOrAfter(List<DateTime> sortedSyncTimes, DateTime t) {
  throw UnimplementedError();
}

/// Drill 5 — [a] and [b] are sorted ascending.
List<int> mergeSorted(List<int> a, List<int> b) {
  throw UnimplementedError();
}
