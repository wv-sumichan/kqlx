import { type Declaration } from "../context.ts";
import { type Diagnostic } from "../errors.ts";
import { type TypePolicy } from "../fields/check.ts";
/**
 * クエリ文字列の問題点を一覧にする。例外は投げない。問題が無ければ空配列。
 *
 * 宣言を渡すと、`:変数`・コンテキスト関数の名前と、コンテキスト関数の引数の数・型（リテラルのもの）も確かめる。
 * 宣言の fields を渡すと、無いフィールドと、フィールドの型に合わない演算子・関数も確かめる。
 * 宣言を渡さなければ文法だけを確かめる。
 */
export declare function diagnoseQuery(src: string, declaration: Declaration | undefined, policy: TypePolicy): Diagnostic[];
//# sourceMappingURL=diagnose.d.ts.map