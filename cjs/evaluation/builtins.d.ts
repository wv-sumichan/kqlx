import type { BuiltinFunctionCall } from "../ast.ts";
import type { Context, Scalar } from "../context.ts";
/** 期間 [start, end)。値はエポックからのミリ秒 */
export interface Period {
    kind: "period";
    start: number;
    end: number;
    /** NOW() のような時点（1分間）。日付と比べるときは、日付をその日の UTC の 0:00 の時点にする */
    point?: true;
}
/** `PRIMARY_ORGANIZATION()` で優先する組織が無いとき。Kintone ではその条件を無視する */
export declare const IGNORED: unique symbol;
export declare function evalBuiltin(call: BuiltinFunctionCall, ctx: Context): Period | string | typeof IGNORED;
/**
 * コンテキスト関数の引数に Kintone の関数が書かれたときに渡す値。
 * 日付の期間は開始日（YYYY-MM-DD）、NOW() は日時（ISO 形式）にする。
 */
export declare function builtinAsArg(call: BuiltinFunctionCall, ctx: Context): Scalar;
export declare function dayPeriod(day: Date): Period;
//# sourceMappingURL=builtins.d.ts.map