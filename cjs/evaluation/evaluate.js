"use strict";
// ===========================================================================
// KQLX — 手元での判定
// ===========================================================================
// 値を埋め込んだ後（bind() の結果）の AST を、レコード1件ずつ判定する。
// フィールドの値は「候補の一覧」として読み（values.ts）、候補のどれかが満たせば真とする。
// 否定（!= / not in / not like / not @contains）は「どの候補も満たさない」とする。
//
// テーブル内のフィールドは行ごとに判定する（Kintone と同じ）。条件全体を満たす行が1つでもあれば真。
//   - `T_A in ("x") and T_B in (1)` は、同じ行で両方を満たす必要がある
//   - `T_A not in ("x")` は「x でない行がある」
//   - 行が1つも無いテーブルのフィールドを使う条件は、否定も含めて偽
//
// 比べ方はフィールドの型で決める。型はレコードの値（{ type, value }）、無ければコンテキストの fields から取る。
// 方針が typeMismatch: "error" なら、型に合わない演算子・関数をここでエラーにする。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.evaluateCondition = evaluateCondition;
exports.sortRecords = sortRecords;
const context_ts_1 = require("../context.js");
const errors_ts_1 = require("../errors.js");
const builtins_ts_1 = require("./builtins.js");
const compare_ts_1 = require("./compare.js");
const values_ts_1 = require("./values.js");
const check_ts_1 = require("../fields/check.js");
const locality_ts_1 = require("../analysis/locality.js");
const word_search_ts_1 = require("./word-search.js");
function evaluateCondition(cond, record, ctx, policy) {
    const lookup = capabilitiesInRecord(record, ctx, policy);
    if (policy.typeMismatch === "error") {
        for (const p of predicatesCached(cond)) {
            const problem = typeProblemOf(p, lookup);
            if (problem)
                throw new errors_ts_1.KqlxError(problem.code, problem.message, problem.span);
        }
    }
    const env = { record, ctx, lookup };
    return rowSelections(cond, record).some(rows => evaluateWithRows(cond, env, rows));
}
/**
 * 条件1つの型の問題（無ければ undefined）。
 * レコードの型はたいてい揃っているので、直前と同じ型の組み合わせなら前の結果を使う。
 */
function typeProblemOf(p, lookup) {
    let memo = lastChecks.get(p);
    if (!memo) {
        const refs = (0, locality_ts_1.operandsOf)(p).filter((o) => o.type === "FieldRef");
        memo = { refs, caps: null, problem: undefined };
        lastChecks.set(p, memo);
    }
    const caps = memo.refs.map(lookup);
    if (memo.caps && caps.every((c, i) => c === memo.caps[i]))
        return memo.problem;
    memo.caps = caps;
    memo.problem = (0, check_ts_1.checkPredicate)(p, lookup)[0];
    return memo.problem;
}
function predicatesCached(cond) {
    let list = predicateLists.get(cond);
    if (!list)
        predicateLists.set(cond, list = (0, locality_ts_1.predicatesOf)(cond));
    return list;
}
const predicateLists = new WeakMap();
const lastChecks = new WeakMap();
/**
 * レコード1件の中で、フィールドの決まり（型）を引く。null なら型が分からず、見た目で比べる。
 * 値に付いている型を優先し、無ければコンテキストの fields を使う。
 */
function capabilitiesInRecord(record, ctx, policy) {
    const cache = new Map();
    return ref => {
        if (cache.has(ref))
            return cache.get(ref);
        const fromMap = (0, check_ts_1.typeFromMap)(ref, ctx.fields);
        const inRecord = (0, values_ts_1.fieldTypeInRecord)(record, ref);
        let caps;
        if (inRecord === null) {
            caps = fromMap ? (0, check_ts_1.resolveCapabilities)(fromMap, policy) : null; // 値が無いので比べ方に影響しない
        }
        else if (inRecord.type === null) {
            caps = (0, check_ts_1.resolveCapabilities)(fromMap ? { subtable: inRecord.subtable, ...fromMap } : { type: null, subtable: inRecord.subtable }, policy);
        }
        else {
            const info = fromMap?.type === inRecord.type ? { ...fromMap, subtable: inRecord.subtable } : { type: inRecord.type, subtable: inRecord.subtable };
            caps = (0, check_ts_1.resolveCapabilities)(info, policy);
        }
        cache.set(ref, caps);
        return caps;
    };
}
function evaluateWithRows(cond, env, rows) {
    switch (cond.type) {
        case "AndExpr": return cond.operands.every(o => evaluateWithRows(o, env, rows));
        case "OrExpr": return cond.operands.some(o => evaluateWithRows(o, env, rows));
        default: return evaluatePredicate(cond, env, rows);
    }
}
/**
 * 条件が使うテーブルごとに1行ずつ選ぶ、すべての組み合わせ。
 * 行が無いテーブルは null（その行を使う条件は偽）として1通り数える。
 */
function rowSelections(cond, record) {
    const tables = new Map();
    for (const p of (0, locality_ts_1.predicatesOf)(cond)) {
        for (const o of (0, locality_ts_1.operandsOf)(p)) {
            if (o.type !== "FieldRef")
                continue;
            const at = (0, values_ts_1.locateField)(record, o);
            if (at.kind === "subtable")
                tables.set(at.table, at.rows);
        }
    }
    let selections = [new Map()];
    for (const [table, rows] of tables) {
        const choices = rows.length > 0 ? rows : [null];
        selections = selections.flatMap(sel => choices.map(row => new Map(sel).set(table, row)));
    }
    return selections;
}
/** 行の無いテーブルのフィールドを使っているか */
function usesMissingRow(p, record, rows) {
    return (0, locality_ts_1.operandsOf)(p).some(o => {
        if (o.type !== "FieldRef")
            return false;
        const at = (0, values_ts_1.locateField)(record, o);
        return at.kind === "subtable" && rows.get(at.table) === null;
    });
}
function evaluatePredicate(p, env, rows) {
    const { record } = env;
    if (usesMissingRow(p, record, rows))
        return false;
    const read = (o) => candidates(o, env, rows);
    switch (p.type) {
        case "Comparison": {
            const left = read(p.left);
            const right = read(p.right);
            if (left.includes(builtins_ts_1.IGNORED) || right.includes(builtins_ts_1.IGNORED))
                return true;
            const op = p.op === "!=" ? "=" : p.op;
            const kind = comparisonKind(p.left, p.right, env);
            const hit = anyPair(left, right, (l, r) => (0, compare_ts_1.compare)(op, l, r, kind));
            return p.op === "!=" ? !hit : hit;
        }
        case "InExpr": {
            const values = p.values.flatMap(read);
            if (values.includes(builtins_ts_1.IGNORED))
                return true; // 優先する組織が無いときは条件を無視する
            const kind = env.lookup(p.field)?.kind ?? null;
            const hit = anyPair(read(p.field), values, (c, v) => (0, compare_ts_1.compare)("=", c, v, kind));
            return p.op === "in" ? hit : !hit;
        }
        case "LikeExpr": {
            const patterns = read(p.pattern);
            const hit = anyPair((0, values_ts_1.readField)(record, p.field, rows), patterns, (c, pat) => textMatch(word_search_ts_1.matchesWordSearch, c, pat));
            return p.op === "like" ? hit : !hit;
        }
        case "ContainsExpr": {
            const patterns = read(p.pattern);
            const hit = anyPair((0, values_ts_1.readField)(record, p.field, rows), patterns, (c, pat) => textMatch(includesIgnoreCase, c, pat));
            return p.op === "@contains" ? hit : !hit;
        }
        case "IsExpr": {
            const empty = (0, values_ts_1.readField)(record, p.field, rows).every(compare_ts_1.isEmptyValue);
            return p.op === "is" ? empty : !empty;
        }
    }
}
function anyPair(as, bs, test) {
    return as.some(a => bs.some(b => test(a, b)));
}
/** 文字列どうしの判定。日付の関数の期間などは文字列でないので一致しない */
function textMatch(test, value, pattern) {
    if (typeof pattern === "object" && pattern !== null)
        return false;
    if (typeof value === "object" && value !== null)
        return false;
    return test(String(value ?? ""), String(pattern ?? ""));
}
/** @contains の判定。大文字小文字を区別しない部分一致（全角半角は区別する） */
function includesIgnoreCase(value, pattern) {
    return value.toLowerCase().includes(pattern.toLowerCase());
}
/** 比較の比べ方。フィールドの側の型で決める。フィールド同士で片方が文字列なら文字列として比べる */
function comparisonKind(left, right, env) {
    const l = left.type === "FieldRef" ? env.lookup(left)?.kind ?? null : undefined;
    const r = right.type === "FieldRef" ? env.lookup(right)?.kind ?? null : undefined;
    if (l === "text" || r === "text")
        return "text";
    return l ?? r ?? null;
}
/** 比較の片側を、候補の一覧にする */
function candidates(operand, env, rows) {
    const { record, ctx } = env;
    switch (operand.type) {
        case "FieldRef": {
            const values = (0, values_ts_1.readField)(record, operand, rows);
            // 型の無い値（{ A: "100" }）でも、数値の型なら数値として比べる
            if (env.lookup(operand)?.kind !== "number" || !values.some(v => typeof v === "string"))
                return values;
            return values.map(v => typeof v === "string" && (0, context_ts_1.isNumeric)(v) ? Number(v) : v);
        }
        case "StringLiteral":
        case "NumberLiteral":
            return [operand.value];
        case "BuiltinFunctionCall":
            return [(0, builtins_ts_1.evalBuiltin)(operand, ctx)];
        case "ContextFunctionCall": {
            const result = argValue(operand, record, ctx, rows);
            if (!Array.isArray(result))
                return [result];
            return result.length > 0 ? [...result] : [null]; // 空の配列は未選択とみなす
        }
        case "VariableRef":
            throw new errors_ts_1.KqlxError("INVALID_VALUE", ":変数 は評価の前に埋め込んでください（bind）", operand.span);
    }
}
/** コンテキスト関数に渡す引数。複数の値になるフィールドは配列で渡す */
function argValue(operand, record, ctx, rows) {
    switch (operand.type) {
        case "FieldRef": {
            const values = (0, values_ts_1.readField)(record, operand, rows);
            return values.length === 1 ? values[0] : values;
        }
        case "BuiltinFunctionCall":
            return (0, builtins_ts_1.builtinAsArg)(operand, ctx);
        case "ContextFunctionCall":
            return (0, context_ts_1.callContextFunction)(operand.name, (0, context_ts_1.lookupFunction)(operand.name, ctx, operand.span), operand.args.map(a => argValue(a, record, ctx, rows)), operand.span);
        case "VariableRef":
            throw new errors_ts_1.KqlxError("INVALID_VALUE", ":変数 は評価の前に埋め込んでください（bind）", operand.span);
        default:
            return operand.value;
    }
}
// ---------------------------------------------------------------------------
// 並び替え
// ---------------------------------------------------------------------------
const RECORD_ID = { type: "FieldRef", code: "$id", relatedRecord: null };
/**
 * order by に従って並び替える（元の配列は変えない）。
 * 値が同じものは、Kintone と同じく $id の降順にする（$id が無いレコードどうしは元の順）。
 * orderBy が空なら全体が $id の降順になる。これは order by を省いたときの Kintone の並び順。
 * 数値の型のフィールドは、型の無い値（{ A: "100" }）でも数値として並べる。
 */
function sortRecords(records, orderBy, ctx, policy) {
    const keyed = records.map(r => {
        const lookup = capabilitiesInRecord(r, ctx, policy);
        const keyOf = (field) => {
            const value = (0, values_ts_1.readField)(r, field)[0] ?? null;
            return lookup(field)?.kind === "number" && typeof value === "string" && (0, context_ts_1.isNumeric)(value) ? Number(value) : value;
        };
        return { r, keys: orderBy.map(item => keyOf(item.field)), id: keyOf(RECORD_ID) };
    });
    keyed.sort((a, b) => {
        for (const [i, item] of orderBy.entries()) {
            const c = (0, compare_ts_1.sortCompare)(a.keys[i], b.keys[i]);
            if (c !== 0)
                return item.direction === "asc" ? c : -c;
        }
        return (0, compare_ts_1.sortCompare)(b.id, a.id);
    });
    return keyed.map(k => k.r);
}
//# sourceMappingURL=evaluate.js.map