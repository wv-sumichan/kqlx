import type { Context, Declaration } from "./context.ts";
import { type Diagnostic } from "./errors.ts";
import { type QueryInput } from "./syntax/parser.ts";
import { type Analysis } from "./analysis/analyze.ts";
import type { KintoneRecord } from "./evaluation/values.ts";
import { type KqlxOptions } from "./fields/check.ts";
/**
 * {@link filter} の第 4 引数。
 *
 * @category 実行時に使う
 */
export interface FilterOptions {
    /**
     * レコードを toPrefilter() のクエリで Kintone から取得した場合に true にする。
     * Kintone 側で判定済みの条件（トップレベルの and でつながった、Kintone に渡せる条件）を手元で判定し直さない。
     * 関連レコードのフィールドや like のように、手元では判定できない・近似になる条件を Kintone の判定に任せられる。
     * ただし、手元で判定する条件と同じテーブルを使う条件は、同じ行で満たすかを見るために判定し直す。
     * 既定は `false`（クエリ全体を手元で判定し直す）。
     */
    prefiltered?: boolean;
}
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
export declare class Kqlx {
    /** このインスタンスの方針。省略したオプションには既定値が入っている。書き換えはできない */
    readonly options: Readonly<Required<KqlxOptions>>;
    /**
     * @param options 型の扱いの方針。省略したものは既定値になる
     * @throws {@link KqlxError} オプションの名前か値が間違っているとき（`INVALID_OPTION`）
     */
    constructor(options?: KqlxOptions);
    /**
     * クエリ文字列の問題点を一覧にする。使い方は関数の `diagnose` と同じ。
     * `typeMismatch: "allow"` なら、型に合わない演算子・関数の `severity` が `warning` になる。
     *
     * @param src クエリ文字列
     * @param declaration 使ってよい `:変数`・`:関数` と、フィールドの型
     * @returns 問題点の一覧。問題が無ければ空の配列
     */
    diagnose(src: string, declaration?: Declaration): Diagnostic[];
    /**
     * クエリを Kintone に渡せるかを、3 段階で判定する。使い方は関数の `analyze` と同じ。
     * `typeMismatch: "allow"` で宣言の `fields` を渡すと、型に合わない条件も「Kintone に渡せない」と判定する。
     *
     * @param query クエリ文字列か AST
     * @param declaration フィールドの型（`fields` だけを使う）
     * @returns 判定と、渡せない箇所・手元で判定できない箇所
     */
    analyze(query: QueryInput, declaration?: Declaration): Analysis;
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
    filter<T extends KintoneRecord>(query: QueryInput, records: readonly T[], context?: Context, options?: FilterOptions): T[];
    /**
     * レコード 1 件が、クエリの条件を満たすかを判定する。使い方は関数の `match` と同じ。
     *
     * @param query クエリ文字列か AST
     * @param record 判定するレコード
     * @param context `:変数` の値や、フィールドの型など
     * @returns 条件を満たせば `true`
     */
    match(query: QueryInput, record: KintoneRecord, context?: Context): boolean;
    /**
     * Kintone から取得する件数を減らすためのクエリを作る。使い方は関数の `toPrefilter` と同じ。
     * `typeMismatch: "allow"` でコンテキストの `fields` を渡すと、型に合わない条件は外す（Kintone がエラーにするため）。
     *
     * @param query クエリ文字列か AST
     * @param context `:変数` の値や、フィールドの型など
     * @returns Kintone に渡すクエリと、手元の判定に要るフィールドコード
     */
    toPrefilter(query: QueryInput, context?: Context): {
        query: string;
        fields: string[];
    };
    /**
     * Kintone にそのまま渡せるクエリ文字列を作る。使い方は関数の `toKintoneQuery` と同じ。
     * `typeMismatch: "allow"` でコンテキストの `fields` を渡すと、型に合わない条件があるときも `NOT_PUSHABLE` になる。
     *
     * @param query クエリ文字列か AST
     * @param context `:変数` の値や、フィールドの型など
     * @returns `:変数` などの値を埋め込んだクエリ文字列
     */
    toKintoneQuery(query: QueryInput, context?: Context): string;
    /**
     * 値を埋め込む。`typeMismatch: "error"` でコンテキストの fields があれば、
     * レコードを見る前に型に合わない演算子・関数をエラーにする（レコードが0件でもエラーになる）。
     */
    private bindChecked;
    /** Kintone に渡せない理由。`typeMismatch: "allow"` なら、型に合わない条件も渡さない（Kintone がエラーにするため） */
    private localReasonTest;
    private pushableTest;
}
//# sourceMappingURL=kqlx.d.ts.map