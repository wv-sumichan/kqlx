// ===========================================================================
// KQLX — 手元での判定
// ===========================================================================
// 値を埋め込んだ後（bind() の結果）の AST を、レコード1件ずつ判定する。
// フィールドの値は「候補の一覧」として読み（values.ts）、候補のどれかが満たせば真とする。
// 否定（!= / not in / not like / not @contains）は「どの候補も満たさない」とする。
//
// テーブル内のフィールドは行ごとに判定する（Kintone と同じ）。条件全体を満たす行が1つでもあれば真。
//   - `T_A in ("x") and T_B in (1)` は、同じ行で両方を満たす必要がある
//   - `T_A not in ("x")` は「x でない行がある」
//   - 行が1つも無いテーブルのフィールドを使う条件は、否定も含めて偽
//
// 比べ方はフィールドの型で決める。型はレコードの値（{ type, value }）、無ければコンテキストの fields から取る。
// 方針が typeMismatch: "error" なら、型に合わない演算子・関数をここでエラーにする。
// ===========================================================================

import type { Condition, FieldRef, Predicate, Operand, OrderItem } from "../ast.ts";
import type { Context, QueryValue, Scalar } from "../context.ts";
import { callContextFunction, isNumeric, lookupFunction } from "../context.ts";
import { KqlxError } from "../errors.ts";
import { evalBuiltin, builtinAsArg, IGNORED } from "./builtins.ts";
import { compare, isEmptyValue, sortCompare, type Comparable } from "./compare.ts";
import { fieldTypeInRecord, locateField, readField, type KintoneRecord, type RowSelection } from "./values.ts";
import type { FieldCapabilities, ValueKind } from "../fields/catalog.ts";
import { checkPredicate, resolveCapabilities, typeFromMap, type CapabilityLookup, type TypePolicy, type TypeProblem } from "../fields/check.ts";
import { operandsOf, predicatesOf } from "../analysis/locality.ts";
import { matchesWordSearch } from "./word-search.ts";

export function evaluateCondition(cond: Condition, record: KintoneRecord, ctx: Context, policy: TypePolicy): boolean {
	const lookup = capabilitiesInRecord(record, ctx, policy);
	if (policy.typeMismatch === "error") {
		for (const p of predicatesCached(cond)) {
			const problem = typeProblemOf(p, lookup);
			if (problem) throw new KqlxError(problem.code, problem.message, problem.span);
		}
	}
	const env: Env = { record, ctx, lookup };
	return rowSelections(cond, record).some(rows => evaluateWithRows(cond, env, rows));
}

/**
 * 条件1つの型の問題（無ければ undefined）。
 * レコードの型はたいてい揃っているので、直前と同じ型の組み合わせなら前の結果を使う。
 */
function typeProblemOf(p: Predicate, lookup: CapabilityLookup): TypeProblem | undefined {
	let memo = lastChecks.get(p);
	if (!memo) {
		const refs = operandsOf(p).filter((o): o is FieldRef => o.type === "FieldRef");
		memo = { refs, caps: null, problem: undefined };
		lastChecks.set(p, memo);
	}
	const caps = memo.refs.map(lookup);
	if (memo.caps && caps.every((c, i) => c === memo!.caps![i])) return memo.problem;
	memo.caps = caps;
	memo.problem = checkPredicate(p, lookup)[0];
	return memo.problem;
}

function predicatesCached(cond: Condition): Predicate[] {
	let list = predicateLists.get(cond);
	if (!list) predicateLists.set(cond, list = predicatesOf(cond));
	return list;
}

const predicateLists = new WeakMap<Condition, Predicate[]>();

const lastChecks = new WeakMap<Predicate, { refs: FieldRef[]; caps: Array<FieldCapabilities | null> | null; problem: TypeProblem | undefined }>();

interface Env {
	record: KintoneRecord;
	ctx: Context;
	lookup: CapabilityLookup;
}

/**
 * レコード1件の中で、フィールドの決まり（型）を引く。null なら型が分からず、見た目で比べる。
 * 値に付いている型を優先し、無ければコンテキストの fields を使う。
 */
function capabilitiesInRecord(record: KintoneRecord, ctx: Context, policy: TypePolicy): CapabilityLookup {
	const cache = new Map<FieldRef, FieldCapabilities | null>();
	return ref => {
		if (cache.has(ref)) return cache.get(ref)!;
		const fromMap = typeFromMap(ref, ctx.fields);
		const inRecord = fieldTypeInRecord(record, ref);
		let caps: FieldCapabilities | null;
		if (inRecord === null) {
			caps = fromMap ? resolveCapabilities(fromMap, policy) : null; // 値が無いので比べ方に影響しない
		} else if (inRecord.type === null) {
			caps = resolveCapabilities(fromMap ? { subtable: inRecord.subtable, ...fromMap } : { type: null, subtable: inRecord.subtable }, policy);
		} else {
			const info = fromMap?.type === inRecord.type ? { ...fromMap, subtable: inRecord.subtable } : { type: inRecord.type, subtable: inRecord.subtable };
			caps = resolveCapabilities(info, policy);
		}
		cache.set(ref, caps);
		return caps;
	};
}

function evaluateWithRows(cond: Condition, env: Env, rows: RowSelection): boolean {
	switch (cond.type) {
		case "AndExpr": return cond.operands.every(o => evaluateWithRows(o, env, rows));
		case "OrExpr":  return cond.operands.some(o => evaluateWithRows(o, env, rows));
		default:        return evaluatePredicate(cond, env, rows);
	}
}

/**
 * 条件が使うテーブルごとに1行ずつ選ぶ、すべての組み合わせ。
 * 行が無いテーブルは null（その行を使う条件は偽）として1通り数える。
 */
function rowSelections(cond: Condition, record: KintoneRecord): RowSelection[] {
	const tables = new Map<string, ReadonlyArray<Readonly<Record<string, unknown>>>>();
	for (const p of predicatesOf(cond)) {
		for (const o of operandsOf(p)) {
			if (o.type !== "FieldRef") continue;
			const at = locateField(record, o);
			if (at.kind === "subtable") tables.set(at.table, at.rows);
		}
	}
	let selections: Array<Map<string, Readonly<Record<string, unknown>> | null>> = [new Map()];
	for (const [table, rows] of tables) {
		const choices = rows.length > 0 ? rows : [null];
		selections = selections.flatMap(sel => choices.map(row => new Map(sel).set(table, row)));
	}
	return selections;
}

/** 行の無いテーブルのフィールドを使っているか */
function usesMissingRow(p: Predicate, record: KintoneRecord, rows: RowSelection): boolean {
	return operandsOf(p).some(o => {
		if (o.type !== "FieldRef") return false;
		const at = locateField(record, o);
		return at.kind === "subtable" && rows.get(at.table) === null;
	});
}

function evaluatePredicate(p: Predicate, env: Env, rows: RowSelection): boolean {
	const { record } = env;
	if (usesMissingRow(p, record, rows)) return false;
	const read = (o: Operand) => candidates(o, env, rows);
	switch (p.type) {
		case "Comparison": {
			const left = read(p.left);
			const right = read(p.right);
			if (left.includes(IGNORED) || right.includes(IGNORED)) return true;
			const op = p.op === "!=" ? "=" : p.op;
			const kind = comparisonKind(p.left, p.right, env);
			const hit = anyPair(left as Comparable[], right as Comparable[], (l, r) => compare(op, l, r, kind));
			return p.op === "!=" ? !hit : hit;
		}
		case "InExpr": {
			const values = p.values.flatMap(read);
			if (values.includes(IGNORED)) return true; // 優先する組織が無いときは条件を無視する
			const kind = env.lookup(p.field)?.kind ?? null;
			const hit = anyPair(read(p.field) as Comparable[], values as Comparable[], (c, v) => compare("=", c, v, kind));
			return p.op === "in" ? hit : !hit;
		}
		case "LikeExpr": {
			const patterns = read(p.pattern) as Comparable[];
			const hit = anyPair(readField(record, p.field, rows), patterns, (c, pat) => textMatch(matchesWordSearch, c, pat));
			return p.op === "like" ? hit : !hit;
		}
		case "ContainsExpr": {
			const patterns = read(p.pattern) as Comparable[];
			const hit = anyPair(readField(record, p.field, rows), patterns, (c, pat) => textMatch(includesIgnoreCase, c, pat));
			return p.op === "@contains" ? hit : !hit;
		}
		case "IsExpr": {
			const empty = readField(record, p.field, rows).every(isEmptyValue);
			return p.op === "is" ? empty : !empty;
		}
	}
}

type Candidate = Comparable | typeof IGNORED;

function anyPair<A, B>(as: readonly A[], bs: readonly B[], test: (a: A, b: B) => boolean): boolean {
	return as.some(a => bs.some(b => test(a, b)));
}

/** 文字列どうしの判定。日付の関数の期間などは文字列でないので一致しない */
function textMatch(test: (value: string, pattern: string) => boolean, value: Comparable, pattern: Comparable): boolean {
	if (typeof pattern === "object" && pattern !== null) return false;
	if (typeof value === "object" && value !== null) return false;
	return test(String(value ?? ""), String(pattern ?? ""));
}

/** @contains の判定。大文字小文字を区別しない部分一致（全角半角は区別する） */
function includesIgnoreCase(value: string, pattern: string): boolean {
	return value.toLowerCase().includes(pattern.toLowerCase());
}

/** 比較の比べ方。フィールドの側の型で決める。フィールド同士で片方が文字列なら文字列として比べる */
function comparisonKind(left: Operand, right: Operand, env: Env): ValueKind | null {
	const l = left.type === "FieldRef" ? env.lookup(left)?.kind ?? null : undefined;
	const r = right.type === "FieldRef" ? env.lookup(right)?.kind ?? null : undefined;
	if (l === "text" || r === "text") return "text";
	return l ?? r ?? null;
}

/** 比較の片側を、候補の一覧にする */
function candidates(operand: Operand, env: Env, rows: RowSelection): Candidate[] {
	const { record, ctx } = env;
	switch (operand.type) {
		case "FieldRef": {
			const values = readField(record, operand, rows);
			// 型の無い値（{ A: "100" }）でも、数値の型なら数値として比べる
			if (env.lookup(operand)?.kind !== "number" || !values.some(v => typeof v === "string")) return values;
			return values.map(v => typeof v === "string" && isNumeric(v) ? Number(v) : v);
		}
		case "StringLiteral":
		case "NumberLiteral":
			return [operand.value];
		case "BuiltinFunctionCall":
			return [evalBuiltin(operand, ctx)];
		case "ContextFunctionCall": {
			const result = argValue(operand, record, ctx, rows);
			if (!Array.isArray(result)) return [result as Scalar];
			return result.length > 0 ? [...result] : [null]; // 空の配列は未選択とみなす
		}
		case "VariableRef":
			throw new KqlxError("INVALID_VALUE", ":変数 は評価の前に埋め込んでください（bind）", operand.span);
	}
}

/** コンテキスト関数に渡す引数。複数の値になるフィールドは配列で渡す */
function argValue(operand: Operand, record: KintoneRecord, ctx: Context, rows: RowSelection): QueryValue {
	switch (operand.type) {
		case "FieldRef": {
			const values = readField(record, operand, rows);
			return values.length === 1 ? values[0] : values;
		}
		case "BuiltinFunctionCall":
			return builtinAsArg(operand, ctx);
		case "ContextFunctionCall":
			return callContextFunction(
				operand.name,
				lookupFunction(operand.name, ctx, operand.span),
				operand.args.map(a => argValue(a, record, ctx, rows)),
				operand.span,
			);
		case "VariableRef":
			throw new KqlxError("INVALID_VALUE", ":変数 は評価の前に埋め込んでください（bind）", operand.span);
		default:
			return operand.value;
	}
}

// ---------------------------------------------------------------------------
// 並び替え
// ---------------------------------------------------------------------------

const RECORD_ID: OrderItem["field"] = { type: "FieldRef", code: "$id", relatedRecord: null };

/**
 * order by に従って並び替える（元の配列は変えない）。
 * 値が同じものは、Kintone と同じく $id の降順にする（$id が無いレコードどうしは元の順）。
 * orderBy が空なら全体が $id の降順になる。これは order by を省いたときの Kintone の並び順。
 * 数値の型のフィールドは、型の無い値（{ A: "100" }）でも数値として並べる。
 */
export function sortRecords<T extends KintoneRecord>(records: readonly T[], orderBy: OrderItem[], ctx: Context, policy: TypePolicy): T[] {
	const keyed = records.map(r => {
		const lookup = capabilitiesInRecord(r, ctx, policy);
		const keyOf = (field: FieldRef): Scalar => {
			const value = readField(r, field)[0] ?? null;
			return lookup(field)?.kind === "number" && typeof value === "string" && isNumeric(value) ? Number(value) : value;
		};
		return { r, keys: orderBy.map(item => keyOf(item.field)), id: keyOf(RECORD_ID) };
	});
	keyed.sort((a, b) => {
		for (const [i, item] of orderBy.entries()) {
			const c = sortCompare(a.keys[i], b.keys[i]);
			if (c !== 0) return item.direction === "asc" ? c : -c;
		}
		return sortCompare(b.id, a.id);
	});
	return keyed.map(k => k.r);
}
