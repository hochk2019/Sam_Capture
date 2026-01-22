export default {
    testEnvironment: 'jsdom',
    testMatch: ['**/tests/unit/**/*.test.js'],
    moduleFileExtensions: ['js'],
    transform: {},
    collectCoverageFrom: [
        'utils/**/*.js',
        'popup/**/*.js',
        'content/**/*.js',
        '!**/node_modules/**',
        '!**/lib/**'
    ],
    coverageDirectory: 'coverage',
    coverageReporters: ['text', 'lcov'],
    setupFilesAfterEnv: ['<rootDir>/tests/setup.js']
};
