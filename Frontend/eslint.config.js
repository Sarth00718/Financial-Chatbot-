export default [
  {
    files: ['**/*.{jsx,js}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      local: {
        rules: {
          'jsx-uses': {
            create(context) {
              return {
                JSXOpeningElement(node) {
                  let tag = node.name
                  while (tag.type === 'JSXMemberExpression') tag = tag.object
                  if (/^[A-Z]/.test(tag.name)) context.sourceCode.markVariableAsUsed(tag.name, node)
                },
              }
            },
          },
        },
      },
    },
    rules: {
      'local/jsx-uses': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-debugger': 'error',
      'no-console': 'error',
      'no-const-assign': 'error',
      'no-redeclare': 'error',
      'no-duplicate-imports': 'error',
    },
  },
]
