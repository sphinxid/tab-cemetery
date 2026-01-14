# Tab Cemetery 🪦

A Chrome extension that automatically manages your inactive tabs by closing them and saving them in a "graveyard" for easy restoration. Save memory and keep your browser organized without losing track of important tabs.

## Features

- **Automatic Tab Management**: Closes tabs that have been inactive for a configurable duration (15 minutes to 24 hours)
- **Tab Graveyard**: Stores closed tabs with their title, URL, favicon, and timestamp
- **Easy Restoration**: Click any buried tab in the graveyard to restore it instantly
- **Memory Savings**: See estimated RAM saved (approximately 50MB per closed tab)
- **Smart Protection**:
  - Prevents closing pinned tabs
  - Prevents closing tabs playing audio
  - Whitelist support for specific domains and regex patterns
- **Flexible Configuration**:
  - Adjustable timeout period
  - Auto-cleanup of old graveyard entries (1-30 days)
  - Grid or list view for browsing buried tabs
- **Custom New Tab Page**: Your graveyard appears as the new tab page for easy access

## Installation

### From Chrome Web Store
Maybe in the future.

### Manual Installation (Development)

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" in the top right corner
4. Click "Load unpacked"
5. Select the `tab-cemetery` directory

## Usage

### Basic Usage

1. **Install the extension** and grant the necessary permissions
2. **Configure your settings** by clicking the Tab Cemetery icon in your toolbar
3. **Set the timeout period** - tabs inactive longer than this will be automatically closed
4. **Browse your graveyard** by opening a new tab
5. **Restore any tab** by clicking on it in the graveyard

### Settings

Open the popup by clicking the Tab Cemetery icon to configure:

| Setting | Description | Default |
|---------|-------------|---------|
| **Tab Timeout** | Minutes of inactivity before a tab is closed (15-1440) | 60 minutes |
| **Graveyard Cleanup** | Days to keep tabs in the graveyard (1-30) | 7 days |
| **Prevent Closing Pinned Tabs** | Never close tabs that are pinned | Enabled |
| **Prevent Closing Audio Tabs** | Never close tabs playing audio | Enabled |
| **Whitelist (Domains)** | Comma-separated domain names to never close | Empty |
| **Whitelist (Regex)** | Regex patterns for URLs to never close | Empty |

### Whitelist Examples

**Domains:**
```
github.com,stackoverflow.com,localhost
```

**Regex:**
```
.*\.google\.com.*, .*\/api\/.*, .*:8080.*
```

## How It Works

1. **Background Monitoring**: Every 5 minutes, the extension checks all open tabs across all windows
2. **Inactivity Detection**: Tabs that haven't been active for longer than your timeout are identified
3. **Protection Check**: Before closing, the extension verifies the tab isn't pinned, playing audio, or on your whitelist
4. **Burial**: Eligible tabs are closed and saved to the graveyard with their metadata (title, URL, favicon, timestamp)
5. **Restoration**: Opening a new tab shows your graveyard where you can restore any previously closed tab

## Permissions

- **`tabs`**: Required to access and manage browser tabs
- **`storage`**: Required to save settings and graveyard data
- **`alarms`**: Required for periodic background checks

## Development

This extension is built with:
- **Manifest V3**: Modern Chrome extension standard
- **Vanilla JavaScript**: No external dependencies or build process required
- **Chrome Storage API**: Persistent data storage
- **Service Workers**: Background processing for tab monitoring

### Project Structure

```
tab-cemetery/
├── manifest.json      # Extension manifest and permissions
├── background.js      # Service worker and tab management logic
├── newtab.html        # Custom new tab page (graveyard view)
├── newtab.js          # Graveyard UI interaction
├── popup.html         # Settings popup interface
├── popup.js           # Settings management logic
└── styles.css         # Dark theme styling
```

### Modifying the Extension

1. Make your changes to the source files
2. Go to `chrome://extensions/`
3. Click the refresh button on the Tab Cemetery card
4. Test your changes

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is open source and available under the [MIT License](LICENSE).
