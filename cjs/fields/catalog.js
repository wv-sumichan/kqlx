"use strict";
// ===========================================================================
// KQLX — フィールドの型ごとの決まり（比べ方・使える演算子・使える関数）
// ===========================================================================
// 型1つ分の決まりを返すだけの表。フォームやレコードの構造は知らない。
// 「どのフィールドコードがどの型か」は、利用する側がコンテキストの fields で渡す。
//
// 出典: Kintone ドキュメント「クエリの書き方」の「利用可能な演算子と関数の一覧」の
//       「レコードを取得する操作」の列 https://cybozu.dev/ja/kintone/docs/overview/query/
// ドキュメントからはっきりしない組み合わせは、許す側に倒す
// （表の誤りで正しいクエリを拒否しないため）。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.capabilitiesOf = capabilitiesOf;
exports.comparableKinds = comparableKinds;
// ---------------------------------------------------------------------------
// 表
// ---------------------------------------------------------------------------
const COMPARE = ["=", "!=", ">", "<", ">=", "<="];
const IN = ["in", "not in"];
const LIKE = ["like", "not like"];
const IS = ["is", "is not"];
const CONTAINS = ["@contains", "not @contains"];
// 日付に NOW() を使うと、日付をその日の UTC の 0:00 の時点として比べる
const DATE_FUNCTIONS = [
    "NOW", "TODAY", "YESTERDAY", "TOMORROW", "FROM_TODAY",
    "THIS_WEEK", "LAST_WEEK", "NEXT_WEEK",
    "THIS_MONTH", "LAST_MONTH", "NEXT_MONTH",
    "THIS_YEAR", "LAST_YEAR", "NEXT_YEAR",
];
// ユーザー選択・作成者・更新者に PRIMARY_ORGANIZATION() は使えない
const USER_FUNCTIONS = ["LOGINUSER"];
const TEXT_OPERATORS = ["=", "!=", ...IN, ...LIKE];
const TABLE = {
    // システムのフィールド・識別子
    RECORD_NUMBER: { label: "レコード番号", kind: "number", operators: [...COMPARE, ...IN] },
    __ID__: { label: "$id", kind: "number", operators: [...COMPARE, ...IN] },
    CREATOR: { label: "作成者", kind: "text", operators: IN, functions: USER_FUNCTIONS },
    MODIFIER: { label: "更新者", kind: "text", operators: IN, functions: USER_FUNCTIONS },
    CREATED_TIME: { label: "作成日時", kind: "datetime", operators: COMPARE, functions: DATE_FUNCTIONS },
    UPDATED_TIME: { label: "更新日時", kind: "datetime", operators: COMPARE, functions: DATE_FUNCTIONS },
    STATUS: { label: "ステータス", kind: "text", operators: ["=", "!=", ...IN] },
    // 一覧の絞り込みで「ログインユーザー」を選べるので、LOGINUSER() を許す
    STATUS_ASSIGNEE: { label: "作業者", kind: "text", operators: IN, functions: ["LOGINUSER"] },
    CATEGORY: { label: "カテゴリー", kind: "text", operators: [] },
    // 文字列
    SINGLE_LINE_TEXT: { label: "文字列（1行）", kind: "text", operators: TEXT_OPERATORS, extensionOperators: CONTAINS },
    LINK: { label: "リンク", kind: "text", operators: TEXT_OPERATORS, extensionOperators: CONTAINS },
    MULTI_LINE_TEXT: { label: "文字列（複数行）", kind: "text", operators: [...LIKE, ...IS], extensionOperators: CONTAINS },
    RICH_TEXT: { label: "リッチエディター", kind: "text", operators: LIKE, extensionOperators: CONTAINS },
    // 数値
    NUMBER: { label: "数値", kind: "number", operators: [...COMPARE, ...IN] },
    CALC: { label: "計算", kind: "number", operators: [...COMPARE, ...IN] }, // 表示形式で変わる（calcEntry）
    // 選択肢
    CHECK_BOX: { label: "チェックボックス", kind: "text", operators: IN },
    RADIO_BUTTON: { label: "ラジオボタン", kind: "text", operators: IN },
    DROP_DOWN: { label: "ドロップダウン", kind: "text", operators: IN },
    MULTI_SELECT: { label: "複数選択", kind: "text", operators: IN },
    // 添付ファイル（like はファイル名とファイルの内容。手元ではファイル名だけ）
    FILE: { label: "添付ファイル", kind: "text", operators: [...LIKE, ...IS], extensionOperators: CONTAINS },
    // 日付・時刻
    DATE: { label: "日付", kind: "date", operators: COMPARE, functions: DATE_FUNCTIONS },
    TIME: { label: "時刻", kind: "time", operators: COMPARE },
    DATETIME: { label: "日時", kind: "datetime", operators: COMPARE, functions: DATE_FUNCTIONS },
    // ユーザー・組織・グループ
    USER_SELECT: { label: "ユーザー選択", kind: "text", operators: IN, functions: USER_FUNCTIONS },
    ORGANIZATION_SELECT: { label: "組織選択", kind: "text", operators: IN, functions: ["PRIMARY_ORGANIZATION"] },
    GROUP_SELECT: { label: "グループ選択", kind: "text", operators: IN },
    // 条件に使えないもの
    SUBTABLE: { label: "テーブル", kind: "text", operators: [] },
    REFERENCE_TABLE: { label: "関連レコード一覧", kind: "text", operators: [] },
    GROUP: { label: "グループ", kind: "text", operators: [] },
};
/** 計算フィールドは表示形式で比べ方が変わる */
function calcEntry(format) {
    const base = TABLE.CALC;
    switch (format) {
        // 表示形式が日付・日時なら、日付の関数を許す
        case "DATE": return { ...base, kind: "date", functions: DATE_FUNCTIONS };
        case "DATETIME": return { ...base, kind: "datetime", functions: DATE_FUNCTIONS };
        case "TIME": return { ...base, kind: "time" };
        // 表示形式が分からなければ、既定の表示形式（数値）とみなす。数値の計算フィールドは関数を使えない
        default: return base;
    }
}
// ---------------------------------------------------------------------------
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
function capabilitiesOf(field) {
    const info = typeof field === "string" ? { type: field } : field;
    if (!Object.hasOwn(TABLE, info.type))
        return undefined;
    const entry = info.type === "CALC" ? calcEntry(info.format) : TABLE[info.type];
    let operators = entry.operators;
    if ((info.subtable || info.related) && operators.includes("=")) {
        operators = [...operators.filter(op => op !== "=" && op !== "!="), ...IN.filter(op => !operators.includes(op))];
    }
    const functions = info.presetEntities ? [] : entry.functions ?? [];
    return {
        type: info.type,
        label: entry.label,
        kind: entry.kind,
        operators,
        extensionOperators: entry.extensionOperators ?? [],
        functions,
    };
}
/** フィールド同士を比べられる種類か。日付と日時は比べられる */
function comparableKinds(a, b) {
    if (a === b)
        return true;
    const dateLike = (k) => k === "date" || k === "datetime";
    return dateLike(a) && dateLike(b);
}
//# sourceMappingURL=catalog.js.map