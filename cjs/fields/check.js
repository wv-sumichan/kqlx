"use strict";
// ===========================================================================
// KQLX — フィールドの型と、条件の演算子・関数が合っているかを確かめる
// ===========================================================================
// 型の表（catalog.ts）と、利用する側が渡す「名前 → 型」から確かめる。
// diagnose（設定時）と filter / match / toPrefilter / toKintoneQuery（実行時）で同じ処理を使う。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolvePolicy = resolvePolicy;
exports.resolveCapabilities = resolveCapabilities;
exports.fieldKey = fieldKey;
exports.typeFromMap = typeFromMap;
exports.checkPredicate = checkPredicate;
exports.lookupFromMap = lookupFromMap;
const errors_ts_1 = require("../errors.js");
const catalog_ts_1 = require("./catalog.js");
const DEFAULT_POLICY = { unknownType: "text", typeMismatch: "error" };
/** オプションごとの使える値 */
const POLICY_VALUES = {
    unknownType: ["text", "infer"],
    typeMismatch: ["error", "allow"],
};
/**
 * オプションを確かめ、省略されたもの（undefined を含む）を既定値で埋める。
 * 素の JS（window.KQLX）から使うと型検査が働かず、書き間違いが黙って別の動きになるので、ここでエラーにする。
 */
function resolvePolicy(options) {
    for (const [name, value] of Object.entries(options)) {
        if (!Object.hasOwn(POLICY_VALUES, name)) {
            throw new errors_ts_1.KqlxError("INVALID_OPTION", `オプション ${name} はありません。使えるのは ${Object.keys(POLICY_VALUES).join(" と ")} です`);
        }
        const allowed = POLICY_VALUES[name];
        if (value !== undefined && !allowed.includes(value)) {
            const given = typeof value === "string" ? `"${value}"` : String(value);
            throw new errors_ts_1.KqlxError("INVALID_OPTION", `オプション ${name} に ${given} は使えません。使えるのは ${allowed.map(v => `"${v}"`).join(" か ")} です`);
        }
    }
    return Object.freeze({
        unknownType: options.unknownType ?? DEFAULT_POLICY.unknownType,
        typeMismatch: options.typeMismatch ?? DEFAULT_POLICY.typeMismatch,
    });
}
/**
 * 型の情報から、判定に使う決まりを決める。null なら確かめない（見た目で比べる）。
 * 表に無い型と型の無い値は、方針に従って文字列（1行）とみなすか、確かめない。
 */
function resolveCapabilities(info, policy) {
    // レコードごと・フィールドごとに呼ばれるので、同じ型の情報には同じ結果を返す
    let cache = resolved.get(policy);
    if (!cache)
        resolved.set(policy, cache = new Map());
    const key = `${info.type ?? "\0"}${info.subtable ? "|s" : ""}${info.related ? "|r" : ""}${info.format ? `|f${info.format}` : ""}${info.presetEntities ? "|e" : ""}`;
    let caps = cache.get(key);
    if (caps === undefined) {
        caps = resolveUncached(info, policy);
        cache.set(key, caps);
    }
    return caps;
}
const resolved = new WeakMap();
function resolveUncached(info, policy) {
    if (info.type !== null) {
        const known = (0, catalog_ts_1.capabilitiesOf)(info);
        if (known)
            return known;
    }
    if (policy.unknownType === "infer")
        return null;
    const text = (0, catalog_ts_1.capabilitiesOf)({ type: "SINGLE_LINE_TEXT", subtable: info.subtable, related: info.related });
    const what = info.type === null ? "型の無い値" : `型 ${info.type}`;
    return { ...text, label: `${what}。文字列（1行）とみなす` };
}
/** fields のキー。クエリに書く形のまま */
function fieldKey(ref) {
    return ref.relatedRecord === null ? ref.code : `${ref.relatedRecord}.${ref.code}`;
}
const RECORD_ID_TYPE = Object.freeze({ type: "__ID__" });
/** fields から型を引く。`$id` は渡されなくても分かる */
function typeFromMap(ref, fields) {
    if (ref.code === "$id" && ref.relatedRecord === null)
        return RECORD_ID_TYPE;
    const key = fieldKey(ref);
    return fields && Object.hasOwn(fields, key) ? fields[key] : undefined;
}
const FLIPPED = { "=": "=", "!=": "!=", "<": ">", ">": "<", "<=": ">=", ">=": "<=" };
/** 条件1つの演算子・関数が、フィールドの型に合っているかを確かめる */
function checkPredicate(p, lookup) {
    const problems = [];
    const span = p.span;
    const checkOperator = (field, op) => {
        const caps = lookup(field);
        if (caps && !caps.operators.includes(op) && !caps.extensionOperators.includes(op)) {
            problems.push({ code: "INVALID_OPERATOR", message: `${describe(field, caps)}には ${display(op)} を使えません`, span });
        }
        return caps;
    };
    const checkFunction = (field, caps, value) => {
        if (!caps || value.type !== "BuiltinFunctionCall" || caps.functions.includes(value.name))
            return;
        problems.push({ code: "INVALID_FUNCTION", message: `${describe(field, caps)}には ${value.name}() を使えません`, span: value.span ?? span });
    };
    switch (p.type) {
        case "Comparison": {
            // 左辺が値で右辺がフィールドなら、左右を入れ替えて確かめる（bind と同じ）
            const [field, op, value] = p.left.type === "FieldRef" ? [p.left, p.op, p.right] :
                p.right.type === "FieldRef" ? [p.right, FLIPPED[p.op], p.left] :
                    [null, p.op, p.right];
            if (field === null)
                break;
            if (value.type === "FieldRef") {
                // フィールド同士は、比べられる型かを先に確かめる（演算子より分かりやすいため）
                const [caps, other] = [lookup(field), lookup(value)];
                if (caps && other && !(0, catalog_ts_1.comparableKinds)(caps.kind, other.kind)) {
                    problems.push({
                        code: "TYPE_MISMATCH",
                        message: `${describe(field, caps)}と${describe(value, other)}は比べられません`,
                        span,
                    });
                    break;
                }
                checkOperator(field, op);
                checkOperator(value, FLIPPED[op]);
            }
            else {
                checkFunction(field, checkOperator(field, op), value);
            }
            break;
        }
        case "InExpr": {
            const caps = checkOperator(p.field, p.op);
            for (const v of p.values)
                checkFunction(p.field, caps, v);
            break;
        }
        case "LikeExpr":
        case "ContainsExpr":
        case "IsExpr":
            checkOperator(p.field, p.op);
            break;
    }
    return problems;
}
/** fields だけから決まりを引く（レコードを見ない。diagnose・toPrefilter・toKintoneQuery 用）。fields に無ければ確かめない */
function lookupFromMap(fields, policy) {
    return ref => {
        const info = typeFromMap(ref, fields);
        return info ? resolveCapabilities(info, policy) : null;
    };
}
function describe(field, caps) {
    return `フィールド ${fieldKey(field)}（${caps.label}）`;
}
function display(op) {
    return op === "is" ? "is empty" : op === "is not" ? "is not empty" : op;
}
//# sourceMappingURL=check.js.map