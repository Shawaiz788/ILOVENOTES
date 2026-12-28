const expoConfig = require('eslint-config-expo/flat');

module.exports = [
  ...expoConfig,
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      'android/**',
      'ios/**',
      'dist/**',
      'public/pdfjs/**',
      'web-build/**',
      'jest.config.js',
      'babel.config.js',
      'eslint.config.js',
    ],
  },
  {
    settings: {
      react: {
        version: '19.3',
      },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Reanimated SharedValues (.value) and Gesture Handler worklets are intentionally mutable outside React render
    files: ['engine/rendering/SkiaPageCanvas*.tsx', 'features/editor/RulerOverlay.tsx'],
    rules: {
      'react-hooks/immutability': 'off',
      'react-hooks/refs': 'off',
    },
  },
];
