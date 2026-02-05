import * as vscode from 'vscode';
import * as https from 'https';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

interface QuotaSnapshot {
    timestamp: Date;
    models: ModelQuotaInfo[];
}

interface ModelQuotaInfo {
    label: string;
    remainingPercentage: number;
    isExhausted: boolean;
}

let statusBarItem: vscode.StatusBarItem;
let pollingTimer: NodeJS.Timeout | undefined;
let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
    outputChannel = vscode.window.createOutputChannel("AG Quota (Lightweight)");
    log("Extension activating...");

    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBarItem.command = 'ag-quota.refresh';
    statusBarItem.text = '$(sync~spin) AGQ';
    statusBarItem.tooltip = 'Antigravity Quota: Initializing...';
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);

    context.subscriptions.push(
        vscode.commands.registerCommand('ag-quota.refresh', () => {
            log("Manual refresh triggered");
            updateQuota();
        })
    );

    startPolling();

    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('agQuota.pollingInterval')) {
                log("Polling interval changed");
                startPolling();
            }
        })
    );
}

function log(message: string) {
    outputChannel.appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
}

function startPolling() {
    if (pollingTimer) {
        clearInterval(pollingTimer);
    }
    const interval = vscode.workspace.getConfiguration('agQuota').get('pollingInterval', 120);
    log(`Starting polling every ${interval}s`);
    updateQuota();
    pollingTimer = setInterval(updateQuota, Math.max(interval, 30) * 1000);
}

async function updateQuota() {
    log("Updating quota...");
    statusBarItem.text = `$(sync~spin) ${statusBarItem.text.replace('$(sync~spin) ', '').replace('$(check) ', '').replace('$(warning) ', '').replace('$(error) ', '')}`;

    try {
        const processInfo = await detectProcess();
        if (!processInfo) {
            log("Could not find Antigravity process");
            statusBarItem.text = '$(error) AGQ (No Process)';
            statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
            return;
        }

        log(`Found process on port ${processInfo.port}`);
        const quota = await fetchQuota(processInfo.port, processInfo.csrfToken);
        updateUI(quota);
    } catch (err: any) {
        log(`Update failed: ${err.message}`);
        statusBarItem.text = '$(error) AGQ (Error)';
        statusBarItem.tooltip = `Error: ${err.message}`;
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    }
}

async function detectProcess() {
    try {
        // Try absolute path first, then fallback to just command name
        const pgrepCmds = ['/usr/bin/pgrep -fl language_server', 'pgrep -fl language_server'];
        let stdout = '';
        let cmdUsed = '';

        for (const cmd of pgrepCmds) {
            try {
                const result = await execAsync(cmd);
                stdout = result.stdout;
                cmdUsed = cmd;
                break;
            } catch (e) {
                // Continue to next command
            }
        }

        if (!stdout) {
            log("Could not execute pgrep (tried: " + pgrepCmds.join(', ') + ")");
            return null;
        }

        log(`pgrep output (${cmdUsed}): ${stdout.trim()}`);

        const lines = stdout.split('\n');
        for (const line of lines) {
            if (line.includes('--csrf_token')) {
                const parts = line.trim().split(/\s+/);
                const pid = parseInt(parts[0], 10);

                const tokenMatch = line.match(/--csrf_token[=\s]+([a-f0-9\-]+)/);
                const csrfToken = tokenMatch ? tokenMatch[1] : '';
                log(`Testing PID ${pid} with CSRF token ${csrfToken.substring(0, 5)}...`);

                // Try absolute path first, then fallback
                const lsofCmds = [`/usr/sbin/lsof -nP -a -iTCP -sTCP:LISTEN -p ${pid}`, `lsof -nP -a -iTCP -sTCP:LISTEN -p ${pid}`];
                let lsofOut = '';

                for (const cmd of lsofCmds) {
                    try {
                        const result = await execAsync(cmd);
                        lsofOut = result.stdout;
                        break;
                    } catch (e) {
                        // Continue
                    }
                }

                if (!lsofOut) {
                    log(`Could not execute lsof for PID ${pid}`);
                    continue;
                }

                const portMatches = lsofOut.matchAll(/:(\d+)\s+\(LISTEN\)/g);
                const ports = Array.from(portMatches, m => parseInt(m[1], 10));

                log(`Found ports for PID ${pid}: ${ports.join(', ')}`);

                for (const port of ports) {
                    try {
                        log(`Testing port ${port}...`);
                        await fetchQuota(port, csrfToken);
                        log(`Success! Using port ${port}`);
                        return { port, csrfToken };
                    } catch (e) {
                        // Port didn't work, try next one
                    }
                }
            }
        }
    } catch (e: any) {
        log(`Process detection error: ${e.message}`);
        return null;
    }
    return null;
}

function fetchQuota(port: number, csrfToken: string): Promise<QuotaSnapshot> {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({
            metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' }
        });

        const options = {
            hostname: '127.0.0.1',
            port,
            path: '/exa.language_server_pb.LanguageServerService/GetUserStatus',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Connect-Protocol-Version': '1',
                'X-Codeium-Csrf-Token': csrfToken,
                'Content-Length': Buffer.byteLength(data),
            },
            rejectUnauthorized: false,
            timeout: 2000,
        };

        const req = https.request(options, res => {
            let body = '';
            res.on('data', chunk => (body += chunk));
            res.on('end', () => {
                if (res.statusCode !== 200) {
                    reject(new Error(`Status ${res.statusCode}`));
                    return;
                }
                try {
                    const json = JSON.parse(body);
                    const rawModels = json.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
                    const models = rawModels
                        .filter((m: any) => m.quotaInfo)
                        .map((m: any) => ({
                            label: m.label,
                            remainingPercentage: (m.quotaInfo.remainingFraction || 0) * 100,
                            isExhausted: m.quotaInfo.remainingFraction === 0
                        }));
                    resolve({ timestamp: new Date(), models });
                } catch {
                    reject(new Error('Invalid JSON'));
                }
            });
        });

        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

function updateUI(snapshot: QuotaSnapshot) {
    if (snapshot.models.length === 0) {
        statusBarItem.text = 'AGQ: N/A';
        statusBarItem.tooltip = 'No quota info available';
        statusBarItem.backgroundColor = undefined;
        log("No models found in snapshot");
        return;
    }

    // Find the min remaining quota
    const minQuota = snapshot.models.reduce((min, m) => m.remainingPercentage < min.remainingPercentage ? m : min, snapshot.models[0]);

    const icon = minQuota.remainingPercentage < 20 ? '$(warning)' : '$(check)';
    statusBarItem.text = `${icon} AGQ: ${Math.round(minQuota.remainingPercentage)}%`;
    statusBarItem.tooltip = snapshot.models.map(m => `${m.label}: ${Math.round(m.remainingPercentage)}%`).join('\n');

    if (minQuota.remainingPercentage < 10) {
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    } else if (minQuota.remainingPercentage < 30) {
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
        statusBarItem.backgroundColor = undefined;
    }
}

export function deactivate() {
    if (pollingTimer) {
        clearInterval(pollingTimer);
    }
}
