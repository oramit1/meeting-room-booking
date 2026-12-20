import { useTestDatabaseEnv } from './test-env.js';

// Runs in each test worker before the test file imports the app.
useTestDatabaseEnv();
