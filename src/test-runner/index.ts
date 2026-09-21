/**
 * CBOR Test Runner
 * Main test execution engine for validating CBOR encoder/decoder implementations
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  CBORTestCase,
  CBOREncoder,
  TestRunnerConfig,
  TestResult,
  TestSuiteResults,
  TestRunResults,
  TestCategory
} from './types';
import { TestValidator } from './validator';
import { TestReporter } from './reporter';

export class CBORTestRunner {
  private encoder: CBOREncoder;
  private config: TestRunnerConfig;
  private validator: TestValidator;
  private reporter: TestReporter;

  constructor(encoder: CBOREncoder, config: Partial<TestRunnerConfig> = {}) {
    this.encoder = encoder;
    this.config = {
      testRoundTrip: true,
      testCanonical: false,
      timeout: 5000,
      failFast: false,
      verbose: false,
      ...config
    };
    this.validator = new TestValidator();
    this.reporter = new TestReporter();
  }

  /**
   * Load test cases from a JSON file
   */
  private loadTestFile(filePath: string): CBORTestCase[] {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(content);
      return data.testCases || [];
    } catch (error) {
      throw new Error(`Cannot load fixture ${filePath}: ${(error as Error).message}`);
    }
  }

  /**
   * Load all test files from a directory
   */
  private loadTestDirectory(dirPath: string): CBORTestCase[] {
    const tests: CBORTestCase[] = [];

    if (!fs.existsSync(dirPath)) {
      return tests;
    }

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      if (fs.statSync(path.join(dirPath, file)).isDirectory()) tests.push(...this.loadTestDirectory(path.join(dirPath, file)));
      else if (file.endsWith('.json')) {
        const filePath = path.join(dirPath, file);
        tests.push(...this.loadTestFile(filePath));
      }
    }

    return tests;
  }

  /**
   * Filter test cases based on configuration
   */
  private filterTests(tests: CBORTestCase[]): CBORTestCase[] {
    let filtered = tests;

    if (this.config.categories && this.config.categories.length > 0) {
      filtered = filtered.filter(t =>
        this.config.categories!.includes(t.category as TestCategory)
      );
    }

    if (this.config.tags && this.config.tags.length > 0) {
      filtered = filtered.filter(t =>
        t.tags && t.tags.some(tag => this.config.tags!.includes(tag))
      );
    }

    if (this.config.complexity && this.config.complexity.length > 0) {
      filtered = filtered.filter(t =>
        this.config.complexity!.includes(t.complexity)
      );
    }

    return filtered;
  }

  /** The SDK uses the same operation scorer and protocol as Docker. */
  private async runTest(testCase: CBORTestCase): Promise<TestResult> {
    const { runTest } = require('../../docker/runner/runner.js');
    const { toTyped, fromTyped, classifyError } = require('../../docker/shared/protocol.mjs');
    let decoded: unknown;
    const observed = await runTest({ name: this.encoder.name, host: 'in-process', port: 0, health: { protocolVersion: 3, profiles: this.encoder.profiles ?? ['permissive'] } }, testCase, {
      request: async (_host: string, _port: number, _method: string, route: string, body: any) => {
        try {
          if (route === '/decode') {
            decoded = this.encoder.decode(new Uint8Array(Buffer.from(body.hex, 'hex')), body.options);
            return { status: 200, body: { success: true, protocolVersion: 3, result: toTyped(decoded) } };
          }
          const input = testCase.operation === 'roundtrip' ? decoded : fromTyped(body.value);
          const output = body.options?.canonical && this.encoder.encodeCanonical ? this.encoder.encodeCanonical(input) : this.encoder.encode(input);
          return { status: 200, body: { success: true, hex: Buffer.from(output).toString('hex') } };
        } catch (error) {
          return { status: 200, body: { success: false, error: { code: classifyError(error), message: (error as Error).message } } };
        }
      }
    });
    return { ...observed, error: observed.error ? { type: observed.category, message: typeof observed.error === 'string' ? observed.error : observed.error.message } : undefined };
  }

  /**
   * Run a suite of tests
   */
  private async runTestSuite(category: string, tests: CBORTestCase[]): Promise<TestSuiteResults> {
    const startTime = Date.now();
    const results: TestResult[] = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;

    console.log(`\nRunning test suite: ${category} (${tests.length} tests)`);

    for (const test of tests) {
      if (this.config.failFast && failed > 0) {
        skipped = tests.length - results.length;
        break;
      }

      const result = await this.runTest(test);
      results.push(result);

      if (result.passed) {
        passed++;
      } else {
        failed++;
        if (!this.config.verbose) {
          console.log(`  ✗ ${test.id}: ${result.error?.message}`);
        }
      }
    }

    const duration = Date.now() - startTime;
    const coverage = tests.length > 0 ? (passed / tests.length) * 100 : 0;

    console.log(`  Results: ${passed} passed, ${failed} failed, ${skipped} skipped (${duration}ms)`);

    return {
      category,
      totalTests: tests.length,
      passed,
      failed,
      skipped,
      duration,
      tests: results,
      coverage
    };
  }

  /**
   * Run all tests
   */
  async runAllTests(testsDir?: string): Promise<TestRunResults> {
    const baseDir = testsDir || path.join(__dirname, '../../tests');
    const startTime = new Date();

    console.log('═══════════════════════════════════════════════════════');
    console.log('  CBOR Test Suite Runner');
    console.log('  Implementation:', this.encoder.name);
    if (this.encoder.version) {
      console.log('  Version:', this.encoder.version);
    }
    console.log('═══════════════════════════════════════════════════════');

    const suites: TestSuiteResults[] = [];

    if (!fs.existsSync(baseDir)) throw new Error(`Fixture directory does not exist: ${baseDir}`);
    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const tests = this.filterTests(this.loadTestDirectory(path.join(baseDir, entry.name)));
      if (tests.length) suites.push(await this.runTestSuite(entry.name, tests));
    }
    if (!suites.length) throw new Error('No tests selected');

    // Calculate summary
    const totalTests = suites.reduce((sum, s) => sum + s.totalTests, 0);
    const totalPassed = suites.reduce((sum, s) => sum + s.passed, 0);
    const totalFailed = suites.reduce((sum, s) => sum + s.failed, 0);
    const totalSkipped = suites.reduce((sum, s) => sum + s.skipped, 0);
    const totalDuration = suites.reduce((sum, s) => sum + s.duration, 0);
    const successRate = totalTests > 0 ? (totalPassed / totalTests) * 100 : 0;

    const results: TestRunResults = {
      timestamp: startTime,
      suites,
      summary: {
        totalTests,
        passed: totalPassed,
        failed: totalFailed,
        skipped: totalSkipped,
        duration: totalDuration,
        successRate
      },
      implementation: {
        name: this.encoder.name,
        version: this.encoder.version,
        features: this.encoder.features
      }
    };

    // Print summary
    console.log('\n═══════════════════════════════════════════════════════');
    console.log('  Summary');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`  Total Tests:   ${totalTests}`);
    console.log(`  Passed:        ${totalPassed} (${successRate.toFixed(2)}%)`);
    console.log(`  Failed:        ${totalFailed}`);
    console.log(`  Skipped:       ${totalSkipped}`);
    console.log(`  Duration:      ${totalDuration}ms`);
    console.log('═══════════════════════════════════════════════════════\n');

    return results;
  }

  /**
   * Run tests for a specific category
   */
  async runCategory(category: TestCategory | string, testsDir?: string): Promise<TestSuiteResults> {
    const baseDir = testsDir || path.join(__dirname, '../../tests');
    let dirPath: string;

    const categoryStr = category as string;
    if (categoryStr === 'edge_cases' || ['malformed', 'canonical', 'limits'].includes(categoryStr)) {
      dirPath = path.join(baseDir, 'edge_cases');
    } else if (['plutus-data', 'transactions', 'metadata', 'primitives'].includes(categoryStr)) {
      dirPath = path.join(baseDir, 'cardano');
    } else {
      dirPath = path.join(baseDir, 'core');
    }

    const tests = this.filterTests(this.loadTestDirectory(dirPath));
    return this.runTestSuite(categoryStr, tests);
  }
}

export * from './types';
export { TestValidator } from './validator';
export { TestReporter } from './reporter';
