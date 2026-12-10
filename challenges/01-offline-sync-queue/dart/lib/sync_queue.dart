enum OperationKind { create, update, delete }

class Operation {
  final String id;
  final String entityType;
  final String entityId;
  final OperationKind kind;
  final Map<String, Object?> payload;
  final DateTime createdAt;

  Operation({
    required this.id,
    required this.entityType,
    required this.entityId,
    required this.kind,
    required this.payload,
    required this.createdAt,
  });
}

class SyncReport {
  final List<String> sent;
  final List<String> deadLettered;
  final List<String> blocked;
  SyncReport(
      {required this.sent, required this.deadLettered, required this.blocked});
}

typedef SendFn = Future<void> Function(Operation op);
typedef DelayFn = Future<void> Function(Duration d);

class SyncQueue {
  final _deadLetters = <Operation>[];

  final DelayFn _delay;
  SyncQueue({DelayFn? delay}) : _delay = delay ?? Future.delayed;

  final _operations = Map<String, List<Operation>>();

  void enqueue(Operation op) {
    final key = '${op.entityType}:${op.entityId}';
    final ops = _operations.putIfAbsent(key, () => []);
    final last = ops.lastOrNull;

    if (last?.kind == OperationKind.create && op.kind == OperationKind.delete) {
      ops.removeLast();
      if (ops.isEmpty) _operations.remove(key);
      return;
    }

    if (last?.kind == OperationKind.update && op.kind == OperationKind.update) {
      ops[ops.length - 1] = Operation(
        id: last!.id,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: OperationKind.update,
        payload: {
          ...last.payload,
          ...op.payload,
        },
        createdAt: last.createdAt,
      );
      return;
    }

    ops.add(op);
  }

  Future<SyncReport> processAll(SendFn send) async {
    final syncReport = SyncReport(sent: [], deadLettered: [], blocked: []);

    for (final entry in _operations.entries.toList()) {
      final ops = entry.value;
      while (ops.isNotEmpty) {
        final op = ops.first;
        final ok = await _sendWithRetry(op, send);
        if (ok) {
          ops.removeAt(0);
          syncReport.sent.add(op.id);
        } else {
          ops.remove(op);
          _deadLetters.add(op);
          syncReport.deadLettered.add(op.id);
          syncReport.blocked.addAll(ops.map((o) => o.id));
          break;
        }
      }
      if (ops.isEmpty) _operations.remove(entry.key);
    }

    return syncReport;
  }

  Future<bool> _sendWithRetry(Operation op, SendFn send) async {
    for (var attempt = 1; attempt <= 5; attempt++) {
      try {
        await send(op);
        return true;
      } catch (_) {
        if (attempt < 5) await _delay(Duration(seconds: 1 << (attempt - 1)));
      }
    }
    return false; // 5 failures
  }

  List<Operation> pending() => _operations.values.expand((ops) => ops).toList();
  List<Operation> deadLetters() => _deadLetters;
}
