import * as vscode from 'vscode';
import * as path from 'path';
import { spawn, ChildProcess } from 'child_process';
import axios, { AxiosInstance } from 'axios';
import { SERVER_PORT, SERVER_START_TIMEOUT } from '../constants';

export class ServerManager {
    private serverProcess?: ChildProcess;
    private pythonPath: string;
    private serverPort: number;
    private context: vscode.ExtensionContext;
    private apiClient: AxiosInstance;
    private isServerRunning: boolean = false;
    private serverMode: 'full' | 'mini' | 'none' = 'none';

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        const config = vscode.workspace.getConfiguration('qabrain');
        this.pythonPath = config.get('pythonPath', 'python');
        this.serverPort = config.get('serverPort', SERVER_PORT);
        
        this.apiClient = axios.create({
            baseURL: `http://127.0.0.1:${this.serverPort}`,
            timeout: 5000
        });
    }

    async ensureServerRunning(): Promise<boolean> {
        // First check if full QA Brain is running
        if (await this.checkFullQABrain()) {
            this.serverMode = 'full';
            this.isServerRunning = true;
            console.log('QA Brain: Connected to full QA Brain server');
            return true;
        }

        // Check if mini server is already running
        if (await this.checkServer()) {
            this.serverMode = 'mini';
            this.isServerRunning = true;
            return true;
        }

        // Try to start mini server
        const config = vscode.workspace.getConfiguration('qabrain');
        if (config.get('autoInstall', true)) {
            return await this.startMiniServer();
        }

        return false;
    }

    private async checkFullQABrain(): Promise<boolean> {
        try {
            // Check main QA Brain port (8000)
            const response = await axios.get('http://127.0.0.1:8000/');
            return response.data?.message?.includes('QA Brain');
        } catch {
            return false;
        }
    }

    private async checkServer(): Promise<boolean> {
        try {
            const response = await this.apiClient.get('/health');
            return response.data?.status === 'healthy';
        } catch {
            return false;
        }
    }

    private async startMiniServer(): Promise<boolean> {
        const serverPath = path.join(
            this.context.extensionPath,
            'bundled',
            'server',
            'qa_brain_mini.py'
        );

        // Check if Python is available
        const pythonVersion = await this.checkPython();
        if (!pythonVersion) {
            return false;
        }

        // Check/create virtual environment
        const venvPath = path.join(this.context.globalStorageUri.fsPath, 'venv');
        if (!await this.checkVenv(venvPath)) {
            const installed = await this.setupVenv(venvPath, serverPath);
            if (!installed) {
                return false;
            }
        }

        // Start server
        const pythonExe = path.join(venvPath, 'bin', 'python');
        this.serverProcess = spawn(pythonExe, [
            '-m', 'uvicorn',
            'qa_brain_mini:app',
            '--host', '127.0.0.1',
            '--port', this.serverPort.toString()
        ], {
            cwd: path.dirname(serverPath),
            env: { ...process.env, PYTHONPATH: path.dirname(serverPath) }
        });

        this.serverProcess.stdout?.on('data', (data) => {
            console.log(`QA Brain Server: ${data}`);
        });

        this.serverProcess.stderr?.on('data', (data) => {
            console.error(`QA Brain Server Error: ${data}`);
        });

        // Wait for server to start
        const started = await this.waitForServer();
        if (started) {
            this.serverMode = 'mini';
            this.isServerRunning = true;
            console.log('QA Brain: Mini server started successfully');
        }
        return started;
    }

    private async checkPython(): Promise<string | null> {
        return new Promise((resolve) => {
            const pythonProcess = spawn(this.pythonPath, ['--version']);
            let version = '';

            pythonProcess.stdout.on('data', (data) => {
                version += data.toString();
            });

            pythonProcess.on('close', (code) => {
                if (code === 0) {
                    const match = version.match(/Python (\d+\.\d+\.\d+)/);
                    if (match) {
                        const [major, minor] = match[1].split('.').map(Number);
                        if (major === 3 && minor >= 8) {
                            resolve(match[1]);
                            return;
                        }
                    }
                }
                resolve(null);
            });
        });
    }

    private async checkVenv(venvPath: string): Promise<boolean> {
        const fs = require('fs');
        const pythonExe = path.join(venvPath, 'bin', 'python');
        return fs.existsSync(pythonExe);
    }

    private async setupVenv(venvPath: string, serverPath: string): Promise<boolean> {
        return vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Setting up QA Brain server",
            cancellable: false
        }, async (progress) => {
            try {
                progress.report({ message: "Creating Python environment..." });
                await this.execCommand(`${this.pythonPath} -m venv ${venvPath}`);

                progress.report({ message: "Installing dependencies..." });
                const pipPath = path.join(venvPath, 'bin', 'pip');
                const requirementsPath = path.join(path.dirname(serverPath), 'requirements.txt');
                await this.execCommand(`${pipPath} install -r ${requirementsPath}`);

                progress.report({ message: "Verifying installation..." });
                return true;
            } catch (error) {
                vscode.window.showErrorMessage(`Failed to setup server: ${error}`);
                return false;
            }
        });
    }

    private execCommand(command: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const exec = require('child_process').exec;
            exec(command, (error: any, stdout: string, stderr: string) => {
                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            });
        });
    }

    private async waitForServer(timeout: number = SERVER_START_TIMEOUT): Promise<boolean> {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (await this.checkServer()) {
                return true;
            }
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        return false;
    }

    async validateCode(code: string, origin?: string): Promise<any> {
        if (!this.isServerRunning) {
            // Use fallback validation
            return this.fallbackValidation(code);
        }

        try {
            const response = await this.apiClient.post('/validate', {
                code,
                origin: origin || 'unknown'
            });
            return response.data;
        } catch (error) {
            console.error('Validation error:', error);
            return this.fallbackValidation(code);
        }
    }

    async fixCode(code: string, violations: any[]): Promise<any> {
        if (!this.isServerRunning) {
            return { code, fixes_applied: [] };
        }

        try {
            const response = await this.apiClient.post('/fix', {
                code,
                violations
            });
            return response.data;
        } catch (error) {
            console.error('Fix error:', error);
            return { code, fixes_applied: [] };
        }
    }

    async getTrustScores(): Promise<Record<string, number>> {
        if (!this.isServerRunning) {
            return {
                'copilot': 0.70,
                'claude': 0.70,
                'chatgpt': 0.65,
                'manual': 0.90,
                'unknown': 0.50
            };
        }

        try {
            const response = await this.apiClient.get('/trust/scores');
            return response.data;
        } catch {
            return {};
        }
    }

    async updateTrustScore(origin: string, passed: boolean): Promise<void> {
        if (!this.isServerRunning) {
            return;
        }

        try {
            await this.apiClient.post('/trust/update', {
                origin,
                passed
            });
        } catch (error) {
            console.error('Trust update error:', error);
        }
    }

    private fallbackValidation(code: string): any {
        // Basic TypeScript validation
        const violations = [];

        if (code.includes('waitForTimeout')) {
            violations.push({
                rule: 'no_fixed_waits',
                severity: 'medium',
                message: 'Use waitForLoadState instead of fixed waits'
            });
        }

        if (code.match(/password\s*=\s*["'][^"']+['"]/)) {
            violations.push({
                rule: 'no_hardcoded_credentials',
                severity: 'critical',
                message: 'Do not hardcode credentials'
            });
        }

        if (!code.includes('expect(')) {
            violations.push({
                rule: 'has_assertions',
                severity: 'critical',
                message: 'Test must have assertions'
            });
        }

        return {
            origin: 'unknown',
            trust_score: 0.5,
            violations,
            risk_score: violations.length * 20,
            compliance_score: Math.max(0, 100 - violations.length * 20),
            is_production_ready: violations.length === 0
        };
    }

    async installServer(): Promise<void> {
        await this.setupVenv(
            path.join(this.context.globalStorageUri.fsPath, 'venv'),
            path.join(this.context.extensionPath, 'bundled', 'server', 'qa_brain_mini.py')
        );
        await this.startMiniServer();
    }

    getServerMode(): 'full' | 'mini' | 'none' {
        return this.serverMode;
    }

    dispose() {
        if (this.serverProcess) {
            this.serverProcess.kill();
        }
    }
}