// ===========================================================================
// KQLX — 方針（オプション）を持つインスタンス
// ===========================================================================
// 型の扱いの方針はインスタンスごとに持つ。全体の設定は持たない。
// 同じ画面で KQLX を使うプラグインやカスタマイズが複数あっても（window.KQLX を共有していても）、
// 片方の設定がもう片方の判定を変えないようにするため。
//
// トップレベルの関数（filter など）は、既定の方針のインスタンスを使う。
// ===========================================================================
import { KqlxError } from "./errors.js";
import { toQuery } from "./syntax/parser.js";
import { stringify, stringifyCondition } from "./syntax/stringify.js";
import { bind } from "./binding/bind.js";
import { analyzeQuery, references } from "./analysis/analyze.js";
import { diagnoseQuery } from "./analysis/diagnose.js";
import { localReason, predicatesOf, pushableByShape, LOCAL_REASON_MESSAGES } from "./analysis/locality.js";
import { relax, residual } from "./kintone/split.js";
import { evaluateCondition, sortRecords } from "./evaluation/evaluate.js";
import { checkPredicate, lookupFromMap, resolvePolicy } from "./fields/check.js";
/** Kintone の REST API（複数のレコードを取得する）で指定できる limit の上限 */
const KINTONE_MAX_LIMIT = 500;
/**
 * 型の扱いの方針を変えて使うためのクラス。方針を変えないなら、トップレベルの関数（`filter` など）で足りる。
 *
 * 方針はインスタンスごとに持ち、全体の設定は無い。同じ画面のほかのプラグインの判定には影響しない。
 *
 * @example
 * ```ts
 * const kqlx = new Kqlx({ typeMismatch: "allow" });
 *
 * // 既定ではエラーになる「ドロップダウン = 値」も判定する
 * kqlx.match('状態 = "販売中"', { 状態: { type: "DROP_DOWN", value: "販売中" } });
 * // → true
 * ```
 *
 * @category 型の扱いを変える
 */
export class Kqlx {
    /** このインスタンスの方針。省略したオプションには既定値が入っている。書き換えはできない */
    options;
    /**
     * @param options 型の扱いの方針。省略したものは既定値になる
     * @throws {@link KqlxError} オプションの名前か値が間違っているとき（`INVALID_OPTION`）
     */
    constructor(options = {}) {
        this.options = resolvePolicy(options);
    }
    // -------------------------------------------------------------------------
    // 設定時
    // -------------------------------------------------------------------------
    /**
     * クエリ文字列の問題点を一覧にする。使い方は関数の `diagnose` と同じ。
     * `typeMismatch: "allow"` なら、型に合わない演算子・関数の `severity` が `warning` になる。
     *
     * @param src クエリ文字列
     * @param declaration 使ってよい `:変数`・`:関数` と、フィールドの型
     * @returns 問題点の一覧。問題が無ければ空の配列
     */
    diagnose(src, declaration) {
        return diagnoseQuery(src, declaration, this.options);
    }
    /**
     * クエリを Kintone に渡せるかを、3 段階で判定する。使い方は関数の `analyze` と同じ。
     * `typeMismatch: "allow"` で宣言の `fields` を渡すと、型に合わない条件も「Kintone に渡せない」と判定する。
     *
     * @param query クエリ文字列か AST
     * @param declaration フィールドの型（`fields` だけを使う）
     * @returns 判定と、渡せない箇所・手元で判定できない箇所
     */
    analyze(query, declaration) {
        const lookup = lookupFromMap(declaration?.fields, this.options);
        const allowsMismatch = this.options.typeMismatch === "allow" && declaration?.fields !== undefined;
        return analyzeQuery(toQuery(query), p => allowsMismatch && checkPredicate(p, lookup).length > 0 ? "TYPE_MISMATCH" : null);
    }
    // -------------------------------------------------------------------------
    // 実行時
    // -------------------------------------------------------------------------
    /**
     * レコードの配列を、クエリ全体で絞り込む。使い方は関数の `filter` と同じ。
     *
     * @typeParam T レコードの型
     * @param query クエリ文字列か AST
     * @param records 絞り込むレコード。この配列は変更しない
     * @param context `:変数` の値や、フィールドの型など
     * @param options 絞り込み方のオプション
     * @returns 絞り込んだ新しい配列
     */
    filter(query, records, context = {}, options = {}) {
        const bound = this.bindChecked(query, context);
        const conditionFor = options.prefiltered ? residual(bound.condition, this.pushableTest(context.fields)) : () => bound.condition;
        let result = records.filter(r => {
            const condition = conditionFor(r);
            return condition === null || evaluateCondition(condition, r, context, this.options);
        });
        // 切り出すときは、order by が無くても並びを決める必要がある（どのレコードが残るかが変わるため）
        const slices = bound.offset !== null || bound.limit !== null;
        if (bound.orderBy.length > 0 || slices)
            result = sortRecords(result, bound.orderBy, context, this.options);
        if (bound.offset !== null)
            result = result.slice(bound.offset);
        if (bound.limit !== null)
            result = result.slice(0, bound.limit);
        return result;
    }
    /**
     * レコード 1 件が、クエリの条件を満たすかを判定する。使い方は関数の `match` と同じ。
     *
     * @param query クエリ文字列か AST
     * @param record 判定するレコード
     * @param context `:変数` の値や、フィールドの型など
     * @returns 条件を満たせば `true`
     */
    match(query, record, context = {}) {
        const { condition } = this.bindChecked(query, context);
        return condition === null || evaluateCondition(condition, record, context, this.options);
    }
    /**
     * Kintone から取得する件数を減らすためのクエリを作る。使い方は関数の `toPrefilter` と同じ。
     * `typeMismatch: "allow"` でコンテキストの `fields` を渡すと、型に合わない条件は外す（Kintone がエラーにするため）。
     *
     * @param query クエリ文字列か AST
     * @param context `:変数` の値や、フィールドの型など
     * @returns Kintone に渡すクエリと、手元の判定に要るフィールドコード
     */
    toPrefilter(query, context = {}) {
        const bound = this.bindChecked(query, context);
        const relaxed = relax(bound.condition, this.pushableTest(context.fields));
        const used = references(bound).fields.filter(f => f.relatedRecord === null).map(f => f.code);
        return { query: relaxed ? stringifyCondition(relaxed) : "", fields: [...new Set(["$id", ...used])] };
    }
    /**
     * Kintone にそのまま渡せるクエリ文字列を作る。使い方は関数の `toKintoneQuery` と同じ。
     * `typeMismatch: "allow"` でコンテキストの `fields` を渡すと、型に合わない条件があるときも `NOT_PUSHABLE` になる。
     *
     * @param query クエリ文字列か AST
     * @param context `:変数` の値や、フィールドの型など
     * @returns `:変数` などの値を埋め込んだクエリ文字列
     */
    toKintoneQuery(query, context = {}) {
        const bound = this.bindChecked(query, context);
        const reasonOf = this.localReasonTest(context.fields);
        for (const p of predicatesOf(bound.condition)) {
            const reason = reasonOf(p);
            if (reason)
                throw new KqlxError("NOT_PUSHABLE", LOCAL_REASON_MESSAGES[reason], p.span);
        }
        if (bound.limit !== null && bound.limit > KINTONE_MAX_LIMIT) {
            throw new KqlxError("NOT_PUSHABLE", `Kintone に渡せる limit は ${KINTONE_MAX_LIMIT} までです（${bound.limit} があります）`);
        }
        return stringify(bound);
    }
    // -------------------------------------------------------------------------
    /**
     * 値を埋め込む。`typeMismatch: "error"` でコンテキストの fields があれば、
     * レコードを見る前に型に合わない演算子・関数をエラーにする（レコードが0件でもエラーになる）。
     */
    bindChecked(query, context) {
        const bound = bind(toQuery(query), context);
        if (this.options.typeMismatch === "error" && context.fields) {
            const lookup = lookupFromMap(context.fields, this.options);
            for (const p of predicatesOf(bound.condition)) {
                const [problem] = checkPredicate(p, lookup);
                if (problem)
                    throw new KqlxError(problem.code, problem.message, problem.span);
            }
        }
        return bound;
    }
    /** Kintone に渡せない理由。`typeMismatch: "allow"` なら、型に合わない条件も渡さない（Kintone がエラーにするため） */
    localReasonTest(fields) {
        if (this.options.typeMismatch !== "allow" || !fields)
            return localReason;
        const lookup = lookupFromMap(fields, this.options);
        return p => localReason(p) ?? (checkPredicate(p, lookup).length > 0 ? "TYPE_MISMATCH" : null);
    }
    pushableTest(fields) {
        if (this.options.typeMismatch !== "allow" || !fields)
            return pushableByShape;
        const reasonOf = this.localReasonTest(fields);
        return p => reasonOf(p) === null;
    }
}
//# sourceMappingURL=kqlx.js.map