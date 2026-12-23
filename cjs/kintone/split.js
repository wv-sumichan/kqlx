"use strict";
// ===========================================================================
// KQLX — 条件を「Kintone で絞る部分」と「手元で絞る部分」に分ける
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.relax = relax;
exports.residual = residual;
const locality_ts_1 = require("../analysis/locality.js");
const values_ts_1 = require("../evaluation/values.js");
/**
 * Kintone に渡す絞り込み条件を作る。結果は元の条件より必ず広い（一致するレコードを取りこぼさない）。
 * - Kintone に渡せない条件 … 「常に真」とみなして外す
 * - and … 外れなかったものだけを残す
 * - or  … どれか1つでも外れたら、or 全体を外す
 *
 * すべて外れたら null（全件取得）。
 */
function relax(cond, test = locality_ts_1.pushableByShape) {
    if (cond === null)
        return null;
    switch (cond.type) {
        case "AndExpr": {
            const kept = cond.operands.map(o => relax(o, test)).filter((c) => c !== null);
            if (kept.length === 0)
                return null;
            return kept.length === 1 ? kept[0] : { ...cond, operands: kept };
        }
        case "OrExpr": {
            const relaxed = cond.operands.map(o => relax(o, test));
            if (relaxed.some(c => c === null))
                return null;
            return { ...cond, operands: relaxed };
        }
        default:
            return (0, locality_ts_1.isPushable)(cond, test) ? cond : null;
    }
}
/**
 * `prefiltered: true` のとき、手元で判定し直す必要がある条件をレコードごとに返す関数を作る（null なら判定不要）。
 *
 * 飛ばせるのは、トップレベルの and でつながった、Kintone に渡せる条件だけ。
 * それらは relax() の結果にそのまま含まれるので、取得したレコードは必ず満たしている。
 *
 * ただし、判定し直す条件と同じテーブルを使うものは飛ばさない。同じテーブルの条件は「同じ行」で満たす必要があり、
 * 別々に判定すると、別の行で満たしていても一致してしまうため。どのフィールドがテーブルの中にあるかは、レコードを見て決める。
 */
function residual(cond, test = locality_ts_1.pushableByShape) {
    if (cond === null || (0, locality_ts_1.isPushable)(cond, test))
        return () => null;
    if (cond.type !== "AndExpr")
        return () => cond;
    const parts = cond.operands.map(operand => ({ operand, pushed: (0, locality_ts_1.isPushable)(operand, test), fields: fieldsOf(operand) }));
    // 残す条件の組み合わせが同じなら、同じオブジェクトを返す（型の確認の結果が使い回されるように）
    const cache = new Map();
    return record => {
        const tables = parts.map(p => new Set(p.fields.flatMap(f => tableOf(record, f) ?? [])));
        const keep = parts.map(p => !p.pushed);
        // 残した条件とテーブルを共有する条件も残す。それがさらに別のテーブルを使うことがあるので、増えなくなるまで繰り返す
        for (let grew = true; grew;) {
            grew = false;
            const used = new Set(tables.flatMap((t, i) => keep[i] ? [...t] : []));
            tables.forEach((t, i) => {
                if (!keep[i] && [...t].some(name => used.has(name)))
                    keep[i] = grew = true;
            });
        }
        const key = keep.join();
        let rest = cache.get(key);
        if (!rest) {
            const operands = parts.filter((_, i) => keep[i]).map(p => p.operand);
            rest = operands.length === 1 ? operands[0] : { ...cond, operands };
            cache.set(key, rest);
        }
        return rest;
    };
}
function fieldsOf(cond) {
    return (0, locality_ts_1.predicatesOf)(cond).flatMap(locality_ts_1.operandsOf).filter((o) => o.type === "FieldRef");
}
/** フィールドが入っているテーブル。テーブルの中でなければ null */
function tableOf(record, ref) {
    if (ref.relatedRecord !== null)
        return null; // 関連レコードのフィールドは、レコードに値が入っていない
    const at = (0, values_ts_1.locateField)(record, ref);
    return at.kind === "subtable" ? at.table : null;
}
//# sourceMappingURL=split.js.map