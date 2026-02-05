# Antigravity Quota Status (Lightweight)

A lightweight Antigravity extension that monitors your Antigravity AI quota and displays the remaining percentage directly in your status bar.

## Features

- **Real-time Monitoring**: Displays your lowest remaining quota percentage in the status bar (e.g., `⚡ AGQ: 85%`).
- **Visual Indicators**:
  - `$(check)` (Checkmark): Quota is healthy (> 20%).
  - `$(warning)` (Warning): Quota is low (< 20%).
  - Color-coded background for critical levels (< 10% red, < 30% yellow).
- **Detailed Tooltip**: Hover over the status bar item to see quota details for all available models.
- **Auto-Discovery**: Automatically detects the running Antigravity `language_server` process, port, and CSRF token.
- **Configurable Polling**: Adjust how often the extension checks for updates.

## Prerequisites

This extension requires the **Antigravity** (or compatible Codeium/Windsurf) IDE backend to be running on your machine, as it connects to the local language server to fetch quota usage.

## Installation

1.  **Build and Install from Source**:
    - Clone this repository:
      ```bash
      git clone https://github.com/sharvyahmed/ag-extension-quota-status.git
      cd ag-extension-quota-status
      ```
    - Install dependencies:
      ```bash
      npm install
      ```
    - Create the extension package (`.vsix`):
      ```bash
      npx @vscode/vsce package
      ```
    - Install the generated `.vsix` file:
      1. Open the **Extensions** view in Antigravity (`Cmd+Shift+X` or `Ctrl+Shift+X`).
      2. Click the **"..." (Views and More Actions)** menu icon at the top-right of the Extensions sidebar.
      3. Select **"Install from VSIX..."** from the dropdown menu.
      4. Navigate to and select the `ag-quota-status-lightweight-0.1.0.vsix` file you just created.

## Usage

Once installed and activated, the extension will appear in the **right side of the status bar**:

- **Status Bar Item**: Shows `AGQ: XX%`.
- **Manual Refresh**: Click the status bar item or run the command `AG Quota: Refresh Now` from the Command Palette (`Cmd+Shift+P`).

### Configuration

You can customize the polling interval in your Antigravity settings (`settings.json`):

```json
{
  "agQuota.pollingInterval": 120
}
```

- `agQuota.pollingInterval`: Time in seconds between auto-refreshes (default: 120s, minimum: 30s).

## Troubleshooting

If the status shows status `AGQ (No Process)` or `AGQ (Error)`:

1.  Ensure Antigravity is running.
2.  Check the Output panel for logs:
    - Open **View** > **Output**.
    - Select **"AG Quota (Lightweight)"** from the dropdown.
    - This will show logs about process detection, port finding, and API responses.

## Development

- `npm run compile`: Compile the extension.
- `npm run watch`: Watch for changes and compile.
- `npm run lint`: Run ESLint.
