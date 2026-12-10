import { css } from './utils/test-css';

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

test('a class that fails to parse does not stop the others', () => {
    expect(css('{'.repeat(20000) + '} bg:red')).toBe('.bg\\:red{background-color:#d11a1e}');
});
