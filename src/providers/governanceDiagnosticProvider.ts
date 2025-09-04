import * as vscode from 'vscode';
import { ServerManager } from '../server/serverManager';
import { VALIDATION_DEBOUNCE } from '../constants';

export class GovernanceDiagnosticProvider {
    private diagnosticCollection?: vscode.DiagnosticCollection;
    private serverManager: ServerManager;
    private validationTimeouts: Map<string, NodeJS.Timeout> = new Map();

    constructor(serverManager: ServerManager) {
        this.serverManager = serverManager;
    }

    activate(context: vscode.ExtensionContext, diagnosticCollection: vscode.DiagnosticCollection) {
        this.diagnosticCollection = diagnosticCollection;

        // Watch for document changes
        context.subscriptions.push(
            vscode.workspace.onDidChangeTextDocument(event => {
                if (this.isTestFile(event.document)) {
                    this.scheduleValidation(event.document);
                }
            }),
            vscode.workspace.onDidOpenTextDocument(document => {
                if (this.isTestFile(document)) {
                    this.validateDocument(document);
                }
            }),
            vscode.workspace.onDidSaveTextDocument(document => {
                if (this.isTestFile(document)) {
                    this.validateDocument(document);
                }
            })
        );

        // Validate all open test files
        vscode.workspace.textDocuments.forEach(document => {
            if (this.isTestFile(document)) {
                this.validateDocument(document);
            }
        });
    }

    private isTestFile(document: vscode.TextDocument): boolean {
        const fileName = document.fileName.toLowerCase();
        return fileName.endsWith('.spec.ts') || 
               fileName.endsWith('.spec.js') ||
               fileName.endsWith('.test.ts') ||
               fileName.endsWith('.test.js');
    }

    private scheduleValidation(document: vscode.TextDocument) {
        // Clear existing timeout
        const existingTimeout = this.validationTimeouts.get(document.uri.toString());
        if (existingTimeout) {
            clearTimeout(existingTimeout);
        }

        // Schedule new validation
        const timeout = setTimeout(() => {
            this.validateDocument(document);
            this.validationTimeouts.delete(document.uri.toString());
        }, VALIDATION_DEBOUNCE);

        this.validationTimeouts.set(document.uri.toString(), timeout);
    }

    async validateDocument(document: vscode.TextDocument) {
        if (!this.diagnosticCollection) {
            return;
        }

        const code = document.getText();
        const origin = this.detectOrigin(document);
        
        // Get validation results
        const validation = await this.serverManager.validateCode(code, origin);
        
        // Convert violations to diagnostics
        const diagnostics: vscode.Diagnostic[] = [];
        
        for (const violation of validation.violations) {
            const diagnostic = this.createDiagnostic(document, violation);
            if (diagnostic) {
                diagnostics.push(diagnostic);
            }
        }

        // Add summary diagnostic if high risk
        if (validation.risk_score > 70) {
            const range = new vscode.Range(0, 0, 0, 0);
            const diagnostic = new vscode.Diagnostic(
                range,
                `High risk score: ${validation.risk_score.toFixed(0)}% - Test needs review`,
                vscode.DiagnosticSeverity.Error
            );
            diagnostic.source = 'QA Brain';
            diagnostics.push(diagnostic);
        }

        // Set diagnostics
        this.diagnosticCollection.set(document.uri, diagnostics);
    }

    private detectOrigin(document: vscode.TextDocument): string {
        const text = document.getText();
        
        // Check for AI markers in comments
        const lines = text.split('\n').slice(0, 10); // Check first 10 lines
        for (const line of lines) {
            if (line.includes('Copilot')) return 'copilot';
            if (line.includes('Claude')) return 'claude';
            if (line.includes('ChatGPT') || line.includes('GPT')) return 'chatgpt';
        }

        return 'unknown';
    }

    private createDiagnostic(document: vscode.TextDocument, violation: any): vscode.Diagnostic | null {
        // Try to find the violation in the document
        const text = document.getText();
        let range: vscode.Range;

        if (violation.line !== null && violation.line !== undefined) {
            // Use provided line number
            const line = violation.line;
            range = new vscode.Range(line, 0, line, Number.MAX_VALUE);
        } else if (violation.matches && violation.matches.length > 0) {
            // Find first match
            const match = violation.matches[0];
            const index = text.indexOf(match);
            if (index !== -1) {
                const position = document.positionAt(index);
                range = new vscode.Range(
                    position,
                    document.positionAt(index + match.length)
                );
            } else {
                range = new vscode.Range(0, 0, 0, 0);
            }
        } else {
            // Default to first line
            range = new vscode.Range(0, 0, 0, 0);
        }

        const severityMap: Record<string, vscode.DiagnosticSeverity> = {
            'critical': vscode.DiagnosticSeverity.Error,
            'high': vscode.DiagnosticSeverity.Warning,
            'medium': vscode.DiagnosticSeverity.Information,
            'low': vscode.DiagnosticSeverity.Hint
        };

        const diagnostic = new vscode.Diagnostic(
            range,
            violation.message,
            severityMap[violation.severity] || vscode.DiagnosticSeverity.Information
        );

        diagnostic.source = 'QA Brain';
        diagnostic.code = violation.rule;

        return diagnostic;
    }
}