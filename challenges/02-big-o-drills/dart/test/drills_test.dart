import 'package:test/test.dart';
import 'package:big_o_drills/drills.dart';

void main() {
  List<(String, bool Function(List<String>))> drill1Implementations = [
    ('Set', hasDuplicateInvoice),
    ('brute force', hasDuplicateInvoiceBruteForce)
  ];

  for (final (name, fn) in drill1Implementations) {
    group('Drill 1 — $name', () {
      test('finds a duplicate', () {
        expect(fn(['NF-1', 'NF-2', 'NF-1']), isTrue);
      });
      test('returns false when there are no duplicates', () {
        expect(fn(['NF-1', 'NF-2', 'NF-3']), isFalse);
      });
      test('returns false for an empty list', () {
        expect(fn([]), isFalse);
      });
    });
  }

  // group('Drill 2 — findPairForCoupon', () {
  //   test('finds a pair', () {
  //     final pair = findPairForCoupon([500, 1200, 300, 800], 1100);
  //     expect(pair, (2, 3)); // 300 + 800
  //   });
  //   // TODO: at least 2 edge cases
  // });

  // group('Drill 3 — mostSoldProduct', () {
  //   test('returns the most frequent id', () {
  //     expect(mostSoldProduct(['p1', 'p2', 'p1', 'p3', 'p1']), 'p1');
  //   });
  //   // TODO: at least 2 edge cases
  // });

  // group('Drill 4 — firstIndexAtOrAfter', () {
  //   final times = [
  //     DateTime(2026, 1, 1, 8),
  //     DateTime(2026, 1, 1, 9),
  //     DateTime(2026, 1, 1, 10),
  //     DateTime(2026, 1, 1, 11),
  //   ];
  //   test('finds the first entry at or after t', () {
  //     expect(firstIndexAtOrAfter(times, DateTime(2026, 1, 1, 9, 30)), 2);
  //   });
  //   // TODO: at least 2 edge cases
  // });

  // group('Drill 5 — mergeSorted', () {
  //   test('merges two sorted lists', () {
  //     expect(mergeSorted([1, 4, 7], [2, 3, 8, 9]), [1, 2, 3, 4, 7, 8, 9]);
  //   });
  //   // TODO: at least 2 edge cases
  // });
}
