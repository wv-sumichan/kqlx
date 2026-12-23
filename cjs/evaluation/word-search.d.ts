interface Token {
    kind: "word" | "text";
    value: string;
}
/** 値が like のパターンに一致するか */
export declare function matchesWordSearch(value: string, pattern: string): boolean;
/**
 * 英数字の単語と、日本語などの文字の並びに分ける。記号・空白は区切りとして捨てる。
 * 正規化（小文字化）した文字列に使う。1文字ずつ見て分ける（正規表現より速いため）。
 *   - a-z 0-9 _ # + が続く部分は英数字の単語
 *   - ASCII 以外の文字（\p{L}）が続く部分は日本語などの並び。数字（アラビア文字の数字など）は含めない
 *   - サロゲートペアの文字（𠮷 など）は区切り
 * Lucene の CJKTokenizer（文字を UTF-16 の1単位ずつ見る）と同じ分け方。
 */
export declare function tokenize(s: string): Token[];
export {};
//# sourceMappingURL=word-search.d.ts.map