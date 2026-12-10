import { css } from './utils/test-css';
import { transformSelectorUnderline } from './utils/transform-selector-underline';

const timeOf = (task: () => void) => {
    const start = Date.now();
    task();
    return Date.now() - start;
};

test('nested groups no longer take exponential time', () => {
    // 修補前 20 層約 3 秒，之後每多一層時間加倍
    expect(timeOf(() => css('{'.repeat(30) + '}'))).toBeLessThan(1000);
    expect(timeOf(() => css('{'.repeat(20000) + '}'))).toBeLessThan(1000);
    expect(timeOf(() => css('w:calc(' + '('.repeat(20000)))).toBeLessThan(1000);
});

test('long selectors are transformed in linear time', () => {
    expect(timeOf(() => css('bg:red:hover_' + '\\\'a'.repeat(50000)))).toBeLessThan(1000);
    expect(timeOf(() => css('bg:red' + '[a=\''.repeat(50000)))).toBeLessThan(1000);
});

test('the linear underline transform matches the previous split', () => {
    const legacySplit = /(\\'(?:.*?)[^\\]\\')(?=[*_>~+,)])|(\[[^=]+='(?:.*?)[^\\]'\])/;
    const legacy = (selector: string) => selector.split(legacySplit)
        .map((eachToken, i) => i % 3 ? eachToken : eachToken.replace(/\_/g, ' '))
        .join('');
    const alphabet = ['\\', '\'', '_', '[', ']', '=', '*', '>', '~', '+', ',', ')', 'a', '\n', String.fromCharCode(0x2028), '\\\'', '=\''];
    let seed = 1;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 20000; i++) {
        let selector = '';
        for (let length = 1 + Math.floor(random() * 24); length; length--) {
            selector += alphabet[Math.floor(random() * alphabet.length)];
        }
        expect(transformSelectorUnderline(selector)).toBe(legacy(selector));
    }
});

test('a class that fails to parse does not stop the others', () => {
    expect(css('{'.repeat(20000) + '} bg:red')).toBe('.bg\\:red{background-color:#d11a1e}');
});
