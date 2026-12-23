// ===========================================================================
// KQLX — フィールドの型と、条件の演算子・関数が合っているかを確かめる
// ===========================================================================
// 型の表（catalog.ts）と、利用する側が渡す「名前 → 型」から確かめる。
// diagnose（設定時）と filter / match / toPrefilter / toKintoneQuery（実行時）で同じ処理を使う。
// ===========================================================================

import type { FieldRef, Operand, Predicate, Span } from "../ast.ts";
import { KqlxError, type ErrorCode } from "../errors.ts";
import { capabilitiesOf, comparableKinds, type FieldCapabilities, type FieldTypeInfo, type FieldTypes, type Operator } from "./catalog.ts";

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

const DEFAULT_POLICY: TypePolicy = { unknownType: "text", typeMismatch: "error" };

/** オプションごとの使える値 */
const POLICY_VALUES: { readonly [K in keyof TypePolicy]: readonly TypePolicy[K][] } = {
	unknownType: ["text", "infer"],
	typeMismatch: ["error", "allow"],
};

/**
 * オプションを確かめ、省略されたもの（undefined を含む）を既定値で埋める。
 * 素の JS（window.KQLX）から使うと型検査が働かず、書き間違いが黙って別の動きになるので、ここでエラーにする。
 */
export function resolvePolicy(options: KqlxOptions): Readonly<TypePolicy> {
	for (const [name, value] of Object.entries(options)) {
		if (!Object.hasOwn(POLICY_VALUES, name)) {
			throw new KqlxError("INVALID_OPTION", `オプション ${name} はありません。使えるのは ${Object.keys(POLICY_VALUES).join(" と ")} です`);
		}
		const allowed: readonly unknown[] = POLICY_VALUES[name as keyof TypePolicy];
		if (value !== undefined && !allowed.includes(value)) {
			const given = typeof value === "string" ? `"${value}"` : String(value);
			throw new KqlxError("INVALID_OPTION", `オプション ${name} に ${given} は使えません。使えるのは ${allowed.map(v => `"${v}"`).join(" か ")} です`);
		}
	}
	return Object.freeze({
		unknownType: options.unknownType ?? DEFAULT_POLICY.unknownType,
		typeMismatch: options.typeMismatch ?? DEFAULT_POLICY.typeMismatch,
	});
}

/** 型の無い値。テーブル内かどうかなどは分かる */
interface UntypedInfo extends Omit<FieldTypeInfo, "type"> {
	type: null;
}

/**
 * 型の情報から、判定に使う決まりを決める。null なら確かめない（見た目で比べる）。
 * 表に無い型と型の無い値は、方針に従って文字列（1行）とみなすか、確かめない。
 */
export function resolveCapabilities(info: FieldTypeInfo | UntypedInfo, policy: TypePolicy): FieldCapabilities | null {
	// レコードごと・フィールドごとに呼ばれるので、同じ型の情報には同じ結果を返す
	let cache = resolved.get(policy);
	if (!cache) resolved.set(policy, cache = new Map());
	const key = `${info.type ?? "\0"}${info.subtable ? "|s" : ""}${info.related ? "|r" : ""}${info.format ? `|f${info.format}` : ""}${info.presetEntities ? "|e" : ""}`;
	let caps = cache.get(key);
	if (caps === undefined) {
		caps = resolveUncached(info, policy);
		cache.set(key, caps);
	}
	return caps;
}

const resolved = new WeakMap<TypePolicy, Map<string, FieldCapabilities | null>>();

function resolveUncached(info: FieldTypeInfo | UntypedInfo, policy: TypePolicy): FieldCapabilities | null {
	if (info.type !== null) {
		const known = capabilitiesOf(info);
		if (known) return known;
	}
	if (policy.unknownType === "infer") return null;
	const text = capabilitiesOf({ type: "SINGLE_LINE_TEXT", subtable: info.subtable, related: info.related })!;
	const what = info.type === null ? "型の無い値" : `型 ${info.type}`;
	return { ...text, label: `${what}。文字列（1行）とみなす` };
}

/** fields のキー。クエリに書く形のまま */
export function fieldKey(ref: FieldRef): string {
	return ref.relatedRecord === null ? ref.code : `${ref.relatedRecord}.${ref.code}`;
}

const RECORD_ID_TYPE: FieldTypeInfo = Object.freeze({ type: "__ID__" });

/** fields から型を引く。`$id` は渡されなくても分かる */
export function typeFromMap(ref: FieldRef, fields: FieldTypes | undefined): FieldTypeInfo | undefined {
	if (ref.code === "$id" && ref.relatedRecord === null) return RECORD_ID_TYPE;
	const key = fieldKey(ref);
	return fields && Object.hasOwn(fields, key) ? fields[key] : undefined;
}

// ---------------------------------------------------------------------------
// 確かめる
// ---------------------------------------------------------------------------

export interface TypeProblem {
	code: Extract<ErrorCode, "INVALID_OPERATOR" | "INVALID_FUNCTION" | "TYPE_MISMATCH">;
	message: string;
	span: Span | undefined;
}

/** フィールドの決まりを引く。null なら確かめない */
export type CapabilityLookup = (ref: FieldRef) => FieldCapabilities | null;

const FLIPPED: Record<string, Operator> = { "=": "=", "!=": "!=", "<": ">", ">": "<", "<=": ">=", ">=": "<=" };

/** 条件1つの演算子・関数が、フィールドの型に合っているかを確かめる */
export function checkPredicate(p: Predicate, lookup: CapabilityLookup): TypeProblem[] {
	const problems: TypeProblem[] = [];
	const span = p.span;

	const checkOperator = (field: FieldRef, op: Operator): FieldCapabilities | null => {
		const caps = lookup(field);
		if (caps && !caps.operators.includes(op) && !caps.extensionOperators.includes(op)) {
			problems.push({ code: "INVALID_OPERATOR", message: `${describe(field, caps)}には ${display(op)} を使えません`, span });
		}
		return caps;
	};
	const checkFunction = (field: FieldRef, caps: FieldCapabilities | null, value: Operand) => {
		if (!caps || value.type !== "BuiltinFunctionCall" || caps.functions.includes(value.name)) return;
		problems.push({ code: "INVALID_FUNCTION", message: `${describe(field, caps)}には ${value.name}() を使えません`, span: value.span ?? span });
	};

	switch (p.type) {
		case "Comparison": {
			// 左辺が値で右辺がフィールドなら、左右を入れ替えて確かめる（bind と同じ）
			const [field, op, value] =
				p.left.type === "FieldRef" ? [p.left, p.op as Operator, p.right] :
				p.right.type === "FieldRef" ? [p.right, FLIPPED[p.op], p.left] :
				[null, p.op as Operator, p.right];
			if (field === null) break;
			if (value.type === "FieldRef") {
				// フィールド同士は、比べられる型かを先に確かめる（演算子より分かりやすいため）
				const [caps, other] = [lookup(field), lookup(value)];
				if (caps && other && !comparableKinds(caps.kind, other.kind)) {
					problems.push({
						code: "TYPE_MISMATCH",
						message: `${describe(field, caps)}と${describe(value, other)}は比べられません`,
						span,
					});
					break;
				}
				checkOperator(field, op);
				checkOperator(value, FLIPPED[op]);
			} else {
				checkFunction(field, checkOperator(field, op), value);
			}
			break;
		}
		case "InExpr": {
			const caps = checkOperator(p.field, p.op);
			for (const v of p.values) checkFunction(p.field, caps, v);
			break;
		}
		case "LikeExpr":
		case "ContainsExpr":
		case "IsExpr":
			checkOperator(p.field, p.op);
			break;
	}
	return problems;
}

/** fields だけから決まりを引く（レコードを見ない。diagnose・toPrefilter・toKintoneQuery 用）。fields に無ければ確かめない */
export function lookupFromMap(fields: FieldTypes | undefined, policy: TypePolicy): CapabilityLookup {
	return ref => {
		const info = typeFromMap(ref, fields);
		return info ? resolveCapabilities(info, policy) : null;
	};
}

function describe(field: FieldRef, caps: FieldCapabilities): string {
	return `フィールド ${fieldKey(field)}（${caps.label}）`;
}

function display(op: Operator): string {
	return op === "is" ? "is empty" : op === "is not" ? "is not empty" : op;
}
