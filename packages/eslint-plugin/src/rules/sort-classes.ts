import defineVisitors from '../utils/define-visitors'
import resolveContext from '../utils/resolve-context'
import createRule from '../create-rule'
import reportLintDiagnostics from '../utils/report-lint-diagnostics'
import defineSourceVisitors, { shouldUseSourceVisitors } from '../utils/define-source-visitors'
import { createMasterCSSLintDiagnostics } from '@master/css-tooling/lint'
import withContextRelease from '../utils/with-context-release'

export default createRule({
  name: 'sort-classes',
  meta: {
    type: 'layout',
    fixable: 'code',
    docs: {
      description: 'Sort Master CSS classes'
    },
    messages: {
      invalidClassOrder: '{{message}}',
    },
    schema: []
  },
  defaultOptions: [],
  create: function (context) {
    const { settings, tooling, release } = resolveContext(context)
    if (shouldUseSourceVisitors(context)) {
      return withContextRelease(
        defineSourceVisitors({ context, settings, tooling, ruleId: 'sort-classes' }),
        release
      )
    }
    return withContextRelease(defineVisitors({ context, settings, tooling }, (node, resolved) => {
      const { nodes } = resolved
      if (nodes.length <= 1) return
      const diagnostics = createMasterCSSLintDiagnostics(
        tooling.analyzeLintClassList(resolved.analysisText ?? resolved.raw, resolved.classValues).diagnostics
          .filter(({ ruleId }) => ruleId === 'sort-classes')
      )
      reportLintDiagnostics(
        context,
        node,
        resolved,
        diagnostics
      )
    }), release)
  },
})
