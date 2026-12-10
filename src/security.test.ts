import { StyleSheet } from '.';
import { render } from './render';
import { css, testCSS } from './utils/test-css';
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

test('render keeps </style> inside the stylesheet', () => {
    const result = render('<html><head></head><body><p class="content:\'</style><script>alert(1)</script>\'"></p></body></html>', { StyleSheet });
    expect(result.css).toBe('.content\\:\\\'\\<\\/style\\>\\<script\\>alert\\(1\\)\\<\\/script\\>\\\'{content:\'<\\/style><script>alert(1)<\\/script>\'}');
    const head = result.html.slice(0, result.html.indexOf('</head>'));
    expect(head.match(/<\/style/gi)).toHaveLength(1);
});

test('render inserts CSS with $ replacement patterns verbatim', () => {
    const result = render('<html><head></head><body><p class="content:\'$`$&\'"></p></body></html>', { StyleSheet });
    expect(result.html).toContain('<head><style id="master-css">' + result.css + '</style>');
});

test('rules that would style elements outside their class are ignored', () => {
    for (const className of [
        '*,*_{bg:red}',
        'input[value^=a],_{bg:url(//x)}',
        '*:not(_{hide}:is(*))',
        'bg:red:hover,*',
        'hide_:is(*),*',
        '@supports_(display:grid){*{color:red}',
        'hide@supports_(x){*{color:red}',
        'hide@x;y_(a)',
        'bg:red_/*',
        'content:\'x\'}*{color:red',
        'content:\'x',
        'f:red_[a=\'x',
    ]) {
        expect(css(className)).toBe('');
    }
});

test('selector, group and query syntax stays the same', () => {
    testCSS('{my:0;flex:1}_.code', '.\\{my\\:0\\;flex\\:1\\}_\\.code .code{margin-top:0rem;margin-bottom:0rem;flex:1}');
    testCSS('b:1|solid|gray-90_:where(td,th)', '.b\\:1\\|solid\\|gray-90_\\:where\\(td\\,th\\) :where(td,th){border:0.0625rem solid #f4f4f6}');
    testCSS('display:grid@supports_(display:grid)', '@supports  (display:grid){.display\\:grid\\@supports_\\(display\\:grid\\){display:grid}}');
    testCSS('hide@<md&landscape', '@media (max-width:1023.98px) and (orientation:landscape){.hide\\@\\<md\\&landscape{display:none}}');
    testCSS('content:\'a,b\'', '.content\\:\\\'a\\,b\\\'{content:\'a,b\'}');
    testCSS('content:\'{_}\'', '.content\\:\\\'\\{_\\}\\\'{content:\'{_}\'}');
    testCSS('bg:red_:is(\\\'a_b\\\',.c)', '.bg\\:red_\\:is\\(\\\\\\\'a_b\\\\\\\'\\,\\.c\\) :is(\\\'a_b\\\',.c){background-color:#d11a1e}');
    testCSS('f:red[data-x=\'a_b\']', '.f\\:red\\[data-x\\=\\\'a_b\\\'\\][data-x=\'a_b\']{color:#d11a1e}');
    testCSS('{bg:red;f:white}:hover', '.\\{bg\\:red\\;f\\:white\\}\\:hover:hover{background-color:#d11a1e;color:#ffffff}');
});
