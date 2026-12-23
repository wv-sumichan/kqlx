"use strict";
// ===========================================================================
// KQLX — :変数・コンテキスト関数の値を埋め込む
// ===========================================================================
// `:` の値はレコードによらずクエリ1回につき1回だけ決まるので、評価の前に値へ置き換える。
//   - `:変数` … コンテキストの値を読んで文字列・数値にする
//   - 引数が値だけの `:関数` … その場で呼んで結果を埋め込む
//   - 引数にフィールドを含む `:関数` … レコードごとに計算するので残す（引数の :変数 だけ埋め込む）
// あわせて、左辺が値で右辺がフィールドの比較（`"5" < A`）を `A > "5"` に入れ替える。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.bind = bind;
const context_ts_1 = require("../context.js");
const errors_ts_1 = require("../errors.js");
const locality_ts_1 = require("../analysis/locality.js");
const builtins_ts_1 = require("../evaluation/builtins.js");
const values_ts_1 = require("../evaluation/values.js");
const numbers_ts_1 = require("../syntax/numbers.js");
function bind(query, ctx) {
    return { ...query, condition: query.condition && bindCondition(query.condition, ctx) };
}
function bindCondition(cond, ctx) {
    if (cond.type === "AndExpr" || cond.type === "OrExpr") {
        return { ...cond, operands: cond.operands.map(o => bindCondition(o, ctx)) };
    }
    return bindPredicate(cond, ctx);
}
function bindPredicate(p, ctx) {
    switch (p.type) {
        case "Comparison":
            return flipIfValueOnLeft({
                ...p,
                left: bindSingle(p.left, ctx),
                right: bindSingle(p.right, ctx),
            });
        case "InExpr":
            return { ...p, values: p.values.flatMap(v => bindOperand(v, ctx)) };
        case "LikeExpr":
        case "ContainsExpr":
            return { ...p, pattern: bindLikePattern(p.pattern, ctx) };
        case "IsExpr":
            return p;
    }
}
const FLIPPED = { "=": "=", "!=": "!=", "<": ">", ">": "<", "<=": ">=", ">=": "<=" };
function flipIfValueOnLeft(c) {
    if (c.left.type === "FieldRef" || c.right.type !== "FieldRef" || (0, locality_ts_1.usesFieldArgs)(c.left))
        return c;
    return { ...c, left: c.right, op: FLIPPED[c.op], right: c.left };
}
function bindLikePattern(pattern, ctx) {
    const bound = bindSingle(pattern, ctx);
    if (bound.type === "NumberLiteral")
        return { type: "StringLiteral", value: bound.text ?? (0, numbers_ts_1.numberToText)(bound.value), span: bound.span };
    if (bound.type === "StringLiteral" || bound.type === "FieldRef" || bound.type === "ContextFunctionCall")
        return bound;
    throw new errors_ts_1.KqlxError("INVALID_VALUE", "like / @contains の右辺は文字列になる値にしてください", pattern.span);
}
// ---------------------------------------------------------------------------
// 値の埋め込み
// ---------------------------------------------------------------------------
/** 値を埋め込む。配列の値（チェックボックスなど）は複数のリテラルになる */
function bindOperand(operand, ctx) {
    switch (operand.type) {
        case "VariableRef":
            return toLiterals(resolveVariable(operand, ctx), operand.span);
        case "ContextFunctionCall":
            if ((0, locality_ts_1.usesFieldArgs)(operand))
                return [bindArgsOnly(operand, ctx)];
            return toLiterals(evalStatic(operand, ctx), operand.span);
        default:
            return [operand];
    }
}
/** 値が1つにならなければならない場所（比較・like）用 */
function bindSingle(operand, ctx) {
    const bound = bindOperand(operand, ctx);
    if (bound.length !== 1) {
        throw new errors_ts_1.KqlxError("INVALID_VALUE", "複数の値になる :変数・:関数 は in の中でしか使えません", operand.span);
    }
    return bound[0];
}
/** 引数にフィールドを含むコンテキスト関数。関数は残し、引数の :変数 などだけ埋め込む */
function bindArgsOnly(call, ctx) {
    const fn = (0, context_ts_1.lookupFunction)(call.name, ctx, call.span);
    const countProblem = (0, context_ts_1.checkArgCount)(call.name, fn, call.args.length);
    if (countProblem)
        throw new errors_ts_1.KqlxError("INVALID_ARGUMENT", countProblem, call.span);
    return { ...call, args: call.args.map(a => bindSingle(a, ctx)) };
}
/** レコードによらない値を計算する（:変数・値だけの :関数・Kintone の関数・リテラル） */
function evalStatic(operand, ctx) {
    switch (operand.type) {
        case "StringLiteral":
        case "NumberLiteral":
            return operand.value;
        case "BuiltinFunctionCall":
            return (0, builtins_ts_1.builtinAsArg)(operand, ctx);
        case "VariableRef":
            return resolveVariable(operand, ctx);
        case "ContextFunctionCall":
            return (0, context_ts_1.callContextFunction)(operand.name, (0, context_ts_1.lookupFunction)(operand.name, ctx, operand.span), operand.args.map(a => evalStatic(a, ctx)), operand.span);
        case "FieldRef":
            throw new errors_ts_1.KqlxError("INVALID_VALUE", "ここにフィールドは書けません", operand.span);
    }
}
function resolveVariable(ref, ctx) {
    const vars = ctx.variables ?? {};
    if (!Object.hasOwn(vars, ref.name)) {
        throw new errors_ts_1.KqlxError("UNKNOWN_VARIABLE", `:${ref.name} がコンテキストの variables にありません`, ref.span);
    }
    const value = vars[ref.name];
    try {
        if (ref.field === null)
            return exactValue(value);
        if (value === null || typeof value !== "object" || Array.isArray(value)) {
            throw new errors_ts_1.KqlxError("INVALID_VALUE", `:${ref.name} はオブジェクトでないので .${ref.field} を読めません`, ref.span);
        }
        if (!Object.hasOwn(value, ref.field)) {
            throw new errors_ts_1.KqlxError("INVALID_VALUE", `:${ref.name} にフィールド ${ref.field} がありません`, ref.span);
        }
        return exactValue(value[ref.field]);
    }
    catch (e) {
        if (e instanceof errors_ts_1.KqlxError && e.span === undefined)
            throw new errors_ts_1.KqlxError(e.code, e.message, ref.span);
        throw e;
    }
}
/** 数値にすると桁が落ちる値は、元の文字列のまま使う（Kintone は数値を文字列で書いても受け付ける） */
function exactValue(raw) {
    const value = (0, values_ts_1.normalizeFieldValue)(raw);
    const text = raw !== null && typeof raw === "object" ? raw.value : raw;
    return typeof value === "number" && typeof text === "string" && (0, numbers_ts_1.losesPrecision)(text) ? text : value;
}
/** 値をリテラルにする。空の値（未選択の空配列を含む）は "" にする（Kintone では空を "" で表す） */
function toLiterals(value, span) {
    const items = !Array.isArray(value) ? [value] : value.length > 0 ? value : [null];
    return items.map(v => {
        if (typeof v === "number" && Number.isFinite(v))
            return { type: "NumberLiteral", value: v, span };
        if (typeof v === "string" || v === null)
            return { type: "StringLiteral", value: v ?? "", span };
        throw new errors_ts_1.KqlxError("INVALID_VALUE", `クエリに埋め込めない値です: ${typeof v === "number" ? v : JSON.stringify(v)}`, span);
    });
}
//# sourceMappingURL=bind.js.map