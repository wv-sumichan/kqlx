"use strict";
// ===========================================================================
// KQLX — コンテキスト（:変数の値・コンテキスト関数）と宣言
// ===========================================================================
// 宣言（Declaration）… 名前と関数の定義。設定画面でも実行時でも使う
// コンテキスト（Context）… 実行時の値。宣言の中身に、変数の値や現在時刻などを足したもの
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineFunction = defineFunction;
exports.checkArgCount = checkArgCount;
exports.checkArgType = checkArgType;
exports.lookupFunction = lookupFunction;
exports.callContextFunction = callContextFunction;
exports.isNumeric = isNumeric;
const errors_ts_1 = require("./errors.js");
/**
 * クエリの中で `:名前(...)` と書いて使う関数を定義する。
 *
 * 引数の数と型は、設定時（{@link diagnose}）と実行時の両方で確かめられる。
 *
 * @param fn 引数の定義と処理
 * @returns 渡した定義そのもの
 * @throws {@link KqlxError} 省略できる引数の後ろに、省略できない引数があるとき（`INVALID_ARGUMENT`）
 *
 * @example
 * ```ts
 * const HALF = defineFunction({
 *   params: [{ name: "value", type: "number" }],
 *   impl: value => Number(value) / 2,
 * });
 *
 * // 引数にフィールドを書けるので、レコードごとの値で計算できる
 * match("在庫数 < :HALF(発注点)", { 在庫数: { type: "NUMBER", value: "3" }, 発注点: { type: "NUMBER", value: "10" } }, { functions: { HALF } });
 * // → true
 * ```
 *
 * @category コンテキスト
 */
function defineFunction(fn) {
    const firstOptional = fn.params.findIndex(p => p.optional);
    if (firstOptional >= 0 && fn.params.slice(firstOptional).some(p => !p.optional)) {
        throw new errors_ts_1.KqlxError("INVALID_ARGUMENT", "省略できる引数の後ろに、省略できない引数は置けません");
    }
    return fn;
}
// ---------------------------------------------------------------------------
// 引数の確認（diagnose と実行時で共通）
// ---------------------------------------------------------------------------
/** 引数の数が合わなければ説明を返す */
function checkArgCount(name, fn, count) {
    const max = fn.params.length;
    const min = fn.params.filter(p => !p.optional).length;
    if (count >= min && count <= max)
        return null;
    const expected = min === max ? `${min}個` : `${min}〜${max}個`;
    return `:${name}() の引数は${expected}です（${count}個あります）`;
}
/** 値の型が引数の定義に合わなければ説明を返す */
function checkArgType(name, param, value) {
    if (param.type === "any" || value === null || Array.isArray(value))
        return null;
    if (param.type === "number" && typeof value === "string" && !isNumeric(value)) {
        return `:${name}() の引数 ${param.name} には数値を指定してください`;
    }
    if (param.type === "string" && typeof value === "number") {
        return `:${name}() の引数 ${param.name} には文字列を指定してください`;
    }
    return null;
}
/** コンテキストからコンテキスト関数を探す */
function lookupFunction(name, ctx, span) {
    const fns = ctx.functions ?? {};
    if (!Object.hasOwn(fns, name)) {
        throw new errors_ts_1.KqlxError("UNKNOWN_FUNCTION", `:${name}() がコンテキストの functions にありません`, span);
    }
    return fns[name];
}
/** コンテキスト関数を呼ぶ。引数の数・型を確かめ、数値の引数は数値にして渡す */
function callContextFunction(name, fn, args, span) {
    const countProblem = checkArgCount(name, fn, args.length);
    if (countProblem)
        throw new errors_ts_1.KqlxError("INVALID_ARGUMENT", countProblem, span);
    const coerced = args.map((value, i) => {
        const param = fn.params[i];
        const problem = checkArgType(name, param, value);
        if (problem)
            throw new errors_ts_1.KqlxError("INVALID_ARGUMENT", problem, span);
        return param.type === "number" && typeof value === "string" ? Number(value) : value;
    });
    return fn.impl(...coerced);
}
function isNumeric(s) {
    return /^-?\d+(\.\d+)?$/.test(s.trim());
}
//# sourceMappingURL=context.js.map