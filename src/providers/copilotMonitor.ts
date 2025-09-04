import * as vscode from 'vscode';
import { ServerManager } from '../server/serverManager';

export class CopilotMonitor {
    private serverManager: ServerManager;
    private statusBarItem?: vscode.StatusBarItem;

    constructor(serverManager: ServerManager) {
        this.serverManager = serverManager;
    }

    activate(context: vscode.ExtensionContext) {
        // Create status bar item
        this.statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right,
            99
        );
        context.subscriptions.push(this.statusBarItem);

        // Monitor text changes
        context.subscriptions.push(
            vscode.workspace.onDidChangeTextDocument(event => {
                this.detectAISuggestion(event);
            })
        );

        // Monitor active editor changes
        context.subscriptions.push(
            vscode.window.onDidChangeActiveTextEditor(editor => {
                if (editor) {
                    this.updateStatusBar('manual');
                }
            })
        );
    }

    private async detectAISuggestion(event: vscode.TextDocumentChangeEvent) {
        const document = event.document;
        
        // Skip if not a test file
        if (!this.isTestFile(document)) {
            return;
        }

        // Check if this is likely an AI suggestion
        const origin = this.detectOriginFromChange(event);
        
        if (origin !== 'manual') {
            // Update status bar with origin and trust score
            await this.updateStatusBar(origin);
            
            // Log for analytics (if enabled)
            this.logAIUsage(origin, document.fileName);
        }
    }

    private isTestFile(document: vscode.TextDocument): boolean {
        const fileName = document.fileName.toLowerCase();
        return fileName.endsWith('.spec.ts') || 
               fileName.endsWith('.spec.js') ||
               fileName.endsWith('.test.ts') ||
               fileName.endsWith('.test.js');
    }

    private detectOriginFromChange(event: vscode.TextDocumentChangeEvent): string {
        // Heuristics to detect AI suggestions
        for (const change of event.contentChanges) {
            const text = change.text;
            
            // Large multi-line insertions are likely AI
            if (text.split('\n').length > 5) {
                // Check for patterns
                if (text.includes('test.describe') || text.includes('test(')) {
                    // Check for specific AI patterns
                    if (this.looksLikeCopilot(text)) return 'copilot';
                    if (this.looksLikeClaude(text)) return 'claude';
                    if (this.looksLikeChatGPT(text)) return 'chatgpt';
                    
                    return 'unknown';
                }
            }
        }
        
        return 'manual';
    }

    private looksLikeCopilot(text: string): boolean {
        // Copilot tends to use specific patterns
        return text.includes('test.describe(') && 
               text.includes('test(') &&
               text.includes('await page.');
    }

    private looksLikeClaude(text: string): boolean {
        // Claude often uses modern imports and specific structure
        return text.includes('import { test, expect }') ||
               (text.includes('async') && text.includes('=>'));
    }

    private looksLikeChatGPT(text: string): boolean {
        // ChatGPT patterns
        return text.includes('describe(') ||
               text.includes('it(');
    }

    private async updateStatusBar(origin: string) {
        if (!this.statusBarItem) return;

        const trustScores = await this.serverManager.getTrustScores();
        const trustScore = trustScores[origin] || 0.5;
        
        const icon = this.getTrustIcon(trustScore);
        const percentage = (trustScore * 100).toFixed(0);
        
        this.statusBarItem.text = `${icon} ${origin}: ${percentage}%`;
        this.statusBarItem.tooltip = `QA Brain Trust Score\nOrigin: ${origin}\nTrust: ${percentage}%\nClick for details`;
        this.statusBarItem.command = 'qabrain.showTrustScores';
        this.statusBarItem.show();
    }

    private getTrustIcon(score: number): string {
        if (score >= 0.8) return '$(verified)';
        if (score >= 0.6) return '$(shield)';
        return '$(warning)';
    }

    private logAIUsage(origin: string, fileName: string) {
        // This would log to telemetry if enabled
        console.log(`AI suggestion detected: ${origin} in ${fileName}`);
    }
}