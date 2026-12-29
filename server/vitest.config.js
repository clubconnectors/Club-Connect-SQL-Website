import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        testTimeout: 30000,
        hookTimeout: 30000,
        include: ['tests/**/*.test.js'],
        reporters: ['verbose'],
        setupFiles: ['tests/setup.js'],
        // Sequential execution to avoid DB conflicts across suites
        singleThread: true,
    },
});
