// ===========================================================================
// KQLX — クエリの分析（Kintone に渡せるか・何を参照しているか）
// ===========================================================================
import { toQuery } from "../syntax/parser.js";
import { localReason, predicatesOf, operandsOf, LOCAL_REASON_MESSAGES } from "./locality.js";
/**
 * クエリが Kintone に渡せるかを判定する。
 * extraReason は、AST の形だけでは決まらない理由（フィールドの型に合わない演算子など）を足すときに渡す。
 */
export function analyzeQuery(query, extraReason = () => null) {
    const predicates = predicatesOf(query.condition);
    const operands = predicates.flatMap(operandsOf);
    const localParts = predicates.flatMap(p => {
        const reason = localReason(p) ?? extraReason(p);
        return reason ? [{ reason, message: LOCAL_REASON_MESSAGES[reason], span: p.span }] : [];
    });
    const remoteOnlyParts = operands.flatMap(o => o.type === "FieldRef" && o.relatedRecord !== null
        ? [{ message: `関連レコードのフィールド ${o.relatedRecord}.${o.code} は手元では判定できません`, span: o.span }]
        : []);
    const usesExtension = operands.some(o => o.type === "VariableRef" || o.type === "ContextFunctionCall");
    const level = localParts.length > 0 ? "local" : usesExtension ? "bindable" : "kintone";
    return { level, localParts, remoteOnlyParts };
}
/**
 * クエリが使っているフィールド・`:変数`・`:関数` を一覧にする。
 *
 * @param query クエリ文字列か AST
 * @returns 使っているものの一覧（重複は除く）
 * @throws {@link KqlxError} クエリの文法に誤りがあるとき
 *
 * @example
 * ```ts
 * references("在庫数 < :RECORD.基準数 order by 商品名 asc").fields.map(f => f.code);
 * // → ["在庫数","商品名"]
 * ```
 *
 * @category 設定時に使う
 */
export function references(query) {
    const { condition, orderBy } = toQuery(query);
    const operands = predicatesOf(condition).flatMap(operandsOf);
    const fields = new Map();
    const variables = new Map();
    const functions = new Set();
    for (const o of [...operands, ...orderBy.map(i => i.field)]) {
        if (o.type === "FieldRef") {
            fields.set(`${o.relatedRecord ?? ""}.${o.code}`, { code: o.code, relatedRecord: o.relatedRecord });
        }
        else if (o.type === "VariableRef") {
            variables.set(`${o.name}.${o.field ?? ""}`, { name: o.name, field: o.field });
        }
        else if (o.type === "ContextFunctionCall") {
            functions.add(o.name);
        }
    }
    return { fields: [...fields.values()], variables: [...variables.values()], functions: [...functions] };
}
//# sourceMappingURL=analyze.js.map