// ===========================================================================
// KQLX — エラーと診断結果
// ===========================================================================
/**
 * このライブラリが投げるエラー。種類は `code` で、クエリの中の位置は `span` で分かる。
 * `message` は日本語の説明で、位置は含まない。
 *
 * @example
 * ```ts
 * let error;
 * try { parse("在庫数 <"); } catch (e) { error = e; }
 *
 * [error instanceof KqlxError, error.code, error.span];
 * // → [true,"SYNTAX_ERROR",{"start":5,"end":5}]
 * ```
 *
 * @category エラー
 */
export class KqlxError extends Error {
    /** エラーの種類 */
    code;
    /** クエリの中の位置。分からないときは undefined */
    span;
    /** @internal */
    constructor(code, message, span) {
        super(message);
        this.name = "KqlxError";
        this.code = code;
        this.span = span;
    }
}
//# sourceMappingURL=errors.js.map