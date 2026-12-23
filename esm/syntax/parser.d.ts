import type { Query } from "../ast.ts";
/**
 * クエリ文字列を解析して、AST（構文木）にする。
 *
 * 見るのは文法だけ。`:名前` が渡されているか、フィールドの型に合うかは {@link diagnose} で確かめる。
 *
 * @param src クエリ文字列
 * @returns クエリ全体の AST
 * @throws {@link KqlxError} 文法に誤りがあるとき（`SYNTAX_ERROR`）、Kintone の関数の引数に誤りがあるとき（`INVALID_ARGUMENT`）
 *
 * @example
 * ```ts
 * const query = parse("在庫数 < 10 order by $id desc limit 5");
 *
 * query.limit;
 * // → 5
 * ```
 *
 * @category クエリの解析
 */
export declare function parse(src: string): Query;
/**
 * クエリ文字列、または {@link parse} で作った AST。どちらを渡しても同じ結果になる。
 * 同じクエリを何度も使うときは、先に `parse` しておくと解析が 1 回で済む。
 *
 * @category クエリの解析
 */
export type QueryInput = string | Query;
/** 文字列なら解析し、AST ならそのまま返す */
export declare function toQuery(query: QueryInput): Query;
//# sourceMappingURL=parser.d.ts.map