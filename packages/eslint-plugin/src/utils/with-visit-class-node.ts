import { RuleContext } from '@typescript-eslint/utils/ts-eslint'
import resolveClassNode from './resolve-class-node'
import { TSESTree } from '@typescript-eslint/utils'
import type { MasterCSSToolingSession } from '@master/css-tooling'

export default function withVisitClassNode(
  visit: (node: TSESTree.Node, resolved: ReturnType<typeof resolveClassNode>) => void,
  context: RuleContext<any, any[]>,
  lintSession: Pick<MasterCSSToolingSession, 'tokenizeClassList' | 'decodeHTMLAttribute'>,
  ignoredKeys?: RegExp
) {
  /** Whether a property value is a class list rather than the condition of its key. */
  const holdsClasses = (node): boolean => {
    switch (node?.type) {
      case 'Literal':
        return typeof node.value !== 'boolean'
      case 'TemplateLiteral':
      case 'ArrayExpression':
      case 'ObjectExpression':
        return true
      case 'ConditionalExpression':
        return holdsClasses(node.consequent) || holdsClasses(node.alternate)
      case 'LogicalExpression':
        return holdsClasses(node.right)
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
        return holdsClasses(node.expression)
      default:
        return false
    }
  }
  const visitNode = (node, nested = false) => {
    if (!node) return
    switch (node.type) {
      case 'BinaryExpression':
      case 'Identifier':
        return
      case 'TemplateLiteral':
        node.expressions?.forEach((expression) => visitNode(expression))
        node.quasis.forEach((quasi) => visitNode(quasi))
        return
      case 'JSXExpressionContainer':
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
        visitNode(node.expression)
        return
      case 'ConditionalExpression':
        visitNode(node.consequent)
        visitNode(node.alternate)
        return
      case 'ArrayExpression':
        node.elements.forEach((el) => {
          visitNode(el)
        })
        return
      case 'SpreadElement':
        visitNode(node.argument, nested)
        return
      case 'LogicalExpression':
        // The left side of `&&` is only a condition.
        if (node.operator !== '&&') visitNode(node.left)
        visitNode(node.right)
        return
      case 'ObjectExpression':
        node.properties.forEach((prop) => {
          visitNode(prop, nested)
        })
        return
      case 'Property': {
        if (node.shorthand) return
        // Keys such as cva's compoundVariants and defaultVariants hold variant names, not classes.
        const key = node.key?.type === 'Identifier' ? node.key.name : node.key?.value
        if (ignoredKeys && typeof key === 'string' && ignoredKeys.test(key)) return
        if (holdsClasses(node.value)) {
          visitNode(node.value, true)
        } else if (!nested && node.key.type === 'Literal') {
          // `clsx({ 'flex p-md': active })`; the keys of a nested object, as in cva's
          // `variants: { size: { '2xl': … } }`, are names.
          visitNode(node.key)
        }
        return
      }
      default:
        const resolved = resolveClassNode(node, context, lintSession)
        if (!resolved) return
        visit(node, resolved)
    }
  }
  return (node) => visitNode(node)
}
