const NOT_FOUND = -1;
const QUOTE_FOLLOWERS = '*_>~+,)';

// 以字元碼比較，原始碼與產物中就不會出現 U+2028、U+2029 這類會被舊解析器當成換行的字元
const isLineTerminator = (code: number) =>
    code === 0x0A || code === 0x0D || code === 0x2028 || code === 0x2029;

/**
 * 將選擇器中的 `_` 轉為空格，但保留 `\'…\'` 與 `[attr='…']` 內的 `_`。
 *
 * 結果與先前的
 * `selector.split(/(\\'(?:.*?)[^\\]\\')(?=[*_>~+,)])|(\[[^=]+='(?:.*?)[^\\]'\])/)`
 * 寫法一致，但改以預先計算的索引在線性時間內完成：
 * 舊寫法在找不到結尾時會從每個起點一路掃到字串尾端，
 * 超長的 class 名稱會造成二次方的計算時間並卡住主執行緒。
 */
export function transformSelectorUnderline(selector: string): string {
    const length = selector.length;
    const nextLineTerminator = new Int32Array(length + 1);
    const nextQuoteEnd = new Int32Array(length + 1);
    const nextAttributeEnd = new Int32Array(length + 1);
    const nextEquals = new Int32Array(length + 1);
    nextLineTerminator[length] = length;
    nextQuoteEnd[length] = nextAttributeEnd[length] = nextEquals[length] = NOT_FOUND;
    for (let i = length - 1; i >= 0; i--) {
        const char = selector[i];
        nextLineTerminator[i] = isLineTerminator(selector.charCodeAt(i)) ? i : nextLineTerminator[i + 1];
        nextEquals[i] = char === '=' ? i : nextEquals[i + 1];
        // `[^\\]\\'` 之後緊接 `*_>~+,)` 其中之一
        nextQuoteEnd[i] = char === '\\'
            && selector[i + 1] === '\''
            && i > 0 && selector[i - 1] !== '\\'
            && i + 2 < length && QUOTE_FOLLOWERS.includes(selector[i + 2])
            ? i
            : nextQuoteEnd[i + 1];
        // `[^\\]'\]`
        nextAttributeEnd[i] = char === '\''
            && selector[i + 1] === ']'
            && i > 0 && selector[i - 1] !== '\\'
            ? i
            : nextAttributeEnd[i + 1];
    }

    // `.*?` 不能跨越行終止字元，`[^\\]` 則可以，所以只檢查 [start, end - 2]
    const lazyEnd = (start: number, ends: Int32Array) => {
        if (start > length) {
            return NOT_FOUND;
        }
        const end = ends[start];
        return end !== NOT_FOUND && nextLineTerminator[start - 1] > end - 2
            ? end + 2
            : NOT_FOUND;
    };

    const matchAt = (start: number) => {
        if (selector[start] === '\\' && selector[start + 1] === '\'') {
            const end = lazyEnd(start + 3, nextQuoteEnd);
            if (end !== NOT_FOUND) {
                return end;
            }
        } else if (selector[start] === '[') {
            const equals = nextEquals[start + 1];
            if (equals !== NOT_FOUND && equals >= start + 2 && selector[equals + 1] === '\'') {
                return lazyEnd(equals + 3, nextAttributeEnd);
            }
        }
        return NOT_FOUND;
    };

    let result = '';
    let last = 0;
    for (let start = 0; start < length;) {
        const end = matchAt(start);
        if (end === NOT_FOUND) {
            start++;
        } else {
            result += selector.slice(last, start).replace(/_/g, ' ') + selector.slice(start, end);
            last = start = end;
        }
    }
    return result + selector.slice(last).replace(/_/g, ' ');
}
