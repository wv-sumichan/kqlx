import type { CompOp } from "../ast.ts";
import type { Scalar } from "../context.ts";
import type { ValueKind } from "../fields/catalog.ts";
import { type Period } from "./builtins.ts";
export type Comparable = Scalar | Period;
/**
 * 2つの値を比べる。kind はフィールドの側の比べ方の種類（分からなければ null）。
 * text なら文字列として比べ、日付の関数の期間とは一致しない。
 */
export declare function compare(op: CompOp, a: Comparable, b: Comparable, kind?: ValueKind | null): boolean;
/** `is empty` の判定。空白・改行・タブだけの文字列も空とみなす（Kintone と同じ） */
export declare function isEmptyValue(v: Scalar): boolean;
/** 並び替え用。空の値はどの値よりも小さい（昇順で先頭、降順で末尾） */
export declare function sortCompare(a: Scalar, b: Scalar): number;
//# sourceMappingURL=compare.d.ts.map