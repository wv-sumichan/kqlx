// ===========================================================================
// KQLX — 入力されたクエリの診断（プラグイン設定画面などで使う）
// ===========================================================================
import { checkArgCount, checkArgType } from "../context.js";
import { KqlxError } from "../errors.js";
import { checkPredicate, fieldKey, lookupFromMap, typeFromMap } from "../fields/check.js";
import { parse } from "../syntax/parser.js";
import { predicatesOf, operandsOf } from "./locality.js";
/**
 * クエリ文字列の問題点を一覧にする。例外は投げない。問題が無ければ空配列。
 *
 * 宣言を渡すと、`:変数`・コンテキスト関数の名前と、コンテキスト関数の引数の数・型（リテラルのもの）も確かめる。
 * 宣言の fields を渡すと、無いフィールドと、フィールドの型に合わない演算子・関数も確かめる。
 * 宣言を渡さなければ文法だけを確かめる。
 */
export function diagnoseQuery(src, declaration, policy) {
    let query;
    try {
        query = parse(src);
    }
    catch (e) {
        if (e instanceof KqlxError)
            return [{ code: e.code, severity: "error", message: e.message, span: e.span }];
        throw e;
    }
    if (!declaration)
        return [];
    return [
        ...checkNames(query, declaration),
        ...(declaration.fields ? checkFields(query, declaration.fields, policy) : []),
    ];
}
function checkFields(query, fields, policy) {
    const diagnostics = [];
    const predicates = predicatesOf(query.condition);
    // 無いフィールド。関連レコードのフィールドは、渡されていなければ確かめない（参照先のアプリの定義が要るため）
    const refs = [
        ...predicates.flatMap(operandsOf).filter((o) => o.type === "FieldRef"),
        ...query.orderBy.map(i => i.field),
    ];
    const reported = new Set();
    for (const ref of refs) {
        if (ref.relatedRecord !== null || typeFromMap(ref, fields) || reported.has(fieldKey(ref)))
            continue;
        reported.add(fieldKey(ref));
        diagnostics.push({ code: "UNKNOWN_FIELD", severity: "error", message: `フィールド ${ref.code} はありません`, span: ref.span });
    }
    const lookup = lookupFromMap(fields, policy);
    const severity = policy.typeMismatch === "error" ? "error" : "warning";
    for (const p of predicates) {
        for (const problem of checkPredicate(p, lookup))
            diagnostics.push({ ...problem, severity });
    }
    return diagnostics;
}
function checkNames(query, decl) {
    const variables = decl.variables ?? [];
    const functions = decl.functions ?? {};
    const diagnostics = [];
    for (const o of predicatesOf(query.condition).flatMap(operandsOf)) {
        if (o.type === "VariableRef" && !variables.includes(o.name)) {
            diagnostics.push({ code: "UNKNOWN_VARIABLE", severity: "error", message: `:${o.name} は使えない変数です`, span: o.span });
        }
        if (o.type !== "ContextFunctionCall")
            continue;
        if (!Object.hasOwn(functions, o.name)) {
            diagnostics.push({ code: "UNKNOWN_FUNCTION", severity: "error", message: `:${o.name}() は使えない関数です`, span: o.span });
            continue;
        }
        const fn = functions[o.name];
        const countProblem = checkArgCount(o.name, fn, o.args.length);
        if (countProblem) {
            diagnostics.push({ code: "INVALID_ARGUMENT", severity: "error", message: countProblem, span: o.span });
            continue;
        }
        o.args.forEach((arg, i) => {
            if (arg.type !== "StringLiteral" && arg.type !== "NumberLiteral")
                return; // 値は実行時に確かめる
            const typeProblem = checkArgType(o.name, fn.params[i], arg.value);
            if (typeProblem)
                diagnostics.push({ code: "INVALID_ARGUMENT", severity: "error", message: typeProblem, span: arg.span });
        });
    }
    return diagnostics;
}
//# sourceMappingURL=diagnose.js.map