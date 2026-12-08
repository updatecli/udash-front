const pluginVue = require('eslint-plugin-vue')
const js = require('@eslint/js')
const globals = require('globals')

module.exports = [
  ...pluginVue.configs['flat/essential'],
  js.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        config: 'readonly',
      },
    },
    rules: {
      'vue/valid-v-slot': ['error', { allowModifiers: true }],
    },
  },
]
