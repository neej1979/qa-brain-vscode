# QA Brain VSCode Extension

Real-time governance and quality validation for AI-generated tests. Works with GitHub Copilot, Claude, ChatGPT, and manual test creation.

## Features

### Phase 1 (Available Now)
- 🛡️ **Real-Time Governance**: Instant validation as you type
- 🤖 **AI Origin Detection**: Identifies Copilot, Claude, ChatGPT suggestions
- 📊 **Trust Scoring**: Dynamic trust scores that learn from test execution
- 🔧 **Quick Fixes**: One-click remediation for common issues

### Phase 2 (Coming Soon)
- 🏃 **Test Execution**: Run tests with pre-execution governance checks
- 🗺️ **Pattern Library**: Access learned patterns from explorations
- 🌐 **Visual Explorer**: Browser automation and recording
- 🚀 **Journey Builder**: Visual test flow creation
- 📈 **Health Dashboard**: Historical metrics and trends

## Installation

1. Install from VSCode Marketplace: Search for "QA Brain"
2. Python 3.8+ required (extension will prompt to install if missing)
3. Extension automatically sets up on first use

## Quick Start

1. Open any `.spec.ts` or `.spec.js` file
2. Look for squiggly lines indicating governance violations
3. Use Quick Fix (Cmd+.) to auto-remediate
4. Check status bar for AI origin and trust scores

## Configuration

```json
{
  "qabrain.enableGovernance": true,
  "qabrain.pythonPath": "python",
  "qabrain.serverPort": 5728,
  "qabrain.fallbackMode": "basic",
  "qabrain.autoInstall": true,
  "qabrain.trustTracking": true
}
Requirements

VSCode 1.74.0 or higher
Python 3.8+ (for full features)
Works without Python using basic TypeScript validation

Privacy

All validation happens locally
No test code sent to external servers
Trust scores stored locally

Support

GitHub: https://github.com/qa-brain/qa-brain
Issues: https://github.com/qa-brain/qa-brain/issues
