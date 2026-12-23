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

import type { BuiltinFunctionName, CompOp } from "../ast.ts";

/**
 * 条件に書ける演算子。`@` の付くものは KQLX の演算子で、Kintone には渡せない。
 *
 * @category フィールドの型
 */
export type Operator =
	| CompOp
	| "in" | "not in"
	| "like" | "not like"
	| "is" | "is not"
	| "@contains" | "not @contains";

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

// ---------------------------------------------------------------------------
// 表
// ---------------------------------------------------------------------------

const COMPARE: Operator[] = ["=", "!=", ">", "<", ">=", "<="];
const IN: Operator[] = ["in", "not in"];
const LIKE: Operator[] = ["like", "not like"];
const IS: Operator[] = ["is", "is not"];
const CONTAINS: Operator[] = ["@contains", "not @contains"];

// 日付に NOW() を使うと、日付をその日の UTC の 0:00 の時点として比べる
const DATE_FUNCTIONS: BuiltinFunctionName[] = [
	"NOW", "TODAY", "YESTERDAY", "TOMORROW", "FROM_TODAY",
	"THIS_WEEK", "LAST_WEEK", "NEXT_WEEK",
	"THIS_MONTH", "LAST_MONTH", "NEXT_MONTH",
	"THIS_YEAR", "LAST_YEAR", "NEXT_YEAR",
];
// ユーザー選択・作成者・更新者に PRIMARY_ORGANIZATION() は使えない
const USER_FUNCTIONS: BuiltinFunctionName[] = ["LOGINUSER"];

interface Entry {
	label: string;
	kind: ValueKind;
	operators: Operator[];
	extensionOperators?: Operator[];
	functions?: BuiltinFunctionName[];
}

const TEXT_OPERATORS: Operator[] = ["=", "!=", ...IN, ...LIKE];

const TABLE: Readonly<Record<string, Entry>> = {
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
function calcEntry(format: string | undefined): Entry {
	const base = TABLE.CALC;
	switch (format) {
		// 表示形式が日付・日時なら、日付の関数を許す
		case "DATE":     return { ...base, kind: "date", functions: DATE_FUNCTIONS };
		case "DATETIME": return { ...base, kind: "datetime", functions: DATE_FUNCTIONS };
		case "TIME":     return { ...base, kind: "time" };
		// 表示形式が分からなければ、既定の表示形式（数値）とみなす。数値の計算フィールドは関数を使えない
		default:         return base;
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
export function capabilitiesOf(field: FieldTypeInfo | string): FieldCapabilities | undefined {
	const info: FieldTypeInfo = typeof field === "string" ? { type: field } : field;
	if (!Object.hasOwn(TABLE, info.type)) return undefined;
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
export function comparableKinds(a: ValueKind, b: ValueKind): boolean {
	if (a === b) return true;
	const dateLike = (k: ValueKind) => k === "date" || k === "datetime";
	return dateLike(a) && dateLike(b);
}
