import { StyleSheet } from './';
import './polyfills/css-escape';

export function render(html: string, options: { StyleSheet: typeof StyleSheet }): {
    css: string,
    html: string
} {
    if (!html) {
        return {
            css: '',
            html
        };
    }
    const _StyleSheet = options.StyleSheet;
    const styleSheet = new _StyleSheet();
    const regexp = /\sclass="([^"]*)"/gm;
    let results: string[];
    while (results = regexp.exec(html)) {
        const classNames = results[1].replace(/\n/g, '').split(' ').filter(css => css);
        for (const eachClassName of classNames) {
            if (!(eachClassName in styleSheet.countOfName)) {
                styleSheet.findAndInsert(eachClassName);
                styleSheet.countOfName[eachClassName] = 1;
            }
        }
    }
    const css = styleSheet.styles.map(eachStyle => eachStyle.text).join('')
        /**
         * CSS 會被放進 <style>，值裡的 `</style>` 會提早結束元素並讓後續內容被當成 HTML。
         * `\/` 在 CSS 字串、url() 與識別字中都等於 `/`，所以改寫成 `<\/` 不會改變樣式。
         */
        .replace(/<\//g, '<\\/');
    return {
        css,
        html: html.includes('<head>')
            // 以函式取代，避免 CSS 中的 `$&`、`` $` ``、`$'` 被當成取代樣式
            ? html.replace('<head>', (head) => head + '<style id="master-css">' + css + '</style>')
            : html
    };
}