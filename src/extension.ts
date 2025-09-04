import * as vscode from 'vscode';
import { ServerManager } from './server/serverManager';
import { GovernanceDiagnosticProvider } from './providers/governanceDiagnosticProvider';
import { QuickFixProvider } from './providers/quickFixProvider';
import { CopilotMonitor } from './providers/copilotMonitor';
import { EXTENSION_ID } from './constants';

let serverManager: ServerManager;
let diagnosticProvider: GovernanceDiagnosticProvider;
let quickFixProvider: QuickFixProvider;
let copilotMonitor: CopilotMonitor;

export async function activate(context: vscode.ExtensionContext) {
    console.log('QA Brain VSCode Extension activating...');
    
    // Initialize server manager
    serverManager = new ServerManager(context);
    
    // Try to start server
    const serverReady = await serverManager.ensureServerRunning();
    
    if (!serverReady) {
        vscode.window.showWarningMessage(
            'QA Brain: Python server not available. Using basic validation.',
            'Install Server'
        ).then(selection => {
            if (selection === 'Install Server') {
                vscode.commands.executeCommand('qabrain.installServer');
            }
        });
    }
    
    // Initialize providers (work with or without server)
    diagnosticProvider = new GovernanceDiagnosticProvider(serverManager);
    quickFixProvider = new QuickFixProvider(serverManager);
    copilotMonitor = new CopilotMonitor(serverManager);
    
    // Register providers
    const diagnosticCollection = vscode.languages.createDiagnosticCollection('qabrain');
    context.subscriptions.push(diagnosticCollection);
    
    diagnosticProvider.activate(context, diagnosticCollection);
    quickFixProvider.activate(context);
    copilotMonitor.activate(context);
    
    // Register commands
    registerCommands(context);
    
    // Show activation message
    const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.text = '$(shield) QA Brain';
    statusBar.tooltip = serverReady ? 'Governance Active' : 'Basic Mode';
    statusBar.show();
    context.subscriptions.push(statusBar);
    
    console.log('QA Brain VSCode Extension activated');
}

function registerCommands(context: vscode.ExtensionContext) {
    context.subscriptions.push(
        vscode.commands.registerCommand('qabrain.validateTest', async () => {
            const editor = vscode.window.activeTextEditor;
            if (editor) {
                await diagnosticProvider.validateDocument(editor.document);
                vscode.window.showInformationMessage('Test validated');
            }
        }),
        
        vscode.commands.registerCommand('qabrain.showTrustScores', async () => {
            const scores = await serverManager.getTrustScores();
            const quickPick = vscode.window.createQuickPick();
            quickPick.title = 'AI Source Trust Scores';
            quickPick.items = Object.entries(scores).map(([origin, score]) => ({
                label: origin,
                description: `Trust: ${(score * 100).toFixed(0)}%`
            }));
            quickPick.show();
        }),
        
        vscode.commands.registerCommand('qabrain.installServer', async () => {
            await serverManager.installServer();
        }),
        
        vscode.commands.registerCommand('qabrain.runTest', async () => {
            // Implementation for running test with governance
            vscode.window.showInformationMessage('Test execution with governance coming in Phase 2');
        })
    );
}

export function deactivate() {
    if (serverManager) {
        serverManager.dispose();
    }
}