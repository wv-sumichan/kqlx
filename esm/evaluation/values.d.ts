import type { FieldRef } from "../ast.ts";
import type { QueryValue, Scalar } from "../context.ts";
/**
 * 判定するレコード。キーはフィールドコード。
 *
 * Kintone の REST API・JavaScript API の形（`{ A: { type, value } }`）でも、値だけの形（`{ A: 100 }`）でもよい。
 * 値だけの形のときは、コンテキストの `fields` でフィールドの型を渡す。渡さなければ文字列（1行）として比べる。
 *
 * @category 実行時に使う
 */
export type KintoneRecord = Readonly<Record<string, unknown>>;
/**
 * フィールドの値1つを、比較に使える形にする。
 * - 数値系のフィールド … 数値（空なら null）
 * - ユーザー・組織・グループ選択、作業者 … コードの配列
 * - 作成者・更新者 … コード
 * - 添付ファイル … ファイル名の配列
 * - リッチエディター … HTML のタグを除いた文字
 * - それ以外 … そのまま
 */
export declare function normalizeFieldValue(raw: unknown): QueryValue;
/** テーブルの行の選び方。テーブルのフィールドコード → 選んだ行（行が1つも無いテーブルは null） */
export type RowSelection = ReadonlyMap<string, Readonly<Record<string, unknown>> | null>;
/** フィールドがレコードのどこにあるか */
type FieldLocation = {
    kind: "record";
} | {
    kind: "subtable";
    table: string;
    rows: ReadonlyArray<Readonly<Record<string, unknown>>>;
} | {
    kind: "missing";
};
/**
 * フィールドの値を「候補の一覧」として読む。条件は、候補のどれかが満たせば真になる。
 * - 通常のフィールド … [値]。複数値のフィールドはその要素（未選択なら [null]）
 * - テーブル内のフィールド … rows で選んだ行の値。rows が無ければ全行の値
 * - レコードに無いフィールド … [null]
 */
export declare function readField(record: KintoneRecord, ref: FieldRef, rows?: RowSelection): Scalar[];
/**
 * フィールドの場所を探す。レコードの直下に無ければテーブルの中を探す。
 * 行が1つも無いテーブルは中のフィールドが分からないので、どのテーブルにも見つからなければ
 * 行の無いテーブルのフィールドとみなす（Kintone から取得したレコードには全フィールドが入っているため）。
 */
export declare function locateField(record: KintoneRecord, ref: FieldRef): FieldLocation;
/**
 * レコードの値に付いている型。
 * - `{ type, subtable }` … 型が付いている（`{ A: { type, value } }`）。型が無ければ type は null
 * - null … 値が無い（レコードに無い・行の無いテーブル・関連レコードのフィールド）
 */
export declare function fieldTypeInRecord(record: KintoneRecord, ref: FieldRef): {
    type: string | null;
    subtable: boolean;
} | null;
export {};
//# sourceMappingURL=values.d.ts.map