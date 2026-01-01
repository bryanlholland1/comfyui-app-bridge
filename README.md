# ComfyUI App Bridge

A custom ComfyUI node that sends generated images to the companion iOS/macOS/iPadOS/visionOS app.

## Features

- **Automatic Image Sending**: Automatically sends generated images to the app when enabled
- **Manual Send Button**: Click "Send to App" to manually send images
- **Metadata Collection**: Captures model name, prompts, seed, steps, CFG, and other generation parameters
- **Batch Support**: Handles batch image generation
- **Connection Status**: Visual indicator showing whether the app is connected

## Installation

### Option 1: Clone into custom_nodes

```bash
cd /workspace/ComfyUI/custom_nodes
git clone https://github.com/your-repo/comfyui-app-bridge
```

### Option 2: Manual Installation

1. Download this repository
2. Copy the `comfyui-app-bridge` folder to your `ComfyUI/custom_nodes/` directory
3. Restart ComfyUI

## Usage

### Basic Setup

1. In your ComfyUI workflow, add the "Send to App" node (found under "ComfyUI App Bridge" category)
2. Connect your image output to the node's `images` input
3. Optionally connect or set the metadata inputs:
   - `model_name`: The name of the model used
   - `positive_prompt`: The positive prompt text
   - `negative_prompt`: The negative prompt text
   - `seed`: Generation seed
   - `steps`: Number of steps
   - `cfg`: CFG scale
   - `sampler_name`: Sampler used
   - `scheduler`: Scheduler used
   - `denoise`: Denoise strength

### Node Settings

- **auto_send** (default: true): When enabled, images are automatically sent to the app after generation
- **Send to App button**: Click to manually send pending images to the app

### Connection Indicator

The node displays a connection status indicator:
- 🟢 Green: Connected to the app (running in WebView)
- 🟠 Orange: Not connected (running in regular browser)

## Example Workflow

```
[Load Checkpoint] → [CLIP Text Encode (Positive)] → [KSampler] → [VAE Decode] → [Send to App]
                  → [CLIP Text Encode (Negative)] ↗
```

For full metadata capture:

```
[Load Checkpoint] ─┬→ [KSampler] → [VAE Decode] → [Send to App]
                   │                                    ↑
                   └→ model_name ──────────────────────┘
[CLIP Encode Pos] → positive_prompt ───────────────────┘
[CLIP Encode Neg] → negative_prompt ───────────────────┘
```

## Utility Nodes

### Extract Prompt
Extracts the text prompt from CLIP conditioning (if available).

### Extract Model Name
Extracts the model name from a loaded checkpoint, or allows manual override.

## Troubleshooting

### Images not sending
1. Check that you're running ComfyUI from within the companion app
2. Verify the connection indicator shows green
3. Try clicking "Send to App" manually

### Metadata missing
Ensure you've connected the appropriate inputs (prompts, seed, etc.) to the node.

## License

MIT License - see LICENSE file for details.
