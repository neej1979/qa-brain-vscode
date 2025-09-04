export const EXTENSION_ID = 'qa-brain-vscode';
export const SERVER_PORT = 5728;
export const PYTHON_MIN_VERSION = '3.8.0';
export const SERVER_START_TIMEOUT = 30000; // 30 seconds
export const VALIDATION_DEBOUNCE = 500; // ms

export const TRUST_SCORES = {
    'copilot': 0.70,
    'claude': 0.70,
    'chatgpt': 0.65,
    'manual': 0.90,
    'unknown': 0.50
};

export const SEVERITY_LEVELS = {
    'critical': 'error',
    'high': 'warning',
    'medium': 'information',
    'low': 'hint'
} as const;