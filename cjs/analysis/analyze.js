"use strict";
// ===========================================================================
// KQLX — クエリの分析（Kintone に渡せるか・何を参照しているか）
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzeQuery = analyzeQuery;
exports.references = references;
const parser_ts_1 = require("../syntax/parser.js");
const locality_ts_1 = require("./locality.js");
/**
 * クエリが Kintone に渡せるかを判定する。
 * extraReason は、AST の形だけでは決まらない理由（フィールドの型に合わない演算子など）を足すときに渡す。
 */
function analyzeQuery(query, extraReason = () => null) {
    const predicates = (0, locality_ts_1.predicatesOf)(query.condition);
    const operands = predicates.flatMap(locality_ts_1.operandsOf);
    const localParts = predicates.flatMap(p => {
        const reason = (0, locality_ts_1.localReason)(p) ?? extraReason(p);
        return reason ? [{ reason, message: locality_ts_1.LOCAL_REASON_MESSAGES[reason], span: p.span }] : [];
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
function references(query) {
    const { condition, orderBy } = (0, parser_ts_1.toQuery)(query);
    const operands = (0, locality_ts_1.predicatesOf)(condition).flatMap(locality_ts_1.operandsOf);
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