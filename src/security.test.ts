import { css } from './utils/test-css';

test('a class that fails to parse does not stop the others', () => {
    expect(css('{'.repeat(20000) + '} bg:red')).toContain('.bg\\:red{background-color:#d11a1e}');
});
