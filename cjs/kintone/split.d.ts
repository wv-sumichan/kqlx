import type { Condition } from "../ast.ts";
import { type PushableTest } from "../analysis/locality.ts";
import { type KintoneRecord } from "../evaluation/values.ts";
/**
 * Kintone に渡す絞り込み条件を作る。結果は元の条件より必ず広い（一致するレコードを取りこぼさない）。
 * - Kintone に渡せない条件 … 「常に真」とみなして外す
 * - and … 外れなかったものだけを残す
 * - or  … どれか1つでも外れたら、or 全体を外す
 *
 * すべて外れたら null（全件取得）。
 */
export declare function relax(cond: Condition | null, test?: PushableTest): Condition | null;
/**
 * `prefiltered: true` のとき、手元で判定し直す必要がある条件をレコードごとに返す関数を作る（null なら判定不要）。
 *
 * 飛ばせるのは、トップレベルの and でつながった、Kintone に渡せる条件だけ。
 * それらは relax() の結果にそのまま含まれるので、取得したレコードは必ず満たしている。
 *
 * ただし、判定し直す条件と同じテーブルを使うものは飛ばさない。同じテーブルの条件は「同じ行」で満たす必要があり、
 * 別々に判定すると、別の行で満たしていても一致してしまうため。どのフィールドがテーブルの中にあるかは、レコードを見て決める。
 */
export declare function residual(cond: Condition | null, test?: PushableTest): (record: KintoneRecord) => Condition | null;
//# sourceMappingURL=split.d.ts.map