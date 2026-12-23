import type { BuiltinFunctionCall, BuiltinFunctionName } from "../ast.ts";
export declare const DAYS_OF_WEEK: readonly ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
export declare function isBuiltinFunctionName(name: string): name is BuiltinFunctionName;
/** 引数が決まりどおりなら null、誤りがあればその説明を返す */
export declare function checkBuiltinArgs(call: BuiltinFunctionCall): string | null;
//# sourceMappingURL=builtin-functions.d.ts.map