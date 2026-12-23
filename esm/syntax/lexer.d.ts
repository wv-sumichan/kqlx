export type TokenKind = "STRING" | "NUMBER" | "LPAREN" | "RPAREN" | "COMMA" | "DOT" | "EQ" | "NEQ" | "GTE" | "LTE" | "GT" | "LT" | "AT" | "COLON" | "IDENT" | "EOF";
export interface Token {
    kind: TokenKind;
    /** STRING はエスケープを外した中身、それ以外は元の文字列 */
    value: string;
    start: number;
    end: number;
}
export declare function tokenize(src: string): Token[];
//# sourceMappingURL=lexer.d.ts.map