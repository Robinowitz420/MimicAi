# MimicAI WhatsApp Exporter

A Chrome extension that extracts WhatsApp messages directly from WhatsApp Web for import into DigitalTwin.

## Features

- **One-Click Export**: Extract all WhatsApp messages without manual export
- **Full History Loading**: Automatically loads complete chat history
- **Structured Output**: Clean JSON format ready for DigitalTwin import
- **Progress Tracking**: Real-time export progress in popup UI
- **Memory Safe**: Streaming export prevents browser crashes

## Installation

### Step 1: Load the Extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right corner)
3. Click **Load unpacked**
4. Select the `whatsapp-extension` folder
5. The extension icon should appear in your toolbar

### Step 2: Create Extension Icons (Optional)

The extension will work without icons, but for a professional appearance:

1. Create PNG images in these sizes: 16x16, 48x48, 128x128 pixels
2. Save them in the `icons/` folder as `icon16.png`, `icon48.png`, `icon128.png`
3. Reload the extension in `chrome://extensions/`

## Usage

### Step 1: Open WhatsApp Web

1. Navigate to [web.whatsapp.com](https://web.whatsapp.com)
2. Log in with your phone by scanning the QR code
3. Wait for chats to load completely

### Step 2: Export Messages

1. Click the MimicAI extension icon in your toolbar
2. The popup will show:
   - **Connection Status**: Should show "Connected" with green checkmark
   - **Chats Found**: Number of chats detected
3. Configure options:
   - **Load full chat history**: Check to export complete message history (recommended)
   - **Max chats to export**: Set to 0 for all chats, or limit for testing
4. Click **Start Export**
5. Watch progress bar as messages are extracted
6. When complete, a JSON file will download automatically

### Step 3: Import into DigitalTwin

1. Open DigitalTwin application
2. Go to **Who Am I** tab
3. Scroll to **WhatsApp Web (Extension)** portal
4. Click **Choose WhatsApp .json**
5. Select the downloaded JSON file
6. Click **Import WhatsApp Web**
7. Messages will be imported into your DigitalTwin timeline

## Export Format

The extension produces a JSON file with this structure:

```json
{
  "totalChats": 10,
  "totalMessages": 5000,
  "timestamp": 1711296000000,
  "chats": [
    {
      "chatId": "1234567890@c.us",
      "chatName": "John Doe",
      "chatType": "individual",
      "messageCount": 150,
      "messages": [
        {
          "id": "3EB0...",
          "from": "1234567890@c.us",
          "to": "me",
          "fromMe": false,
          "text": "Hey, how are you?",
          "timestamp": 1711296000000,
          "type": "chat",
          "hasMedia": false
        }
      ]
    }
  ]
}
```

## Technical Details

### How It Works

1. **Injection**: Content script injects extraction code into WhatsApp Web page
2. **Store Access**: Hooks into WhatsApp's Webpack modules to access internal message store
3. **Progressive Loading**: Loads chat history progressively to avoid memory issues
4. **Serialization**: Converts internal message objects to clean JSON format
5. **Download**: Background script triggers file download

### Safety Features

- **Human-like Delays**: Random delays between operations to avoid detection
- **Memory Management**: Streaming export prevents browser crashes
- **Error Handling**: Graceful degradation if WhatsApp structure changes
- **User-Triggered**: Only exports when user clicks button (no background scraping)

## Troubleshooting

### "Not Ready" Status

- **Cause**: Extension cannot access WhatsApp's internal store
- **Solution**: 
  1. Refresh WhatsApp Web page
  2. Wait for all chats to load
  3. Check browser console for errors

### Export Stops Midway

- **Cause**: Browser memory limit or WhatsApp rate limiting
- **Solution**:
  1. Reduce "Max chats to export" to smaller number
  2. Export in multiple batches
  3. Close other browser tabs to free memory

### Missing Messages

- **Cause**: Chat history not fully loaded before export
- **Solution**:
  1. Ensure "Load full chat history" is checked
  2. Scroll through chats in WhatsApp Web before exporting
  3. Wait longer for large chats to load

### Extension Not Loading

- **Cause**: Manifest errors or missing files
- **Solution**:
  1. Check `chrome://extensions/` for error messages
  2. Verify all files are present in extension folder
  3. Reload the extension

## Privacy & Security

- **Local Processing**: All extraction happens locally in your browser
- **No External Transmission**: Data never leaves your machine
- **No Storage**: Extension doesn't store your messages
- **User Control**: Export only happens when you click the button

## Limitations

- **WhatsApp Web Only**: Works only on web.whatsapp.com, not mobile app
- **Active Session**: Requires active WhatsApp Web session
- **Rate Limits**: Very large exports may hit WhatsApp's rate limits
- **Structure Changes**: WhatsApp updates may break extraction (requires extension update)

## Support

For issues or feature requests:
- Check the [DigitalTwin repository](https://github.com/Robinowitz420/DigitalTwin)
- Review browser console logs for detailed error messages

## License

Part of the DigitalTwin project - see main repository for license details.
