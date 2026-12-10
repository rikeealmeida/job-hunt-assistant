// Host de execução C# do app Estudos.
// Protocolo: uma requisição JSON por linha no stdin, uma resposta JSON por linha no stdout.
// Fica vivo entre execuções para evitar o custo de startup do dotnet.
using System.Diagnostics;
using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;

var protocolOut = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true };
var stdin = new StreamReader(Console.OpenStandardInput());
var compiler = new Compiler();
protocolOut.WriteLine("{\"ready\":true}");

string? line;
while ((line = stdin.ReadLine()) != null)
{
    if (string.IsNullOrWhiteSpace(line)) continue;
    JsonObject resp;
    try
    {
        var req = JsonNode.Parse(line)!.AsObject();
        var mode = (string?)req["mode"] ?? "run";
        resp = mode switch
        {
            "run" => Runner.Run(compiler, req),
            "trace" => Tracer.Trace(compiler, req),
            "ping" => new JsonObject { ["status"] = "ok" },
            _ => new JsonObject { ["status"] = "error", ["stderr"] = $"modo desconhecido: {mode}" },
        };
    }
    catch (Exception e)
    {
        resp = new JsonObject { ["status"] = "error", ["stderr"] = e.ToString() };
    }
    protocolOut.WriteLine(resp.ToJsonString());
}

public sealed class Compiler
{
    public const string UserFile = "Solution.cs";
    static readonly string Usings = string.Join("\n", new[]
    {
        "System", "System.Collections.Generic", "System.Linq", "System.Text", "System.Numerics",
    }.Select(u => $"global using {u};"));

    readonly List<MetadataReference> refs;
    readonly CSharpParseOptions parse = new(LanguageVersion.Latest);

    public Compiler()
    {
        var tpa = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator);
        refs = tpa.Where(p => !p.Contains("Microsoft.CodeAnalysis")).Select(p => (MetadataReference)MetadataReference.CreateFromFile(p)).ToList();
    }

    public SyntaxTree ParseUser(string code) => CSharpSyntaxTree.ParseText(code, parse, path: UserFile);

    public SemanticModel Model(SyntaxTree user)
    {
        var comp = CSharpCompilation.Create("model", new[] { user, CSharpSyntaxTree.ParseText(Usings, parse, path: "Usings.cs") }, refs,
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, nullableContextOptions: NullableContextOptions.Enable));
        return comp.GetSemanticModel(user);
    }

    /// Compila e carrega num contexto coletável. Retorna (assembly, contexto, erros formatados).
    public (Assembly? asm, AssemblyLoadContext? ctx, string errors) Build(SyntaxTree user, params SyntaxTree[] extra)
    {
        var trees = new List<SyntaxTree> { user, CSharpSyntaxTree.ParseText(Usings, parse, path: "Usings.cs") };
        trees.AddRange(extra);
        var comp = CSharpCompilation.Create("user_" + Guid.NewGuid().ToString("N"), trees, refs,
            new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, optimizationLevel: OptimizationLevel.Release,
                nullableContextOptions: NullableContextOptions.Enable, allowUnsafe: false));
        using var ms = new MemoryStream();
        var res = comp.Emit(ms);
        if (!res.Success)
        {
            var errs = res.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error)
                .Select(d =>
                {
                    var pos = d.Location.GetLineSpan();
                    var where = pos.Path == UserFile || pos.Path == "" ? $"{UserFile}({pos.StartLinePosition.Line + 1},{pos.StartLinePosition.Character + 1})" : "(harness)";
                    return $"{where}: error {d.Id}: {d.GetMessage()}";
                });
            return (null, null, string.Join("\n", errs));
        }
        ms.Position = 0;
        var ctx = new AssemblyLoadContext(null, isCollectible: true);
        return (ctx.LoadFromStream(ms), ctx, "");
    }
}

public static class Runner
{
    static readonly JsonSerializerOptions Json = new() { IncludeFields = true };

    public static MethodInfo? FindMethod(Assembly asm, string name)
    {
        var type = asm.GetTypes().FirstOrDefault(t => t.Name == "Solution");
        return type?.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static)
            .FirstOrDefault(m => m.Name == name);
    }

    public static object?[] ConvertArgs(MethodInfo m, JsonArray args)
    {
        var ps = m.GetParameters();
        var res = new object?[ps.Length];
        for (int i = 0; i < ps.Length; i++)
        {
            var node = i < args.Count ? args[i] : null;
            res[i] = node is null ? null : JsonSerializer.Deserialize(node.ToJsonString(), ps[i].ParameterType, Json);
        }
        return res;
    }

    public static JsonNode? ToJson(object? v) => v is null ? null : JsonNode.Parse(JsonSerializer.Serialize(v, v.GetType(), Json));

    public static string Unwrap(Exception e)
    {
        while (e is TargetInvocationException { InnerException: not null } t) e = t.InnerException;
        return $"{e.GetType().Name}: {e.Message}";
    }

    public static JsonObject Run(Compiler c, JsonObject req)
    {
        var code = (string)req["code"]!;
        var method = (string)req["method"]!;
        var cases = req["cases"]!.AsArray();
        var (asm, ctx, errors) = c.Build(c.ParseUser(code));
        if (asm is null) return new JsonObject { ["status"] = "compile_error", ["stderr"] = errors };
        try
        {
            var m = FindMethod(asm, method);
            if (m is null)
                return new JsonObject { ["status"] = "missing", ["stderr"] = $"Método \"{method}\" não encontrado na classe Solution. Mantenha o nome e a assinatura." };
            var outBuf = new StringWriter();
            var oldOut = Console.Out;
            Console.SetOut(outBuf);
            var results = new JsonArray();
            try
            {
                foreach (var cs in cases)
                {
                    var sw = Stopwatch.StartNew();
                    try
                    {
                        var args = ConvertArgs(m, cs!.AsArray());
                        var inst = m.IsStatic ? null : Activator.CreateInstance(m.DeclaringType!);
                        var r = m.Invoke(inst, args);
                        results.Add(new JsonObject { ["ok"] = true, ["actual"] = ToJson(r), ["ms"] = sw.Elapsed.TotalMilliseconds });
                    }
                    catch (Exception e)
                    {
                        results.Add(new JsonObject { ["ok"] = false, ["error"] = Unwrap(e), ["ms"] = sw.Elapsed.TotalMilliseconds });
                    }
                }
            }
            finally { Console.Out.Flush(); Console.SetOut(oldOut); }
            var o = outBuf.ToString();
            return new JsonObject { ["status"] = "ok", ["cases"] = results, ["stdout"] = o.Length > 200_000 ? o[..200_000] : o };
        }
        finally { ctx!.Unload(); }
    }
}

public static class Tracer
{
    public const string RuntimeSource = """
using System.Collections;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;

public sealed class __TraceLimit : Exception { }

public static class __T
{
    public const int Max = 2000, Items = 200, Depth = 4;
    public static readonly List<JsonObject> Steps = new();
    public static readonly List<string> Stack = new();

    public static void Reset() { Steps.Clear(); Stack.Clear(); }
    public static void Enter(string name) => Stack.Add(name);
    public static void Leave() { if (Stack.Count > 0) Stack.RemoveAt(Stack.Count - 1); }

    static JsonArray StackJson() { var a = new JsonArray(); foreach (var s in Stack) a.Add(s); return a; }

    public static void Line(int line, object?[] kv)
    {
        if (Steps.Count >= Max) throw new __TraceLimit();
        var vars = new JsonObject();
        for (int i = 0; i + 1 < kv.Length; i += 2)
        {
            try { vars[(string)kv[i]!] = Snap(kv[i + 1], 0); } catch { }
        }
        Steps.Add(new JsonObject { ["line"] = line, ["kind"] = "line", ["stack"] = StackJson(), ["vars"] = vars });
    }

    public static T Ret<T>(int line, T v)
    {
        if (Stack.Count > 0 && Steps.Count < Max)
            Steps.Add(new JsonObject { ["line"] = line, ["kind"] = "return", ["stack"] = StackJson(), ["vars"] = new JsonObject(), ["ret"] = Snap(v, 0) });
        return v;
    }

    static JsonNode Text(string t) => new JsonObject { ["$t"] = "text", ["text"] = t };

    public static JsonNode? Snap(object? v, int d)
    {
        switch (v)
        {
            case null: return null;
            case bool b: return JsonValue.Create(b);
            case string s: return JsonValue.Create(s);
            case char c: return JsonValue.Create(c.ToString());
            case int or long or short or byte or sbyte or uint or ushort or ulong: return JsonValue.Create(Convert.ToInt64(v));
            case double x: return double.IsFinite(x) ? JsonValue.Create(x) : Text(x.ToString());
            case float f: return float.IsFinite(f) ? JsonValue.Create((double)f) : Text(f.ToString());
            case decimal m: return JsonValue.Create(m);
            case System.Text.StringBuilder sb: return JsonValue.Create(sb.ToString());
            case System.Numerics.BigInteger bi: return Text(bi.ToString());
        }
        if (d >= Depth) return Text("…");
        var type = v.GetType();
        if (v is ITuple tup && type.IsValueType)
        {
            var a = new JsonArray();
            for (int i = 0; i < tup.Length; i++) a.Add(Snap(tup[i], d + 1));
            return a;
        }
        if (type.Name.StartsWith("PriorityQueue"))
        {
            var items = type.GetProperty("UnorderedItems")?.GetValue(v) as IEnumerable;
            return items is null ? Text(type.Name) : Seq(items, d);
        }
        if (v is IDictionary dict)
        {
            var e = new JsonArray(); int n = 0;
            foreach (DictionaryEntry kv in dict) { if (n++ >= Items) break; e.Add(new JsonArray(Snap(kv.Key, d + 1), Snap(kv.Value, d + 1))); }
            var o = new JsonObject { ["$t"] = "map", ["entries"] = e };
            if (dict.Count > Items) o["more"] = dict.Count - Items;
            return o;
        }
        if (type.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ISet<>)))
        {
            var arr = new JsonArray(); int n = 0, total = 0;
            foreach (var x in (IEnumerable)v) { total++; if (n++ < Items) arr.Add(Snap(x, d + 1)); }
            var o = new JsonObject { ["$t"] = "set", ["items"] = arr };
            if (total > Items) o["more"] = total - Items;
            return o;
        }
        if (v is IEnumerable en) return Seq(en, d);
        var fields = new JsonObject(); int k = 0;
        foreach (var f in type.GetFields(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance))
        {
            if (k++ >= 30 || f.Name.Contains('<')) continue;
            fields[f.Name] = Snap(f.GetValue(v), d + 1);
        }
        foreach (var p in type.GetProperties(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance))
        {
            if (k++ >= 30 || p.GetIndexParameters().Length > 0) continue;
            try { fields[p.Name] = Snap(p.GetValue(v), d + 1); } catch { }
        }
        return new JsonObject { ["$t"] = "obj", ["name"] = type.Name, ["fields"] = fields };
    }

    static JsonArray Seq(IEnumerable en, int d)
    {
        var a = new JsonArray(); int n = 0;
        foreach (var x in en) { if (n++ >= Items) continue; a.Add(Snap(x, d + 1)); }
        if (n > Items) a.Add(new JsonObject { ["$t"] = "more", ["n"] = n - Items });
        return a;
    }
}
""";

    public static JsonObject Trace(Compiler c, JsonObject req)
    {
        var code = (string)req["code"]!;
        var method = (string)req["method"]!;
        var args = req["args"]!.AsArray();
        var tree = c.ParseUser(code);
        // 1) o código original precisa compilar (erros apontam para as linhas dele)
        var (asm0, ctx0, errors0) = c.Build(tree);
        if (asm0 is null) return new JsonObject { ["status"] = "compile_error", ["error"] = errors0, ["steps"] = new JsonArray() };
        ctx0!.Unload();
        // 2) instrumenta usando o modelo semântico do original
        var runtime = CSharpSyntaxTree.ParseText(RuntimeSource, new CSharpParseOptions(LanguageVersion.Latest), path: "Trace.cs");
        var model = c.Model(tree);
        var rewritten = new Instrumenter(model, tree).Visit(tree.GetRoot());
        var instTree = tree.WithRootAndOptions(rewritten, tree.Options);
        var (asm, ctx, errors) = c.Build(instTree, runtime);
        if (asm is null) return new JsonObject { ["status"] = "runtime_error", ["error"] = "Não consegui instrumentar este código para o visualizador:\n" + errors, ["steps"] = new JsonArray() };
        try
        {
            var m = Runner.FindMethod(asm, method);
            if (m is null) return new JsonObject { ["status"] = "compile_error", ["error"] = $"Método \"{method}\" não encontrado na classe Solution.", ["steps"] = new JsonArray() };
            var T = asm.GetType("__T")!;
            T.GetMethod("Reset")!.Invoke(null, null);
            var outBuf = new StringWriter();
            var oldOut = Console.Out;
            Console.SetOut(outBuf);
            var res = new JsonObject { ["status"] = "ok", ["truncated"] = false };
            try
            {
                var inst = m.IsStatic ? null : Activator.CreateInstance(m.DeclaringType!);
                var r = m.Invoke(inst, Runner.ConvertArgs(m, args));
                res["returned"] = (JsonNode?)T.GetMethod("Snap")!.Invoke(null, new object?[] { r, 0 });
            }
            catch (Exception e)
            {
                var inner = e;
                while (inner is TargetInvocationException { InnerException: not null } t) inner = t.InnerException;
                if (inner.GetType().Name == "__TraceLimit") res["truncated"] = true;
                else { res["status"] = "runtime_error"; res["error"] = $"{inner.GetType().Name}: {inner.Message}"; }
            }
            finally { Console.Out.Flush(); Console.SetOut(oldOut); }
            var steps = new JsonArray();
            foreach (var st in (System.Collections.IEnumerable)T.GetField("Steps")!.GetValue(null)!) steps.Add(((JsonObject)st).DeepClone());
            res["steps"] = steps;
            res["stdout"] = outBuf.ToString();
            return res;
        }
        finally { ctx!.Unload(); }
    }
}

/// Insere __T.Line(...) antes de cada statement dentro de métodos/funções locais/lambdas com bloco,
/// __T.Enter/Leave em volta do corpo e __T.Ret(...) em cada return.
public sealed class Instrumenter : Microsoft.CodeAnalysis.CSharp.CSharpSyntaxRewriter
{
    readonly SemanticModel model;
    readonly SyntaxTree tree;
    int fnDepth;
    public Instrumenter(SemanticModel model, SyntaxTree tree) { this.model = model; this.tree = tree; }

    int LineOf(SyntaxNode n) => n.GetLocation().GetLineSpan().StartLinePosition.Line + 1;

    Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax TraceStmt(Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax s)
    {
        var assigned = new HashSet<ISymbol>(SymbolEqualityComparer.Default);
        try
        {
            var flow = model.AnalyzeDataFlow(s);
            if (flow is { Succeeded: true }) foreach (var x in flow.DefinitelyAssignedOnEntry) assigned.Add(x);
        }
        catch { }
        var names = new List<string>();
        foreach (var sym in model.LookupSymbols(s.SpanStart))
        {
            ITypeSymbol? t = sym switch { ILocalSymbol l => l.Type, IParameterSymbol p => p.Type, _ => null };
            if (t is null || t.IsRefLikeType || t.TypeKind == TypeKind.Pointer || sym.Name.StartsWith("__")) continue;
            if (sym is IParameterSymbol ps && ps.RefKind == RefKind.Out && !assigned.Contains(sym)) continue;
            if (sym is ILocalSymbol && !assigned.Contains(sym)) continue;
            if (sym is ILocalSymbol ls && ls.IsConst) continue;
            // só variáveis do método atual (não captura de lambdas externas com nomes repetidos)
            names.Add(sym.Name);
        }
        names = names.Distinct().ToList();
        var kv = string.Join(", ", names.Select(n => $"\"{n}\", (object?){n}"));
        return SyntaxFactory.ParseStatement($"__T.Line({LineOf(s)}, new object?[] {{ {kv} }});");
    }

    static bool Skip(Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax s) =>
        s is Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax or Microsoft.CodeAnalysis.CSharp.Syntax.LocalFunctionStatementSyntax or Microsoft.CodeAnalysis.CSharp.Syntax.EmptyStatementSyntax;

    public override SyntaxNode? VisitBlock(Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax node)
    {
        if (fnDepth == 0) return base.VisitBlock(node);
        var list = new List<Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax>();
        foreach (var s in node.Statements)
        {
            if (!Skip(s)) list.Add(TraceStmt(s));
            list.Add((Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax)Visit(s)!);
        }
        return node.WithStatements(SyntaxFactory.List(list));
    }

    Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax Embedded(Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax s)
    {
        var parent = s.Parent is Microsoft.CodeAnalysis.CSharp.Syntax.ElseClauseSyntax e ? e : s.Parent;
        var sameLine = parent != null && s is not Microsoft.CodeAnalysis.CSharp.Syntax.IfStatementSyntax && LineOf(parent) == LineOf(s);
        if (s is Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax || fnDepth == 0 || Skip(s) || sameLine) return (Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax)Visit(s)!;
        return SyntaxFactory.Block(TraceStmt(s), (Microsoft.CodeAnalysis.CSharp.Syntax.StatementSyntax)Visit(s)!);
    }

    public override SyntaxNode? VisitIfStatement(Microsoft.CodeAnalysis.CSharp.Syntax.IfStatementSyntax node)
    {
        var r = node.WithCondition((Microsoft.CodeAnalysis.CSharp.Syntax.ExpressionSyntax)Visit(node.Condition)!).WithStatement(Embedded(node.Statement));
        if (node.Else != null) r = r.WithElse(node.Else.WithStatement(Embedded(node.Else.Statement)));
        return r;
    }
    public override SyntaxNode? VisitWhileStatement(Microsoft.CodeAnalysis.CSharp.Syntax.WhileStatementSyntax node) =>
        node.WithCondition((Microsoft.CodeAnalysis.CSharp.Syntax.ExpressionSyntax)Visit(node.Condition)!).WithStatement(Embedded(node.Statement));
    public override SyntaxNode? VisitDoStatement(Microsoft.CodeAnalysis.CSharp.Syntax.DoStatementSyntax node) =>
        node.WithCondition((Microsoft.CodeAnalysis.CSharp.Syntax.ExpressionSyntax)Visit(node.Condition)!).WithStatement(Embedded(node.Statement));
    public override SyntaxNode? VisitForStatement(Microsoft.CodeAnalysis.CSharp.Syntax.ForStatementSyntax node)
    {
        var v = (Microsoft.CodeAnalysis.CSharp.Syntax.ForStatementSyntax)base.VisitForStatement(node)!;
        return v.WithStatement(Embedded(node.Statement));
    }
    public override SyntaxNode? VisitForEachStatement(Microsoft.CodeAnalysis.CSharp.Syntax.ForEachStatementSyntax node) =>
        node.WithExpression((Microsoft.CodeAnalysis.CSharp.Syntax.ExpressionSyntax)Visit(node.Expression)!).WithStatement(Embedded(node.Statement));

    public override SyntaxNode? VisitReturnStatement(Microsoft.CodeAnalysis.CSharp.Syntax.ReturnStatementSyntax node)
    {
        if (node.Expression is null || fnDepth == 0) return base.VisitReturnStatement(node);
        var inner = (Microsoft.CodeAnalysis.CSharp.Syntax.ExpressionSyntax)Visit(node.Expression)!;
        // tipo do retorno: usa o tipo convertido para não mudar a inferência (ex.: new[] {…}, null)
        var ti = model.GetTypeInfo(node.Expression);
        var t = ti.ConvertedType ?? ti.Type;
        var typeArg = t is null || t is IErrorTypeSymbol || t.IsAnonymousType ? "" : $"<{t.ToDisplayString(SymbolDisplayFormat.FullyQualifiedFormat)}>";
        var call = SyntaxFactory.ParseExpression($"__T.Ret{typeArg}({LineOf(node)}, default!)");
        var inv = (Microsoft.CodeAnalysis.CSharp.Syntax.InvocationExpressionSyntax)call;
        var newArgs = inv.ArgumentList.Arguments.Replace(inv.ArgumentList.Arguments[1], SyntaxFactory.Argument(SyntaxFactory.ParenthesizedExpression(inner)));
        return node.WithExpression(inv.WithArgumentList(inv.ArgumentList.WithArguments(newArgs)));
    }

    Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax WrapBody(string name, Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax original)
    {
        fnDepth++;
        var body = (Microsoft.CodeAnalysis.CSharp.Syntax.BlockSyntax)VisitBlock(original)!;
        fnDepth--;
        var tryStmt = SyntaxFactory.TryStatement(body, default, SyntaxFactory.FinallyClause(SyntaxFactory.Block(SyntaxFactory.ParseStatement("__T.Leave();"))));
        return SyntaxFactory.Block(SyntaxFactory.ParseStatement($"__T.Enter(\"{name}\");"), tryStmt);
    }

    public override SyntaxNode? VisitMethodDeclaration(Microsoft.CodeAnalysis.CSharp.Syntax.MethodDeclarationSyntax node)
    {
        if (node.Body is null) return node;
        return node.WithBody(WrapBody(node.Identifier.Text, node.Body));
    }
    public override SyntaxNode? VisitConstructorDeclaration(Microsoft.CodeAnalysis.CSharp.Syntax.ConstructorDeclarationSyntax node) => node;
    public override SyntaxNode? VisitLocalFunctionStatement(Microsoft.CodeAnalysis.CSharp.Syntax.LocalFunctionStatementSyntax node)
    {
        if (node.Body is null) return node;
        return node.WithBody(WrapBody(node.Identifier.Text, node.Body));
    }
    public override SyntaxNode? VisitParenthesizedLambdaExpression(Microsoft.CodeAnalysis.CSharp.Syntax.ParenthesizedLambdaExpressionSyntax node)
    {
        if (node.Block is null) return node; // lambdas de expressão (comparadores etc.) não são instrumentadas
        return node.WithBlock(WrapBody("λ", node.Block));
    }
    public override SyntaxNode? VisitSimpleLambdaExpression(Microsoft.CodeAnalysis.CSharp.Syntax.SimpleLambdaExpressionSyntax node)
    {
        if (node.Block is null) return node;
        return node.WithBlock(WrapBody("λ", node.Block));
    }
}
