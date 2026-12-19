import RuntimeLayer from './layer'

/** Tokens sit in this sublayer of `theme`, below the declarations written in `theme` itself. */
export const THEME_TOKENS_LAYER = 'theme.tokens'

export default class RuntimeThemeLayer extends RuntimeLayer {
  resourceText = ''

  get text() {
    return this.resourceText ? `@layer ${THEME_TOKENS_LAYER}{${this.resourceText}}` : ''
  }

  reset() {
    super.reset()
    this.resourceText = ''
  }
}
