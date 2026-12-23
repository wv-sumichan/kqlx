// ===========================================================================
// KQLX — 値の比較
// ===========================================================================
// フィールドの型が文字列系（kind が text）なら、値の形によらず文字列として比べる。
// それ以外（数値・日付・日時・時刻の型、または型が分からず見た目で決めるとき）は値の形で決める。
//   1. 空の値   … どの値よりも小さいとみなす（Kintone と同じ。`数値 < -100` は空の数値も拾う）
//   2. 日付・日時 … 期間として比べる（`日付 = THIS_MONTH()` は「今月のどこか」）。
//                   日付と日時を比べるときは、どちらの側がフィールドかで決まりが違う。
//                   - 日時のフィールドと日付の文字列 … 日付を UTC の 0:00 の時点とする
//                     （`日時 = "2026-01-15"` はほぼ一致せず、`日時 > "2026-01-15"` は 1/15 0:00 UTC より後）
//                   - 日付のフィールドと日時の文字列 … 日時の文字列の先頭の日付だけで比べる。時刻と時差は見ない
//                     （`日付 = "2026-01-15T16:00:00Z"` も `"2026-01-15T05:00:00+09:00"` も 1/15 に一致）
//                   - 日付と NOW() … 日付を UTC の 0:00 の時点とする（`日付 < NOW()` は今日を含み、`日付 = NOW()` は一致しない。
//                   フィールド同士（`日付 < 日時`）は左辺のフィールドの決まりに従う。右辺を `:変数` にして Kintone に渡したときと同じ結果になる
//   3. 数値      … 片方が数値なら、数字の文字列も数値として比べる
//   4. それ以外  … 文字列として比べる
// ===========================================================================

import type { CompOp } from "../ast.ts";
import type { Scalar } from "../context.ts";
import { isNumeric } from "../context.ts";
import type { ValueKind } from "../fields/catalog.ts";
import { dayPeriod, type Period } from "./builtins.ts";

export type Comparable = Scalar | Period;

/**
 * 2つの値を比べる。kind はフィールドの側の比べ方の種類（分からなければ null）。
 * text なら文字列として比べ、日付の関数の期間とは一致しない。
 */
export function compare(op: CompOp, a: Comparable, b: Comparable, kind: ValueKind | null = null): boolean {
	if (op === "!=") return !compare("=", a, b, kind);

	if (isBlank(a) || isBlank(b)) return compareOrdered(op, Number(!isBlank(a)), Number(!isBlank(b)));

	if (kind === "text") {
		if (isPeriod(a) || isPeriod(b)) return false;
		return compareOrdered(op, String(a), String(b));
	}

	const pa = toPeriod(a, b, kind);
	const pb = toPeriod(b, a, kind);
	if (pa && pb) return comparePeriods(op, pa, pb);
	if (isPeriod(a) || isPeriod(b)) return false; // 日付の関数と日付以外の値

	const x = a as string | number;
	const y = b as string | number;
	if ((typeof x === "number" || typeof y === "number") && isNumberLike(x) && isNumberLike(y)) {
		return compareOrdered(op, Number(x), Number(y));
	}
	return compareOrdered(op, String(x), String(y));
}

/** `is empty` の判定。空白・改行・タブだけの文字列も空とみなす（Kintone と同じ） */
export function isEmptyValue(v: Scalar): boolean {
	return v === null || (typeof v === "string" && v.trim() === "");
}

/** 並び替え用。空の値はどの値よりも小さい（昇順で先頭、降順で末尾） */
export function sortCompare(a: Scalar, b: Scalar): number {
	if (isBlank(a) || isBlank(b)) return Number(!isBlank(a)) - Number(!isBlank(b));
	if (typeof a === "number" && typeof b === "number") return a - b;
	const x = String(a);
	const y = String(b);
	return x < y ? -1 : x > y ? 1 : 0;
}

// ---------------------------------------------------------------------------

function isBlank(v: Comparable): boolean {
	return v === null || v === "";
}

function isPeriod(v: Comparable): v is Period {
	return typeof v === "object" && v !== null;
}

function isNumberLike(v: string | number): boolean {
	return typeof v === "number" || isNumeric(v);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/**
 * 日付（YYYY-MM-DD）はその日1日、日時は1分間の期間にする。Kintone の日時は分単位のため。
 * - フィールドが日付の型なら、日時の文字列は先頭の日付だけを使う
 * - それ以外で比べる相手が日時の文字列か NOW() なら、日付は UTC の 0:00 からの1分間にする
 */
function toPeriod(value: Comparable, other: Comparable, kind: ValueKind | null): Period | null {
	if (isPeriod(value)) return value;
	if (typeof value !== "string") return null;
	const v = kind === "date" && DATETIME_RE.test(value) ? value.slice(0, 10) : value;
	const date = DATE_RE.exec(v);
	const againstPoint =
		(isPeriod(other) && other.point === true) ||
		(kind !== "date" && typeof other === "string" && DATETIME_RE.test(other));
	if (date && againstPoint) {
		const start = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]));
		return { kind: "period", start, end: start + 60_000 };
	}
	if (date) return dayPeriod(new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3])));
	if (DATETIME_RE.test(v)) {
		const ms = Date.parse(v);
		if (Number.isNaN(ms)) return null;
		const minute = Math.floor(ms / 60_000) * 60_000;
		return { kind: "period", start: minute, end: minute + 60_000 };
	}
	return null;
}

function comparePeriods(op: CompOp, a: Period, b: Period): boolean {
	const within = (x: Period, y: Period) => x.start >= y.start && x.end <= y.end;
	switch (op) {
		case "=":  return within(a, b) || within(b, a);
		case "!=": return !(within(a, b) || within(b, a));
		case "<":  return a.end <= b.start;
		case ">":  return a.start >= b.end;
		case "<=": return a.end <= b.end;
		case ">=": return a.start >= b.start;
	}
}

function compareOrdered<T extends string | number>(op: CompOp, a: T, b: T): boolean {
	switch (op) {
		case "=":  return a === b;
		case "!=": return a !== b;
		case "<":  return a < b;
		case ">":  return a > b;
		case "<=": return a <= b;
		case ">=": return a >= b;
	}
}
