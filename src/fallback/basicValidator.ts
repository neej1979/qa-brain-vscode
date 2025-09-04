/**
 * Basic TypeScript validator that runs when Python server is unavailable
 * Provides essential governance checks without server dependency
 */

export interface Violation {
    rule: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    message: string;
    line?: number;
    column?: number;
    auto_fixable: boolean;
}

export class BasicValidator {
    private static patterns = {
        hardcodedCredentials: /(?:password|pwd|token|api_key|secret)\s*=\s*["'][^"']+['"]/gi,
        consoleLog: /console\.(log|debug|info|warn|error)/g,
        fixedWait: /(?:waitForTimeout|sleep|delay)\s*\(\s*\d+/g,
        forceClick: /\.click\s*\(\s*\{\s*force:\s*true/g,
        noAssertions: /^(?!.*expect\s*\().*$/s,
        noCleanup: /^(?!.*(?:afterEach|afterAll|finally)).*$/s
    };

    static validate(code: string): {
        violations: Violation[];
        risk_score: number;
        compliance_score: number;
        origin: string;
    } {
        const violations: Violation[] = [];
        
        // Check each pattern
        if (this.patterns.hardcodedCredentials.test(code)) {
            violations.push({
                rule: 'no_hardcoded_credentials',
                severity: 'critical',
                message: 'Hardcoded credentials detected. Use environment variables.',
                auto_fixable: true
            });
        }

        if (this.patterns.consoleLog.test(code)) {
            violations.push({
                rule: 'no_console_log',
                severity: 'medium',
                message: 'Remove console statements from tests',
                auto_fixable: true
            });
        }

        if (this.patterns.fixedWait.test(code)) {
            violations.push({
                rule: 'no_fixed_waits',
                severity: 'medium',
                message: 'Use smart waits instead of fixed timeouts',
                auto_fixable: true
            });
        }

        if (this.patterns.forceClick.test(code)) {
            violations.push({
                rule: 'force_click',
                severity: 'high',
                message: 'Avoid force clicking - wait for element to be ready',
                auto_fixable: true
            });
        }

        if (this.patterns.noAssertions.test(code)) {
            violations.push({
                rule: 'has_assertions',
                severity: 'critical',
                message: 'Test must have at least one assertion',
                auto_fixable: false
            });
        }

        if (this.patterns.noCleanup.test(code)) {
            violations.push({
                rule: 'has_cleanup',
                severity: 'high',
                message: 'Test should have cleanup (afterEach/afterAll)',
                auto_fixable: true
            });
        }

        // Calculate scores
        const severityWeights = {
            critical: 25,
            high: 15,
            medium: 10,
            low: 5
        };

        let risk_score = 0;
        violations.forEach(v => {
            risk_score += severityWeights[v.severity];
        });

        const compliance_score = Math.max(0, 100 - risk_score);

        return {
            violations,
            risk_score: Math.min(100, risk_score),
            compliance_score,
            origin: 'unknown'
        };
    }

    static fix(code: string, violations: Violation[]): {
        code: string;
        fixes_applied: string[];
    } {
        let fixedCode = code;
        const fixes_applied: string[] = [];

        violations.forEach(violation => {
            if (!violation.auto_fixable) return;

            switch (violation.rule) {
                case 'no_hardcoded_credentials':
                    fixedCode = fixedCode.replace(
                        this.patterns.hardcodedCredentials,
                        (match, p1) => `${p1} = process.env.TEST_${p1.toUpperCase()} || 'test'`
                    );
                    fixes_applied.push('Replaced hardcoded credentials');
                    break;

                case 'no_console_log':
                    fixedCode = fixedCode.replace(this.patterns.consoleLog, '// $&');
                    fixes_applied.push('Commented out console statements');
                    break;

                case 'no_fixed_waits':
                    fixedCode = fixedCode.replace(
                        /await\s+page\.waitForTimeout\((\d+)\)/g,
                        "await page.waitForLoadState('networkidle', { timeout: $1 })"
                    );
                    fixes_applied.push('Replaced fixed waits');
                    break;

                case 'has_cleanup':
                    if (fixedCode.includes('test.describe(')) {
                        const insertPos = fixedCode.indexOf('{', fixedCode.indexOf('test.describe(')) + 1;
                        const cleanup = "\n  test.afterEach(async ({ page }) => {\n    await page.close();\n  });\n";
                        fixedCode = fixedCode.slice(0, insertPos) + cleanup + fixedCode.slice(insertPos);
                        fixes_applied.push('Added cleanup block');
                    }
                    break;
            }
        });

        return { code: fixedCode, fixes_applied };
    }
}