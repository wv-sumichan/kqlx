// ===========================================================================
// KQLX — レコードの値の読み取りと正規化
// ===========================================================================
// Kintone の REST API / JavaScript API の形（{ type, value }）でも、
// 値だけの平らな形（{ A: 100 }）でも読めるようにする。
// ===========================================================================

import type { FieldRef } from "../ast.ts";
import type { QueryValue, Scalar } from "../context.ts";
import { isNumeric } from "../context.ts";
import { KqlxError } from "../errors.ts";

/**
 * 判定するレコード。キーはフィールドコード。
 *
 * Kintone の REST API・JavaScript API の形（`{ A: { type, value } }`）でも、値だけの形（`{ A: 100 }`）でもよい。
 * 値だけの形のときは、コンテキストの `fields` でフィールドの型を渡す。渡さなければ文字列（1行）として比べる。
 *
 * @category 実行時に使う
 */
export type KintoneRecord = Readonly<Record<string, unknown>>;

/** 型を見て数値にするフィールド（REST API では数値も文字列で届く） */
const NUMERIC_TYPES = new Set(["NUMBER", "CALC", "__ID__", "__REVISION__", "RECORD_NUMBER"]);

/** 値が [{ code, name }] の形のフィールド */
const ENTITY_LIST_TYPES = new Set(["USER_SELECT", "ORGANIZATION_SELECT", "GROUP_SELECT", "STATUS_ASSIGNEE"]);

/**
 * フィールドの値1つを、比較に使える形にする。
 * - 数値系のフィールド … 数値（空なら null）
 * - ユーザー・組織・グループ選択、作業者 … コードの配列
 * - 作成者・更新者 … コード
 * - 添付ファイル … ファイル名の配列
 * - リッチエディター … HTML のタグを除いた文字
 * - それ以外 … そのまま
 */
export function normalizeFieldValue(raw: unknown): QueryValue {
	if (raw === null || raw === undefined) return null;
	if (typeof raw === "string" || typeof raw === "number") return raw;
	if (Array.isArray(raw)) return raw.map(normalizeItem);
	if (typeof raw === "object") {
		const obj = raw as Record<string, unknown>;
		if (typeof obj.type === "string" && "value" in obj) return normalizeByType(obj.type, obj.value);
		if ("value" in obj) return normalizeFieldValue(obj.value);
		if ("code" in obj) return normalizeItem(obj);
	}
	throw new KqlxError("INVALID_VALUE", `値として扱えない形です: ${JSON.stringify(raw)}`);
}

function normalizeByType(type: string, value: unknown): QueryValue {
	if (NUMERIC_TYPES.has(type)) {
		if (value === null || value === undefined || value === "") return null;
		return typeof value === "string" && isNumeric(value) ? Number(value) : (value as Scalar);
	}
	if (ENTITY_LIST_TYPES.has(type) || type === "FILE") {
		return Array.isArray(value) ? value.map(normalizeItem) : [];
	}
	if (type === "CREATOR" || type === "MODIFIER") {
		return value === null || value === undefined ? null : normalizeItem(value);
	}
	if (type === "RICH_TEXT" && typeof value === "string") {
		return stripHtml(value);
	}
	if (type === "SUBTABLE") {
		throw new KqlxError("INVALID_VALUE", "テーブルそのものは値として扱えません。テーブル内のフィールドコードを指定してください");
	}
	return normalizeFieldValue(value);
}

/** リッチエディターの値（HTML）から文字だけを取り出す */
function stripHtml(html: string): string {
	return html
		.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

/** 配列の要素1つ。{ code } はコード、{ name }（添付ファイル）はファイル名にする */
function normalizeItem(item: unknown): Scalar {
	if (item === null || item === undefined) return null;
	if (typeof item === "string" || typeof item === "number") return item;
	if (typeof item === "object") {
		const obj = item as Record<string, unknown>;
		if (typeof obj.code === "string") return obj.code;
		if (typeof obj.name === "string") return obj.name;
	}
	throw new KqlxError("INVALID_VALUE", `値として扱えない形です: ${JSON.stringify(item)}`);
}

// ---------------------------------------------------------------------------
// レコードからフィールドの値を読む
// ---------------------------------------------------------------------------

/** テーブルの行の選び方。テーブルのフィールドコード → 選んだ行（行が1つも無いテーブルは null） */
export type RowSelection = ReadonlyMap<string, Readonly<Record<string, unknown>> | null>;

/** フィールドがレコードのどこにあるか */
type FieldLocation =
	| { kind: "record" }
	| { kind: "subtable"; table: string; rows: ReadonlyArray<Readonly<Record<string, unknown>>> }
	| { kind: "missing" };

/**
 * フィールドの値を「候補の一覧」として読む。条件は、候補のどれかが満たせば真になる。
 * - 通常のフィールド … [値]。複数値のフィールドはその要素（未選択なら [null]）
 * - テーブル内のフィールド … rows で選んだ行の値。rows が無ければ全行の値
 * - レコードに無いフィールド … [null]
 */
export function readField(record: KintoneRecord, ref: FieldRef, rows?: RowSelection): Scalar[] {
	const at = locateField(record, ref);
	switch (at.kind) {
		case "record":
			return toCandidates(normalizeFieldValue(record[ref.code]));
		case "subtable": {
			const selected = rows?.get(at.table);
			if (selected === null) return [];
			const from = selected ? [selected] : at.rows;
			return from.flatMap(row => Object.hasOwn(row, ref.code) ? toCandidates(normalizeFieldValue(row[ref.code])) : [null]);
		}
		case "missing":
			return [null];
	}
}

/**
 * フィールドの場所を探す。レコードの直下に無ければテーブルの中を探す。
 * 行が1つも無いテーブルは中のフィールドが分からないので、どのテーブルにも見つからなければ
 * 行の無いテーブルのフィールドとみなす（Kintone から取得したレコードには全フィールドが入っているため）。
 */
export function locateField(record: KintoneRecord, ref: FieldRef): FieldLocation {
	if (ref.relatedRecord !== null) {
		throw new KqlxError(
			"NOT_EVALUABLE",
			`関連レコードのフィールド ${ref.relatedRecord}.${ref.code} は手元では判定できません（Kintone から取得したレコードに値が入っていないため）`,
			ref.span,
		);
	}
	if (Object.hasOwn(record, ref.code)) return { kind: "record" };

	let emptyTable: string | null = null;
	for (const [table, raw] of Object.entries(record)) {
		const rows = subtableRows(raw);
		if (!rows) continue;
		if (rows.some(row => Object.hasOwn(row, ref.code))) return { kind: "subtable", table, rows };
		if (rows.length === 0) emptyTable ??= table;
	}
	return emptyTable !== null ? { kind: "subtable", table: emptyTable, rows: [] } : { kind: "missing" };
}

/**
 * レコードの値に付いている型。
 * - `{ type, subtable }` … 型が付いている（`{ A: { type, value } }`）。型が無ければ type は null
 * - null … 値が無い（レコードに無い・行の無いテーブル・関連レコードのフィールド）
 */
export function fieldTypeInRecord(record: KintoneRecord, ref: FieldRef): { type: string | null; subtable: boolean } | null {
	if (ref.relatedRecord !== null) return null;
	const at = locateField(record, ref);
	switch (at.kind) {
		case "record":
			return { type: typeOfRaw(record[ref.code]), subtable: false };
		case "subtable": {
			const row = at.rows.find(r => Object.hasOwn(r, ref.code));
			return row ? { type: typeOfRaw(row[ref.code]), subtable: true } : null;
		}
		case "missing":
			return null;
	}
}

function typeOfRaw(raw: unknown): string | null {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
	const type = (raw as { type?: unknown }).type;
	return typeof type === "string" ? type : null;
}

function toCandidates(value: QueryValue): Scalar[] {
	if (!Array.isArray(value)) return [value as Scalar];
	return value.length > 0 ? [...value] : [null];
}

/** テーブルなら各行のフィールド一覧を返す。テーブルでなければ null */
function subtableRows(raw: unknown): Array<Record<string, unknown>> | null {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
	const obj = raw as Record<string, unknown>;
	if (!Array.isArray(obj.value)) return null;
	const isRow = (r: unknown) =>
		r !== null && typeof r === "object" && "value" in r &&
		typeof (r as { value: unknown }).value === "object" && !Array.isArray((r as { value: unknown }).value);
	if (obj.type !== "SUBTABLE" && (obj.value.length === 0 || !obj.value.every(isRow))) return null;
	return obj.value.filter(isRow).map(r => (r as { value: Record<string, unknown> }).value);
}
