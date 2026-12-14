import parser from '@typescript-eslint/parser'
import plugin from '@typescript-eslint/eslint-plugin'

export default [{
  files: ['src/**/*.ts'],
  languageOptions: { parser },
  plugins: { '@typescript-eslint': plugin },
  rules: {
    'no-dupe-keys': 'error',
    'no-unreachable': 'error',
    '@typescript-eslint/no-duplicate-enum-values': 'error',
    '@typescript-eslint/no-non-null-asserted-optional-chain': 'error',
  },
}]
