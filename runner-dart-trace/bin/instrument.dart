// Instrumenta código Dart para o visualizador do app Estudos.
// Lê o código do usuário no stdin e escreve JSON no stdout: {"code": "..."} ou {"error": "..."}.
// Insere __t(linha, {...}) antes de cada statement dentro de funções, __enter/__leave em volta
// dos corpos de função e __r(linha, expr) em cada return. Linhas são as do código original.
import 'dart:convert';
import 'dart:io';

import 'package:analyzer/dart/analysis/utilities.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';
import 'package:analyzer/source/line_info.dart';

class Edit {
  final int pos;
  final String text;
  final int order;
  Edit(this.pos, this.text, this.order);
}

class Decl {
  final String name;
  final int pos;
  Decl(this.name, this.pos);
}

class Instrumenter extends RecursiveAstVisitor<void> {
  final LineInfo lines;
  final edits = <Edit>[];
  final scopes = <List<Decl>>[];
  int order = 0;
  int inFunction = 0;

  Instrumenter(this.lines);

  void ins(int pos, String text) => edits.add(Edit(pos, text, order++));
  int lineOf(AstNode n) => lines.getLocation(n.offset).lineNumber;

  void declare(String name, int pos) {
    if (scopes.isEmpty) scopes.add([]);
    scopes.last.add(Decl(name, pos));
  }

  List<String> visible(int at) {
    final seen = <String>{};
    final out = <String>[];
    for (var i = scopes.length - 1; i >= 0; i--) {
      for (final d in scopes[i]) {
        if (d.pos < at && !d.name.startsWith('__') && seen.add(d.name)) out.add(d.name);
      }
    }
    return out.reversed.toList();
  }

  String traceCall(Statement s) {
    final names = visible(s.offset);
    final m = names.map((n) => "'$n': () => $n").join(', ');
    return '__t(${lineOf(s)}, <String, Object? Function()>{$m});';
  }

  bool skip(Statement s) => s is Block || s is FunctionDeclarationStatement || s is EmptyStatement;

  void statementList(NodeList<Statement> list) {
    for (final s in list) {
      if (inFunction > 0 && !skip(s)) ins(s.offset, traceCall(s));
      if (s is FunctionDeclarationStatement) declareFn(s.functionDeclaration.name.lexeme);
      s.accept(this);
      if (s is VariableDeclarationStatement) {
        for (final v in s.variables.variables) {
          // sem inicializador pode não estar atribuída: não captura (evita erro de compilação)
          if (v.initializer != null) declare(v.name.lexeme, s.offset);
        }
      }
      if (s is PatternVariableDeclarationStatement) {
        // padrões (var (a, b) = ...): não captura, mantém simples
      }
    }
  }

  void declareFn(String name) {}

  /// corpo único (if/for/while sem chaves): vira bloco
  void single(Statement? s, [AstNode? parent]) {
    if (s == null) return;
    if (s is Block || inFunction == 0 || skip(s) || (parent != null && lineOf(parent) == lineOf(s))) {
      s.accept(this);
      return;
    }
    ins(s.offset, '{ ${traceCall(s)} ');
    s.accept(this);
    ins(s.end, ' }');
  }

  void function(String name, FormalParameterList? params, FunctionBody body) {
    scopes.add([]);
    for (final p in params?.parameters ?? const <FormalParameter>[]) {
      final n = p.name?.lexeme;
      if (n != null) declare(n, -1);
    }
    if (body is BlockFunctionBody && !body.isAsynchronous && !body.isGenerator) {
      inFunction++;
      final block = body.block;
      ins(block.leftBracket.end, " __enter('$name'); try {");
      scopes.add([]);
      statementList(block.statements);
      scopes.removeLast();
      ins(block.rightBracket.offset, '} finally { __leave(); } ');
      inFunction--;
    } else {
      // corpo de expressão (=> ...) ou async: não instrumenta
      final saved = inFunction;
      inFunction = 0;
      body.accept(this);
      inFunction = saved;
    }
    scopes.removeLast();
  }

  @override
  void visitFunctionDeclaration(FunctionDeclaration node) {
    final fe = node.functionExpression;
    function(node.name.lexeme, fe.parameters, fe.body);
  }

  @override
  void visitMethodDeclaration(MethodDeclaration node) {
    function(node.name.lexeme, node.parameters, node.body);
  }

  @override
  void visitFunctionExpression(FunctionExpression node) {
    // closures soltas (ex.: (a, b) => a - b, ou (x) { ... })
    if (node.parent is FunctionDeclaration) return;
    function('λ', node.parameters, node.body);
  }

  @override
  void visitBlock(Block node) {
    scopes.add([]);
    statementList(node.statements);
    scopes.removeLast();
  }

  @override
  void visitReturnStatement(ReturnStatement node) {
    final e = node.expression;
    if (inFunction > 0 && e != null) {
      ins(e.offset, '__r(${lineOf(node)}, (');
      e.accept(this);
      ins(e.end, '))');
    } else {
      super.visitReturnStatement(node);
    }
  }

  @override
  void visitIfStatement(IfStatement node) {
    node.expression.accept(this);
    node.caseClause?.accept(this);
    single(node.thenStatement, node);
    single(node.elseStatement, node.elseStatement is IfStatement ? null : node.elseKeyword == null ? null : node);
  }

  @override
  void visitWhileStatement(WhileStatement node) {
    node.condition.accept(this);
    single(node.body, node);
  }

  @override
  void visitDoStatement(DoStatement node) {
    single(node.body);
    node.condition.accept(this);
  }

  @override
  void visitForStatement(ForStatement node) {
    scopes.add([]);
    final parts = node.forLoopParts;
    parts.accept(this);
    if (parts is ForPartsWithDeclarations) {
      for (final v in parts.variables.variables) {
        if (v.initializer != null) declare(v.name.lexeme, -1);
      }
    } else if (parts is ForEachPartsWithDeclaration) {
      declare(parts.loopVariable.name.lexeme, -1);
    }
    single(node.body, node);
    scopes.removeLast();
  }

  @override
  void visitSwitchCase(SwitchCase node) {
    statementList(node.statements);
  }

  @override
  void visitSwitchDefault(SwitchDefault node) {
    statementList(node.statements);
  }

  @override
  void visitSwitchPatternCase(SwitchPatternCase node) {
    statementList(node.statements);
  }

  @override
  void visitCatchClause(CatchClause node) {
    scopes.add([]);
    final e = node.exceptionParameter?.name.lexeme;
    if (e != null) declare(e, -1);
    final st = node.stackTraceParameter?.name.lexeme;
    if (st != null) declare(st, -1);
    node.body.accept(this);
    scopes.removeLast();
  }
}

void main() async {
  final code = await stdin.transform(utf8.decoder).join();
  final res = parseString(content: code, throwIfDiagnostics: false);
  final syntax = res.errors.where((e) => e.diagnosticCode.type.name == 'SYNTACTIC_ERROR').toList();
  if (syntax.isNotEmpty) {
    final msg = syntax.map((e) {
      final loc = res.lineInfo.getLocation(e.offset);
      return 'main.dart:${loc.lineNumber}:${loc.columnNumber}: Error: ${e.message}';
    }).join('\n');
    stdout.write(jsonEncode({'error': msg}));
    return;
  }
  final v = Instrumenter(res.lineInfo);
  v.scopes.add([]);
  res.unit.accept(v);
  v.edits.sort((a, b) => a.pos != b.pos ? b.pos - a.pos : b.order - a.order);
  var out = code;
  for (final e in v.edits) {
    out = out.substring(0, e.pos) + e.text + out.substring(e.pos);
  }
  stdout.write(jsonEncode({'code': out}));
}
