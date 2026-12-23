"use strict";
// ===========================================================================
// KQLX — 条件を Kintone に渡せるかの判定
// ===========================================================================
// 値を埋め込む前の AST にも、埋め込んだ後の AST にも使える。
// 埋め込んだ後に残るコンテキスト関数は「引数にフィールドを含むもの」だけなので、同じ規則で判定できる。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.pushableByShape = exports.LOCAL_REASON_MESSAGES = void 0;
exports.localReason = localReason;
exports.isPushable = isPushable;
exports.usesFieldArgs = usesFieldArgs;
exports.predicatesOf = predicatesOf;
exports.operandsOf = operandsOf;
exports.LOCAL_REASON_MESSAGES = {
    FIELD_TO_FIELD: "フィールド同士の比較は Kintone のクエリにできません",
    NO_FIELD: "両辺ともフィールドでない比較は Kintone のクエリにできません",
    FIELD_PATTERN: "like の右辺がフィールドの条件は Kintone のクエリにできません",
    FIELD_IN_FUNCTION_ARGS: "フィールドを引数に取る :関数 はレコードごとに計算するため、Kintone のクエリにできません",
    KQLX_OPERATOR: "@contains などの KQLX の演算子は Kintone のクエリにできません",
    TYPE_MISMATCH: "フィールドの型に合わない演算子・関数は Kintone がエラーにするため、Kintone のクエリにできません",
};
/** 条件1つが Kintone に渡せなければ理由を返す。渡せれば null */
function localReason(p) {
    switch (p.type) {
        case "Comparison": {
            const leftField = p.left.type === "FieldRef";
            const rightField = p.right.type === "FieldRef";
            if (leftField && rightField)
                return "FIELD_TO_FIELD";
            if (usesFieldArgs(p.left) || usesFieldArgs(p.right))
                return "FIELD_IN_FUNCTION_ARGS";
            if (!leftField && !rightField)
                return "NO_FIELD";
            return null; // 左辺が値で右辺がフィールドなら、埋め込むときに左右を入れ替える
        }
        case "InExpr":
            return p.values.some(usesFieldArgs) ? "FIELD_IN_FUNCTION_ARGS" : null;
        case "LikeExpr":
            if (p.pattern.type === "FieldRef")
                return "FIELD_PATTERN";
            return usesFieldArgs(p.pattern) ? "FIELD_IN_FUNCTION_ARGS" : null;
        case "ContainsExpr":
            return "KQLX_OPERATOR";
        case "IsExpr":
            return null;
    }
}
const pushableByShape = p => localReason(p) === null;
exports.pushableByShape = pushableByShape;
/** 条件全体が Kintone に渡せるか */
function isPushable(cond, test = exports.pushableByShape) {
    if (cond.type === "AndExpr" || cond.type === "OrExpr")
        return cond.operands.every(o => isPushable(o, test));
    return test(cond);
}
/** 引数にフィールドを含むコンテキスト関数か（入れ子も見る） */
function usesFieldArgs(operand) {
    return operand.type === "ContextFunctionCall" &&
        operand.args.some(a => a.type === "FieldRef" || usesFieldArgs(a));
}
/** 条件1つずつに分解する */
function predicatesOf(cond) {
    if (cond === null)
        return [];
    if (cond.type === "AndExpr" || cond.type === "OrExpr")
        return cond.operands.flatMap(predicatesOf);
    return [cond];
}
/** 条件・引数の中にある値を、入れ子も含めてすべて並べる */
function operandsOf(p) {
    const top = p.type === "Comparison" ? [p.left, p.right] :
        p.type === "InExpr" ? [p.field, ...p.values] :
            p.type === "LikeExpr" || p.type === "ContainsExpr" ? [p.field, p.pattern] :
                [p.field];
    const all = [];
    const walk = (o) => {
        all.push(o);
        if (o.type === "ContextFunctionCall")
            o.args.forEach(walk);
    };
    top.forEach(walk);
    return all;
}
//# sourceMappingURL=locality.js.map