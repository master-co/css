export type CssFragmentKind = 'selector' | 'prelude' | 'declarations';

const isNewline = (char: string) => char === '\n' || char === '\r' || char === '\f';

/**
 * 確認由 class 名稱組出的 CSS 片段無法跳出它所屬的規則。
 *
 * class 名稱可能來自不受信任的內容，產生的片段若含有區塊符號、註解或不成對的括號，
 * 就能結束目前的規則、吃掉後續規則，或讓選擇器不再限定於該 class。因此要求：
 * - 跳脫字元與字串必須完整，括號必須成對；
 * - 不得含有 `{`、`}` 或註解 `/*`；
 * - 選擇器與 at-rule 條件不得含有 `;`；
 * - 選擇器不得在最外層使用 `,`，否則逗號後的選擇器就不含該 class。
 */
export function isSafeCssFragment(fragment: string, kind: CssFragmentKind): boolean {
    const closers: string[] = [];
    for (let i = 0; i < fragment.length; i++) {
        const char = fragment[i];
        switch (char) {
            case '\\':
                i++;
                if (i >= fragment.length || isNewline(fragment[i])) {
                    return false;
                }
                break;
            case '\'':
            case '"':
                for (i++; ; i++) {
                    if (i >= fragment.length) {
                        return false;
                    }
                    const stringChar = fragment[i];
                    if (stringChar === char) {
                        break;
                    }
                    if (stringChar === '\\') {
                        i++;
                        if (i >= fragment.length) {
                            return false;
                        }
                    } else if (isNewline(stringChar)) {
                        return false;
                    }
                }
                break;
            case '/':
                if (fragment[i + 1] === '*') {
                    return false;
                }
                break;
            case '(':
                closers.push(')');
                break;
            case '[':
                closers.push(']');
                break;
            case ')':
            case ']':
                if (closers.pop() !== char) {
                    return false;
                }
                break;
            case '{':
            case '}':
                return false;
            case ';':
                if (kind !== 'declarations') {
                    return false;
                }
                break;
            case ',':
                if (kind === 'selector' && !closers.length) {
                    return false;
                }
                break;
        }
    }
    return !closers.length;
}
