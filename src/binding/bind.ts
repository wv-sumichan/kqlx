// ===========================================================================
// KQLX — :変数・コンテキスト関数の値を埋め込む
// ===========================================================================
// `:` の値はレコードによらずクエリ1回につき1回だけ決まるので、評価の前に値へ置き換える。
//   - `:変数` … コンテキストの値を読んで文字列・数値にする
//   - 引数が値だけの `:関数` … その場で呼んで結果を埋め込む
//   - 引数にフィールドを含む `:関数` … レコードごとに計算するので残す（引数の :変数 だけ埋め込む）
// あわせて、左辺が値で右辺がフィールドの比較（`"5" < A`）を `A > "5"` に入れ替える。
// ===========================================================================

import type {
	Query, Condition, Predicate, Comparison, CompOp, Operand, Value,
	LikePattern, VariableRef, ContextFunctionCall, Span,
} from "../ast.ts";
import type { Context, QueryValue } from "../context.ts";
import { callContextFunction, checkArgCount, lookupFunction } from "../context.ts";
import { KqlxError } from "../errors.ts";
import { usesFieldArgs } from "../analysis/locality.ts";
import { builtinAsArg } from "../evaluation/builtins.ts";
import { normalizeFieldValue } from "../evaluation/values.ts";
import { losesPrecision, numberToText } from "../syntax/numbers.ts";

export function bind(query: Query, ctx: Context): Query {
	return { ...query, condition: query.condition && bindCondition(query.condition, ctx) };
}

function bindCondition(cond: Condition, ctx: Context): Condition {
	if (cond.type === "AndExpr" || cond.type === "OrExpr") {
		return { ...cond, operands: cond.operands.map(o => bindCondition(o, ctx)) };
	}
	return bindPredicate(cond, ctx);
}

function bindPredicate(p: Predicate, ctx: Context): Predicate {
	switch (p.type) {
		case "Comparison":
			return flipIfValueOnLeft({
				...p,
				left: bindSingle(p.left, ctx),
				right: bindSingle(p.right, ctx),
			});
		case "InExpr":
			return { ...p, values: p.values.flatMap(v => bindOperand(v, ctx) as Value[]) };
		case "LikeExpr":
		case "ContainsExpr":
			return { ...p, pattern: bindLikePattern(p.pattern, ctx) };
		case "IsExpr":
			return p;
	}
}

const FLIPPED: Record<CompOp, CompOp> = { "=": "=", "!=": "!=", "<": ">", ">": "<", "<=": ">=", ">=": "<=" };

function flipIfValueOnLeft(c: Comparison): Comparison {
	if (c.left.type === "FieldRef" || c.right.type !== "FieldRef" || usesFieldArgs(c.left)) return c;
	return { ...c, left: c.right, op: FLIPPED[c.op], right: c.left };
}

function bindLikePattern(pattern: LikePattern, ctx: Context): LikePattern {
	const bound = bindSingle(pattern, ctx);
	if (bound.type === "NumberLiteral") return { type: "StringLiteral", value: bound.text ?? numberToText(bound.value), span: bound.span };
	if (bound.type === "StringLiteral" || bound.type === "FieldRef" || bound.type === "ContextFunctionCall") return bound;
	throw new KqlxError("INVALID_VALUE", "like / @contains の右辺は文字列になる値にしてください", pattern.span);
}

// ---------------------------------------------------------------------------
// 値の埋め込み
// ---------------------------------------------------------------------------

/** 値を埋め込む。配列の値（チェックボックスなど）は複数のリテラルになる */
function bindOperand(operand: Operand, ctx: Context): Operand[] {
	switch (operand.type) {
		case "VariableRef":
			return toLiterals(resolveVariable(operand, ctx), operand.span);
		case "ContextFunctionCall":
			if (usesFieldArgs(operand)) return [bindArgsOnly(operand, ctx)];
			return toLiterals(evalStatic(operand, ctx), operand.span);
		default:
			return [operand];
	}
}

/** 値が1つにならなければならない場所（比較・like）用 */
function bindSingle(operand: Operand, ctx: Context): Operand {
	const bound = bindOperand(operand, ctx);
	if (bound.length !== 1) {
		throw new KqlxError("INVALID_VALUE", "複数の値になる :変数・:関数 は in の中でしか使えません", operand.span);
	}
	return bound[0];
}

/** 引数にフィールドを含むコンテキスト関数。関数は残し、引数の :変数 などだけ埋め込む */
function bindArgsOnly(call: ContextFunctionCall, ctx: Context): ContextFunctionCall {
	const fn = lookupFunction(call.name, ctx, call.span);
	const countProblem = checkArgCount(call.name, fn, call.args.length);
	if (countProblem) throw new KqlxError("INVALID_ARGUMENT", countProblem, call.span);
	return { ...call, args: call.args.map(a => bindSingle(a, ctx)) };
}

/** レコードによらない値を計算する（:変数・値だけの :関数・Kintone の関数・リテラル） */
function evalStatic(operand: Operand, ctx: Context): QueryValue {
	switch (operand.type) {
		case "StringLiteral":
		case "NumberLiteral":
			return operand.value;
		case "BuiltinFunctionCall":
			return builtinAsArg(operand, ctx);
		case "VariableRef":
			return resolveVariable(operand, ctx);
		case "ContextFunctionCall":
			return callContextFunction(operand.name, lookupFunction(operand.name, ctx, operand.span), operand.args.map(a => evalStatic(a, ctx)), operand.span);
		case "FieldRef":
			throw new KqlxError("INVALID_VALUE", "ここにフィールドは書けません", operand.span);
	}
}

function resolveVariable(ref: VariableRef, ctx: Context): QueryValue {
	const vars = ctx.variables ?? {};
	if (!Object.hasOwn(vars, ref.name)) {
		throw new KqlxError("UNKNOWN_VARIABLE", `:${ref.name} がコンテキストの variables にありません`, ref.span);
	}
	const value = vars[ref.name];
	try {
		if (ref.field === null) return exactValue(value);
		if (value === null || typeof value !== "object" || Array.isArray(value)) {
			throw new KqlxError("INVALID_VALUE", `:${ref.name} はオブジェクトでないので .${ref.field} を読めません`, ref.span);
		}
		if (!Object.hasOwn(value, ref.field)) {
			throw new KqlxError("INVALID_VALUE", `:${ref.name} にフィールド ${ref.field} がありません`, ref.span);
		}
		return exactValue((value as Record<string, unknown>)[ref.field]);
	} catch (e) {
		if (e instanceof KqlxError && e.span === undefined) throw new KqlxError(e.code, e.message, ref.span);
		throw e;
	}
}

/** 数値にすると桁が落ちる値は、元の文字列のまま使う（Kintone は数値を文字列で書いても受け付ける） */
function exactValue(raw: unknown): QueryValue {
	const value = normalizeFieldValue(raw);
	const text = raw !== null && typeof raw === "object" ? (raw as { value?: unknown }).value : raw;
	return typeof value === "number" && typeof text === "string" && losesPrecision(text) ? text : value;
}

/** 値をリテラルにする。空の値（未選択の空配列を含む）は "" にする（Kintone では空を "" で表す） */
function toLiterals(value: QueryValue, span: Span | undefined): Value[] {
	const items = !Array.isArray(value) ? [value] : value.length > 0 ? value : [null];
	return items.map(v => {
		if (typeof v === "number" && Number.isFinite(v)) return { type: "NumberLiteral", value: v, span };
		if (typeof v === "string" || v === null) return { type: "StringLiteral", value: v ?? "", span };
		throw new KqlxError("INVALID_VALUE", `クエリに埋め込めない値です: ${typeof v === "number" ? v : JSON.stringify(v)}`, span);
	});
}
