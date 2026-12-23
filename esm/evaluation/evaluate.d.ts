import type { Condition, OrderItem } from "../ast.ts";
import type { Context } from "../context.ts";
import { type KintoneRecord } from "./values.ts";
import { type TypePolicy } from "../fields/check.ts";
export declare function evaluateCondition(cond: Condition, record: KintoneRecord, ctx: Context, policy: TypePolicy): boolean;
/**
 * order by に従って並び替える（元の配列は変えない）。
 * 値が同じものは、Kintone と同じく $id の降順にする（$id が無いレコードどうしは元の順）。
 * orderBy が空なら全体が $id の降順になる。これは order by を省いたときの Kintone の並び順。
 * 数値の型のフィールドは、型の無い値（{ A: "100" }）でも数値として並べる。
 */
export declare function sortRecords<T extends KintoneRecord>(records: readonly T[], orderBy: OrderItem[], ctx: Context, policy: TypePolicy): T[];
//# sourceMappingURL=evaluate.d.ts.map