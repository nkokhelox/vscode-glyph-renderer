import tseslint from 'typescript-eslint';

export default tseslint.config(
    ...tseslint.configs.recommended,
    {
        files: ['src/**/*.ts'],
        rules: {
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
            curly: 'warn',
            eqeqeq: 'warn',
        },
    },
    { ignores: ['dist/', 'out/', '.vscode-test/'] },
);
