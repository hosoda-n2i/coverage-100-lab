// ESLint rule: report expect() calls whose argument is made of constants only,
// e.g. expect(1).toBe(1). Such an expect does not check any value from the code under test.
//
// An argument counts as "constants only" when it contains no identifier, no function call
// and no property access. `undefined`, `NaN` and `Infinity` count as constants.
// Type-only syntax (`as Foo`, type arguments) is ignored.

const CONSTANT_IDENTIFIERS = new Set(['undefined', 'NaN', 'Infinity'])
const TS_EXPRESSION_WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
])
const SKIP_KEYS = new Set(['parent', 'loc', 'range', 'typeAnnotation', 'typeArguments', 'typeParameters', 'returnType'])

/** Returns true when the node refers to a value (identifier, call or property access). */
function usesValue(node) {
  if (node === null || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some(usesValue)
  if (typeof node.type !== 'string') return false
  switch (node.type) {
    case 'Identifier':
      return !CONSTANT_IDENTIFIERS.has(node.name)
    case 'JSXIdentifier':
    case 'JSXMemberExpression':
    case 'ThisExpression':
    case 'Super':
    case 'MetaProperty':
    case 'CallExpression':
    case 'NewExpression':
    case 'TaggedTemplateExpression':
    case 'ImportExpression':
    case 'MemberExpression':
    case 'ChainExpression':
    case 'AwaitExpression':
    case 'YieldExpression':
      return true
    case 'Property':
      // `{ a: 1 }`: a non-computed key is a name, not a reference.
      return (node.computed && usesValue(node.key)) || usesValue(node.value)
    case 'JSXAttribute':
      return usesValue(node.value)
    default:
      break
  }
  if (TS_EXPRESSION_WRAPPERS.has(node.type)) return usesValue(node.expression)
  if (node.type.startsWith('TS')) return false
  for (const key of Object.keys(node)) {
    if (SKIP_KEYS.has(key)) continue
    if (usesValue(node[key])) return true
  }
  return false
}

function isExpectCallee(callee) {
  if (callee.type === 'Identifier') return callee.name === 'expect'
  // expect.soft(x), expect.poll(fn)
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'expect' &&
    callee.property.type === 'Identifier' &&
    (callee.property.name === 'soft' || callee.property.name === 'poll')
  )
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'disallow expect() whose argument is made of constants only' },
    schema: [],
    messages: {
      constantExpect: 'expect の引数が定数だけで、実装の値を含んでいません。',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isExpectCallee(node.callee)) return
        if (node.arguments.some(usesValue)) return
        context.report({ node, messageId: 'constantExpect' })
      },
    }
  },
}
