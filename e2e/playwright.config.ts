import { defineConfig, type ReporterDescription } from '@playwright/test';
import path from 'path';

import { namespaceE2EPath } from './run-config';

process.env['ALLURE_LABEL_epic'] ??= 'e2e';

const artifactsDir = namespaceE2EPath(path.join(__dirname, '../test-results/e2e'));
const allureResultsDir = namespaceE2EPath(path.join(__dirname, '../allure-results/e2e'));
const htmlReportDir = namespaceE2EPath(path.join(__dirname, '../playwright-report/e2e'));
const githubSummaryPath = process.env['GITHUB_STEP_SUMMARY'];
const retrySummaryReporters: ReporterDescription[] = githubSummaryPath
  ? [['./retry-summary-reporter.ts', { summaryPath: githubSummaryPath }]]
  : [];

export default defineConfig({
  testDir: path.join(__dirname, 'tests'),
  timeout: 120_000,
  globalSetup: path.join(__dirname, 'global-setup.ts'),
  reporter: [
    ['list'],
    [
      'html',
      {
        // Must be outside outputDir to avoid Playwright clearing artifacts
        outputFolder: htmlReportDir,
        open: 'never',
      },
    ],
    [
      'allure-playwright',
      {
        resultsDir: allureResultsDir,
      },
    ],
    ...retrySummaryReporters,
  ],
  outputDir: artifactsDir,
  use: {
    video:
      process.env['TERRARIUM_E2E_ATTACH_VIDEOS_ON_SUCCESS'] === '1' ? 'on' : 'retain-on-failure',
  },
  // Default to one worker locally; CI can override this with --workers.
  workers: 1,
  // Shard distribution at test level (not file level). Without this, Playwright
  // shards by file, and some spec files hold far more tests than others, so one
  // shard would do all the work while another barely runs anything. With
  // fullyParallel, tests are distributed individually → balanced shards.
  // workers=1 still keeps tests sequential within a shard; only the shard
  // assignment strategy changes.
  fullyParallel: true,
  // Retry once for tests that are sensitive to ordering / load (timing-driven
  // assertions about hook + file-watcher races). Tests that pass in isolation
  // but flake under serial load see this; the retry hides true flakes while
  // still surfacing genuinely broken tests.
  retries: 1,
});
