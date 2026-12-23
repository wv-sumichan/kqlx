import type { Query, Condition } from "../ast.ts";
/**
 * AST をクエリ文字列に戻す。空白と括弧は整えた形になり、元の書き方は残らない。
 *
 * @param query {@link parse} で作ったか、手で組み立てた AST
 * @returns クエリ文字列
 *
 * @example
 * ```ts
 * stringify(parse("(在庫数<10)and(発注点>5)"));
 * // → "在庫数 < 10 and 発注点 > 5"
 * ```
 *
 * @category クエリの解析
 */
export declare function stringify(query: Query): string;
export declare function stringifyCondition(cond: Condition): string;
//# sourceMappingURL=stringify.d.ts.map