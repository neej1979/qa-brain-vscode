import * as vscode from 'vscode';
import { ServerManager } from '../server/serverManager';

export class QuickFixProvider implements vscode.CodeActionProvider {
    private serverManager: ServerManager;

    constructor(serverManager: ServerManager) {
        this.serverManager = serverManager;
    }

    activate(context: vscode.ExtensionContext) {
        // Register the provider
        const provider = vscode.languages.registerCodeActionsProvider(
            [
                { language: 'typescript', pattern: '**/*.spec.ts' },
                { language: 'javascript', pattern: '**/*.spec.js' },
                { language: 'typescript', pattern: '**/*.test.ts' },
                { language: 'javascript', pattern: '**/*.test.js' }
            ],
            this,
            {
                providedCodeActionKinds: [
                    vscode.CodeActionKind.QuickFix,
                    vscode.CodeActionKind.SourceFixAll
                ]
            }
        );

        context.subscriptions.push(provider);

        // Register commands for fixes
        context.subscriptions.push(
            vscode.commands.registerCommand('qabrain.applyFix', 
                async (document: vscode.TextDocument, diagnostic: vscode.Diagnostic) => {
                    await this.applyFix(document, diagnostic);
                }
            ),
            vscode.commands.registerCommand('qabrain.applyAllFixes',
                async (document: vscode.TextDocument, violations: any[]) => {
                    await this.applyAllFixes(document, violations);
                }
            )
        );
    }

    async provideCodeActions(
        document: vscode.TextDocument,
        range: vscode.Range | vscode.Selection,
        context: vscode.CodeActionContext
    ): Promise<vscode.CodeAction[]> {
        const actions: vscode.CodeAction[] = [];

        // Get diagnostics for this range
        const diagnostics = context.diagnostics.filter(d => d.source === 'QA Brain');
        
        if (diagnostics.length === 0) {
            return actions;
        }

        // Create individual fixes
        for (const diagnostic of diagnostics) {
            if (this.isAutoFixable(diagnostic)) {
                const action = new vscode.CodeAction(
                    `Fix: ${diagnostic.message}`,
                    vscode.CodeActionKind.QuickFix
                );
                action.diagnostics = [diagnostic];
                action.command = {
                    command: 'qabrain.applyFix',
                    title: 'Apply QA Brain Fix',
                    arguments: [document, diagnostic]
                };
                actions.push(action);
            }
        }

        // Create "Fix All" action if multiple fixes available
        if (actions.length > 1) {
            const fixAllAction = new vscode.CodeAction(
                'Fix All QA Brain Issues',
                vscode.CodeActionKind.SourceFixAll
            );
            fixAllAction.diagnostics = diagnostics;
            
            const violations = diagnostics.map(d => ({
                rule: d.code,
                severity: this.getSeverityString(d.severity),
                message: d.message,
                auto_fixable: this.isAutoFixable(d)
            }));
            
            fixAllAction.command = {
                command: 'qabrain.applyAllFixes',
                title: 'Apply All QA Brain Fixes',
                arguments: [document, violations]
            };
            actions.push(fixAllAction);
        }

        return actions;
    }

    private async applyFix(document: vscode.TextDocument, diagnostic: vscode.Diagnostic) {
        const code = document.getText();
        const violations = [{
            rule: diagnostic.code,
            severity: this.getSeverityString(diagnostic.severity),
            message: diagnostic.message,
            auto_fixable: true
        }];

        const result = await this.serverManager.fixCode(code, violations);
        
        if (result.fixes_applied.length > 0) {
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(document.getText().length)
            );
            edit.replace(document.uri, fullRange, result.code);
            await vscode.workspace.applyEdit(edit);
        }
    }

    private async applyAllFixes(document: vscode.TextDocument, violations: any[]) {
        const code = document.getText();
        const result = await this.serverManager.fixCode(code, violations);
        
        if (result.fixes_applied.length > 0) {
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(document.getText().length)
            );
            edit.replace(document.uri, fullRange, result.code);
            await vscode.workspace.applyEdit(edit);
        }
    }

    private isAutoFixable(diagnostic: vscode.Diagnostic): boolean {
        const autoFixableRules = [
            'no_hardcoded_credentials',
            'no_console_log',
            'no_fixed_waits',
            'has_cleanup'
        ];
        return autoFixableRules.includes(String(diagnostic.code));
    }

    private getSeverityString(severity: vscode.DiagnosticSeverity): string {
        switch (severity) {
            case vscode.DiagnosticSeverity.Error:
                return 'critical';
            case vscode.DiagnosticSeverity.Warning:
                return 'high';
            case vscode.DiagnosticSeverity.Information:
                return 'medium';
            default:
                return 'low';
        }
    }
}