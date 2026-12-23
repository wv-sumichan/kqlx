"use strict";
// ===========================================================================
// KQLX — AST を文字列に戻す
// ===========================================================================
// 出力は空白・括弧を整えた形になる（元の書き方は保たない）。
// 括弧は and の中に or があるときだけ付ける。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.stringify = stringify;
exports.stringifyCondition = stringifyCondition;
const numbers_ts_1 = require("./numbers.js");
/**
 * AST をクエリ文字列に戻す。空白と括弧は整えた形になり、元の書き方は残らない。
 *
 * @param query {@link parse} で作ったか、手で組み立てた AST
 * @returns クエリ文字列
 *
 * @example
 * ```ts
 * stringify(parse("(在庫数<10)and(発注点>5)"));
 * // → "在庫数 < 10 and 発注点 > 5"
 * ```
 *
 * @category クエリの解析
 */
function stringify(query) {
    const parts = [];
    if (query.condition)
        parts.push(stringifyCondition(query.condition));
    if (query.orderBy.length > 0) {
        const items = query.orderBy.map(i => `${stringifyField(i.field)} ${i.direction}`);
        parts.push(`order by ${items.join(", ")}`);
    }
    if (query.limit !== null)
        parts.push(`limit ${query.limit}`);
    if (query.offset !== null)
        parts.push(`offset ${query.offset}`);
    return parts.join(" ");
}
function stringifyCondition(cond) {
    switch (cond.type) {
        case "OrExpr":
            return cond.operands.map(stringifyCondition).join(" or ");
        case "AndExpr":
            return cond.operands
                .map(o => (o.type === "OrExpr" ? `(${stringifyCondition(o)})` : stringifyCondition(o)))
                .join(" and ");
        case "Comparison":
            return `${stringifyOperand(cond.left)} ${cond.op} ${stringifyOperand(cond.right)}`;
        case "InExpr":
            return `${stringifyField(cond.field)} ${cond.op} (${cond.values.map(stringifyOperand).join(", ")})`;
        case "LikeExpr":
        case "ContainsExpr":
            return `${stringifyField(cond.field)} ${cond.op} ${stringifyOperand(cond.pattern)}`;
        case "IsExpr":
            return `${stringifyField(cond.field)} ${cond.op} empty`;
    }
}
function stringifyOperand(operand) {
    switch (operand.type) {
        case "FieldRef": return stringifyField(operand);
        case "StringLiteral": return quote(operand.value);
        case "NumberLiteral": return stringifyNumber(operand);
        case "BuiltinFunctionCall": return `${operand.name}(${operand.args.map(stringifyBuiltinArg).join(", ")})`;
        case "VariableRef": return operand.field === null ? `:${operand.name}` : `:${operand.name}.${operand.field}`;
        case "ContextFunctionCall": return `:${operand.name}(${operand.args.map(stringifyOperand).join(", ")})`;
    }
}
function stringifyField(ref) {
    return ref.relatedRecord === null ? ref.code : `${ref.relatedRecord}.${ref.code}`;
}
function stringifyBuiltinArg(arg) {
    return arg.type === "NumberLiteral" ? stringifyNumber(arg) : arg.value;
}
function stringifyNumber(literal) {
    return literal.text ?? (0, numbers_ts_1.numberToText)(literal.value);
}
/** 引用符で囲む。Kintone の文字列のエスケープは JSON と同じなので、改行などの制御文字も JSON の書き方にする */
function quote(value) {
    return JSON.stringify(value);
}
//# sourceMappingURL=stringify.js.map