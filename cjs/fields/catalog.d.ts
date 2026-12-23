import type { BuiltinFunctionName, CompOp } from "../ast.ts";
/**
 * 条件に書ける演算子。`@` の付くものは KQLX の演算子で、Kintone には渡せない。
 *
 * @category フィールドの型
 */
export type Operator = CompOp | "in" | "not in" | "like" | "not like" | "is" | "is not" | "@contains" | "not @contains";
/**
 * 比べ方の種類。フィールドの側の種類で、値の側をどう読むかが決まる。
 * - `number`   … 数値として比べる
 * - `date` / `datetime` / `time` … 日付・日時・時刻として比べる
 * - `text`     … 文字列として比べる（日付や数値の形をしていても読み替えない）
 *
 * @category フィールドの型
 */
export type ValueKind = "number" | "date" | "datetime" | "time" | "text";
/**
 * フィールド 1 つ分の型の情報。フォームの構造は持たない。
 *
 * @category フィールドの型
 */
export interface FieldTypeInfo {
    /** フィールドの型（`DROP_DOWN` など）。表に無い型も受け付ける */
    type: string;
    /** テーブル内のフィールドか */
    subtable?: boolean;
    /** 関連レコードのフィールド（`Company.Name`）か */
    related?: boolean;
    /** 計算フィールドの表示形式（`NUMBER` / `DATE` / `DATETIME` / `TIME` など） */
    format?: string;
    /** ユーザー選択・組織選択に選択肢が設定されているか（設定されていると関数を使えない） */
    presetEntities?: boolean;
}
/**
 * クエリに出てくる名前 → 型。キーはクエリに書く形のまま（`CODE`、関連レコードなら `Company.Name`）。
 * テーブル内のフィールドもフィールドコードだけで書き、`subtable: true` を付ける。
 *
 * Kintone のフォームの定義（`kintone.app.getFormFields()` など）からこの形にするのは、利用する側で行う。
 *
 * @category フィールドの型
 */
export type FieldTypes = Readonly<Record<string, FieldTypeInfo>>;
/**
 * フィールドの型 1 つ分の決まり。{@link capabilitiesOf} で引く。
 *
 * @category フィールドの型
 */
export interface FieldCapabilities {
    /** フィールドの型（`DROP_DOWN` など） */
    type: string;
    /** 画面に出す型の名前（Kintone の表記） */
    label: string;
    /** 比べ方の種類 */
    kind: ValueKind;
    /** 使える Kintone の演算子 */
    operators: readonly Operator[];
    /** 使える KQLX の演算子（手元でしか判定できない） */
    extensionOperators: readonly Operator[];
    /** 値の側に書ける Kintone の関数 */
    functions: readonly BuiltinFunctionName[];
}
/**
 * フィールドの型ごとの決まり（比べ方・使える演算子・使える関数）を返す。
 * 設定画面で、選んだフィールドに合う演算子だけを出すのに使う。
 *
 * テーブル内・関連レコードのフィールドは `=` / `!=` を使えず、代わりに `in` / `not in` を使う（Kintone の仕様）。
 * 選択肢が設定されたユーザー選択・組織選択は、関数を使えない。
 *
 * @param field フィールドの型の名前（`"DROP_DOWN"` など）。テーブル内かどうかなどを指定するときは {@link FieldTypeInfo}
 * @returns 型の決まり。知らない型なら undefined
 *
 * @example
 * ```ts
 * capabilitiesOf("DROP_DOWN")?.operators;
 * // → ["in","not in"]
 *
 * capabilitiesOf({ type: "SINGLE_LINE_TEXT", subtable: true })?.operators;
 * // → ["in","not in","like","not like"]
 * ```
 *
 * @category フィールドの型
 */
export declare function capabilitiesOf(field: FieldTypeInfo | string): FieldCapabilities | undefined;
/** フィールド同士を比べられる種類か。日付と日時は比べられる */
export declare function comparableKinds(a: ValueKind, b: ValueKind): boolean;
//# sourceMappingURL=catalog.d.ts.map