import type { FieldRef, Predicate, Span } from "../ast.ts";
import { type ErrorCode } from "../errors.ts";
import { type FieldCapabilities, type FieldTypeInfo, type FieldTypes } from "./catalog.ts";
/**
 * `new Kqlx(options)` のオプション。型の扱いの方針を決める。省略したものは既定値になる。
 *
 * @category 型の扱いを変える
 */
export interface KqlxOptions {
    /**
     * 型が分からないときの扱い。型の無い値（`{ A: 100 }`）と、表に無い型（将来増える型など）が対象。既定は `text`。
     *
     * - `text`  … 文字列（1行）とみなす。比べ方も、使える演算子・関数も文字列（1行）と同じ
     * - `infer` … 値の見た目から比べ方を推論する（日付の形なら日付、数字なら数値）。演算子・関数は確かめない
     */
    unknownType?: "text" | "infer";
    /**
     * フィールドの型に合わない演算子・関数があったときの扱い。既定は `error`。
     *
     * - `error` … エラーにする（Kintone と同じ）
     * - `allow` … 許す。型の比べ方でそのまま判定する。Kintone には渡さない（toPrefilter では外す）
     */
    typeMismatch?: "error" | "allow";
}
/** 既定値を埋めたオプション（内部用） */
export type TypePolicy = Required<KqlxOptions>;
/**
 * オプションを確かめ、省略されたもの（undefined を含む）を既定値で埋める。
 * 素の JS（window.KQLX）から使うと型検査が働かず、書き間違いが黙って別の動きになるので、ここでエラーにする。
 */
export declare function resolvePolicy(options: KqlxOptions): Readonly<TypePolicy>;
/** 型の無い値。テーブル内かどうかなどは分かる */
interface UntypedInfo extends Omit<FieldTypeInfo, "type"> {
    type: null;
}
/**
 * 型の情報から、判定に使う決まりを決める。null なら確かめない（見た目で比べる）。
 * 表に無い型と型の無い値は、方針に従って文字列（1行）とみなすか、確かめない。
 */
export declare function resolveCapabilities(info: FieldTypeInfo | UntypedInfo, policy: TypePolicy): FieldCapabilities | null;
/** fields のキー。クエリに書く形のまま */
export declare function fieldKey(ref: FieldRef): string;
/** fields から型を引く。`$id` は渡されなくても分かる */
export declare function typeFromMap(ref: FieldRef, fields: FieldTypes | undefined): FieldTypeInfo | undefined;
export interface TypeProblem {
    code: Extract<ErrorCode, "INVALID_OPERATOR" | "INVALID_FUNCTION" | "TYPE_MISMATCH">;
    message: string;
    span: Span | undefined;
}
/** フィールドの決まりを引く。null なら確かめない */
export type CapabilityLookup = (ref: FieldRef) => FieldCapabilities | null;
/** 条件1つの演算子・関数が、フィールドの型に合っているかを確かめる */
export declare function checkPredicate(p: Predicate, lookup: CapabilityLookup): TypeProblem[];
/** fields だけから決まりを引く（レコードを見ない。diagnose・toPrefilter・toKintoneQuery 用）。fields に無ければ確かめない */
export declare function lookupFromMap(fields: FieldTypes | undefined, policy: TypePolicy): CapabilityLookup;
export {};
//# sourceMappingURL=check.d.ts.map