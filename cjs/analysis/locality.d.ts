import type { Condition, Operand, Predicate } from "../ast.ts";
/**
 * Kintone に渡せない理由（{@link Analysis} の `localParts`）。
 *
 * - FIELD_TO_FIELD … 比較の両辺がフィールド
 * - NO_FIELD … 比較の両辺がどちらもフィールドでない
 * - FIELD_PATTERN … like の右辺がフィールド
 * - FIELD_IN_FUNCTION_ARGS … 引数にフィールドを含むコンテキスト関数
 * - KQLX_OPERATOR … Kintone に無い KQLX の演算子（`@contains` など）
 * - TYPE_MISMATCH … フィールドの型に合わない演算子・関数（`typeMismatch: "allow"` のときだけ。Kintone はエラーにする）
 *
 * @category 設定時に使う
 */
export type LocalReason = "FIELD_TO_FIELD" | "NO_FIELD" | "FIELD_PATTERN" | "FIELD_IN_FUNCTION_ARGS" | "KQLX_OPERATOR" | "TYPE_MISMATCH";
export declare const LOCAL_REASON_MESSAGES: Record<LocalReason, string>;
/** 条件1つが Kintone に渡せなければ理由を返す。渡せれば null */
export declare function localReason(p: Predicate): LocalReason | null;
/** 条件1つが Kintone に渡せるか。型の都合など、AST の形だけでは決まらない理由を足すときは差し替える */
export type PushableTest = (p: Predicate) => boolean;
export declare const pushableByShape: PushableTest;
/** 条件全体が Kintone に渡せるか */
export declare function isPushable(cond: Condition, test?: PushableTest): boolean;
/** 引数にフィールドを含むコンテキスト関数か（入れ子も見る） */
export declare function usesFieldArgs(operand: Operand): boolean;
/** 条件1つずつに分解する */
export declare function predicatesOf(cond: Condition | null): Predicate[];
/** 条件・引数の中にある値を、入れ子も含めてすべて並べる */
export declare function operandsOf(p: Predicate): Operand[];
//# sourceMappingURL=locality.d.ts.map