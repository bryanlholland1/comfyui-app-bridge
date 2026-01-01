"""
ComfyUI App Bridge - Custom node for sending images to the companion iOS/macOS/visionOS app.

This node automatically captures generated images along with workflow metadata
(model, prompts, generation parameters) and sends them to the app via the WebView
JavaScript bridge.
"""

from .nodes import SendToAppNode

NODE_CLASS_MAPPINGS = {
    "SendToApp": SendToAppNode,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "SendToApp": "Send to App",
}

WEB_DIRECTORY = "./web"

__all__ = ['NODE_CLASS_MAPPINGS', 'NODE_DISPLAY_NAME_MAPPINGS', 'WEB_DIRECTORY']

print("[ComfyUI App Bridge] Extension loaded successfully")
