import 'package:test/test.dart';
import 'package:offline_sync_queue/sync_queue.dart';

Future<void> noDelay(Duration _) async {}

Operation op(String id, OperationKind kind,
        {String entityId = '1', Map<String, Object?> payload = const {}}) =>
    Operation(
      id: id,
      entityType: 'order',
      entityId: entityId,
      kind: kind,
      payload: payload,
      createdAt: DateTime.now(),
    );

void main() {
  test('sends a single op', () async {
    final q = SyncQueue(delay: noDelay);
    final sent = <String>[];
    q.enqueue(op('a', OperationKind.create));

    final report = await q.processAll((o) async => sent.add(o.id));

    expect(sent, ['a']);
    expect(report.sent, ['a']);
    expect(q.pending(), isEmpty);
  });

  // TODO: your tests here (at least 4 covering the tricky cases)

  test('dead-letters an op after 5 failed attempts', () async {
    final q = SyncQueue(delay: noDelay);
    var calls = 0;
    q.enqueue(op('a', OperationKind.create));

    await q.processAll((_) async {
      calls++;
      throw Exception('offline');
    });

    expect(calls, 5);
    expect(q.deadLetters().map((o) => o.id), ['a']);
  });

  test('uses exponential backoff between retries', () async {
    final delays = <Duration>[];
    final q = SyncQueue(delay: (d) async => delays.add(d));
    q.enqueue(op('a', OperationKind.create));

    await q.processAll((_) async => throw Exception('offline'));

    expect(delays, [
      Duration(seconds: 1),
      Duration(seconds: 2),
      Duration(seconds: 4),
      Duration(seconds: 8),
    ]);
  });

  test('create followed by delete sends nothing', () async {
    final q = SyncQueue(delay: noDelay);
    final sent = <String>[];
    q.enqueue(op('a', OperationKind.create));
    q.enqueue(op('b', OperationKind.delete));

    await q.processAll((o) async => sent.add(o.id));

    expect(sent, []);
  });

  test('merges two updates on the same entity into one request', () async {
    final q = SyncQueue(delay: noDelay);
    final sent = <Operation>[];
    q.enqueue(op('a', OperationKind.update,
        payload: {'status': 'draft', 'total': 10}));
    q.enqueue(op('b', OperationKind.update, payload: {'status': 'paid'}));

    await q.processAll((o) async => sent.add(o));

    expect(sent.length, 1);
    expect(sent.single.payload, {
      'status': 'paid',
      'total': 10,
    });
  });

  test('processAll twice does not resend', () async {
    // Arrange
    final q = SyncQueue(delay: noDelay);
    final sent = <String>[];
    q.enqueue(op('a', OperationKind.create));

    // Act
    await q.processAll((o) async => sent.add(o.id));
    await q.processAll((o) async => sent.add(o.id));

    // Assert
    expect(sent, ['a']);
    expect(q.pending(), []);
  });

  test('blocks later ops of an entity after a dead letter', () async {
    // Arrange
    final q = SyncQueue(delay: noDelay);
    final sent = <String>[];
    q.enqueue(op('a', OperationKind.create, entityId: '1'));
    q.enqueue(op('b', OperationKind.update, entityId: '1'));
    q.enqueue(op('c', OperationKind.create, entityId: '2'));

    // Act
    final report = await q.processAll((o) async {
      if (o.id == 'a') throw Exception('400 Bad Request');
      sent.add(o.id);
    });

    // Assert
    expect(sent, ['c']); // only c
    expect(report.deadLettered, ['a']);
    expect(report.blocked, ['b']);
    expect(q.deadLetters().map((o) => o.id), ['a']);
    expect(q.pending().map((o) => o.id), ['b']); // b stays pending
  });
}
