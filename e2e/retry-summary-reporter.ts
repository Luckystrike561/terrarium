import fs from 'node:fs';

import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';

interface RetrySummaryOptions {
  summaryPath: string;
}

function describeRetriedTest(test: TestCase): string {
  const [, , file, ...titles] = test.titlePath();
  const retryOutcome = test.outcome() === 'flaky' ? 'passed' : 'failed';
  return `- ${retryOutcome} on its retry: \`${file}:${test.location.line}\` ${titles.join(' › ')}`;
}

/** Appends the tests that needed a retry to the run's summary page. */
export default class RetrySummaryReporter implements Reporter {
  private readonly summaryPath: string;
  private heading = 'End-to-end tests';
  private tests: TestCase[] = [];

  constructor({ summaryPath }: RetrySummaryOptions) {
    this.summaryPath = summaryPath;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    if (config.shard) {
      this.heading += `, shard ${config.shard.current} of ${config.shard.total}`;
    }
    this.tests = suite.allTests();
  }

  onEnd(): void {
    const startedTests = this.tests.filter((test) => test.results.length > 0);
    const retriedTests = this.tests.filter((test) => test.results.length > 1);
    const lines = [
      `## ${this.heading}`,
      '',
      `${startedTests.length} of ${this.tests.length} tests ran.`,
      '',
      ...(retriedTests.length > 0
        ? [`Needed a retry: ${retriedTests.length}`, '', ...retriedTests.map(describeRetriedTest)]
        : ['No test needed a retry.']),
      '',
    ];
    fs.appendFileSync(this.summaryPath, `${lines.join('\n')}\n`);
  }
}
