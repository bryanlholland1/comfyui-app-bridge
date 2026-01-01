/**
 * ComfyUI App Bridge - Frontend Extension
 *
 * This extension handles communication between ComfyUI and the companion
 * iOS/macOS/visionOS app via the WebView JavaScript bridge.
 */

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

console.log("[SendToApp] Loading extension...");

// Check if we're running inside the app's WebView
function isInAppWebView() {
    const inApp = typeof window.comfyUIAppBridge !== 'undefined';
    console.log(`[SendToApp] isInAppWebView: ${inApp}`);
    return inApp;
}

// Send image to the app via the WebView bridge
function sendImageToApp(imageData, metadata) {
    console.log("[SendToApp] sendImageToApp called");
    console.log("[SendToApp] Metadata:", JSON.stringify(metadata, null, 2));
    console.log("[SendToApp] Image data length:", imageData ? imageData.length : 0);

    if (!isInAppWebView()) {
        console.warn('[SendToApp] Not running in app WebView, cannot send image');
        showNotification('Not connected to app - open ComfyUI from within the app', 'warning');
        return false;
    }

    try {
        console.log("[SendToApp] Calling window.comfyUIAppBridge.sendImage...");
        window.comfyUIAppBridge.sendImage(imageData, metadata);
        console.log("[SendToApp] Successfully sent to app bridge");
        showNotification('Image sent to app!', 'success');
        return true;
    } catch (error) {
        console.error('[SendToApp] Failed to send image:', error);
        if (window.comfyUIAppBridge && window.comfyUIAppBridge.sendError) {
            window.comfyUIAppBridge.sendError(error.message);
        }
        showNotification('Failed to send image: ' + error.message, 'error');
        return false;
    }
}

// Show notification toast
function showNotification(message, type = 'info') {
    console.log(`[SendToApp] Notification (${type}): ${message}`);

    // Try using ComfyUI's toast system if available
    if (app.extensionManager && app.extensionManager.toast) {
        app.extensionManager.toast.add({
            severity: type === 'success' ? 'success' : type === 'error' ? 'error' : 'info',
            summary: 'Send to App',
            detail: message,
            life: 3000
        });
    } else {
        // Fallback: create a simple notification div
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            background: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
            color: white;
            border-radius: 8px;
            z-index: 10000;
            font-family: sans-serif;
            font-size: 14px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        `;
        notification.textContent = message;
        document.body.appendChild(notification);
        setTimeout(() => notification.remove(), 3000);
    }
}

// Store pending images for manual sending
const pendingImages = new Map();

// Register the extension
app.registerExtension({
    name: "comfyui.app.bridge",

    async setup() {
        console.log('[SendToApp] Extension setup starting...');
        console.log('[SendToApp] In app WebView:', isInAppWebView());

        // Listen for image ready events from the backend
        api.addEventListener("comfyui_app_bridge.image_ready", (event) => {
            console.log('[SendToApp] === IMAGE READY EVENT RECEIVED ===');
            console.log('[SendToApp] Event detail:', JSON.stringify(event.detail, null, 2).substring(0, 500));

            const data = event.detail;

            // Store for potential manual sending
            // Convert nodeId to string for consistent Map key lookup
            const nodeId = String(data.nodeId);
            if (nodeId && nodeId !== "undefined" && nodeId !== "null") {
                if (!pendingImages.has(nodeId)) {
                    pendingImages.set(nodeId, []);
                }
                pendingImages.get(nodeId).push(data);
                console.log(`[SendToApp] Stored image for node ${nodeId} (type: ${typeof nodeId})`);
            }

            // Auto-send if enabled and in app WebView
            if (data.autoSend) {
                console.log('[SendToApp] Auto-send is enabled, attempting to send...');
                if (isInAppWebView()) {
                    sendImageToApp(data.imageData, data.metadata);
                } else {
                    console.log('[SendToApp] Not in app WebView, skipping auto-send');
                    showNotification('Image ready! Open ComfyUI from the app to send images.', 'info');
                }
            } else {
                console.log('[SendToApp] Auto-send disabled, waiting for manual send');
            }
        });

        // Notify app that bridge is ready (if in app)
        if (isInAppWebView()) {
            console.log('[SendToApp] In app WebView, notifying app that bridge is ready');
            try {
                window.comfyUIAppBridge.ready();
                showNotification('Connected to app!', 'success');
            } catch (e) {
                console.error('[SendToApp] Failed to notify app:', e);
            }
        } else {
            console.log('[SendToApp] Not in app WebView - images will be queued but not sent');
        }

        console.log('[SendToApp] Extension setup complete');
    },

    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        // Only modify our SendToApp node
        if (nodeData.name !== "SendToApp") {
            return;
        }

        console.log('[SendToApp] Registering SendToApp node UI enhancements');

        // Store original onNodeCreated
        const origOnNodeCreated = nodeType.prototype.onNodeCreated;

        nodeType.prototype.onNodeCreated = function() {
            console.log('[SendToApp] onNodeCreated called for SendToApp node');

            // Call original if exists
            if (origOnNodeCreated) {
                origOnNodeCreated.apply(this, arguments);
            }

            const node = this;
            console.log('[SendToApp] Adding widgets to node...');

            // Add "Test Connection" button - sends a test message to verify bridge works
            const testButton = this.addWidget("button", "🧪 Test Connection", null, () => {
                console.log(`[SendToApp] Test Connection clicked`);
                console.log(`[SendToApp] Bridge exists: ${!!window.comfyUIAppBridge}`);

                if (!isInAppWebView()) {
                    showNotification('Not in App WebView - open from the app to test', 'warning');
                    return;
                }

                try {
                    // Create a small test image (1x1 red pixel PNG)
                    const testImageBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

                    const testMetadata = {
                        model: "TEST-CONNECTION",
                        positivePrompt: "This is a test message from the SendToApp node",
                        negativePrompt: "",
                        seed: 12345,
                        steps: 1,
                        cfg: 1.0,
                        sampler: "test",
                        scheduler: "test",
                        width: 1,
                        height: 1,
                        isTest: true
                    };

                    console.log(`[SendToApp] Sending test message...`);
                    window.comfyUIAppBridge.sendImage(testImageBase64, testMetadata);
                    console.log(`[SendToApp] Test message sent!`);
                    showNotification('Test message sent! Check Xcode console.', 'success');
                } catch (e) {
                    console.error(`[SendToApp] Test failed:`, e);
                    showNotification('Test failed: ' + e.message, 'error');
                }
            });
            testButton.serialize = false;

            // Add "Send to App" button widget
            const sendButton = this.addWidget("button", "📱 Send to App", null, () => {
                // Convert to string for consistent Map key lookup
                const nodeId = String(node.id);
                const images = pendingImages.get(nodeId);

                console.log(`[SendToApp] Manual send clicked for node ${nodeId} (type: ${typeof nodeId})`);
                console.log(`[SendToApp] Pending images:`, images ? images.length : 0);
                console.log(`[SendToApp] All pending keys:`, Array.from(pendingImages.keys()));

                if (images && images.length > 0) {
                    let sent = 0;
                    for (const imgData of images) {
                        if (sendImageToApp(imgData.imageData, imgData.metadata)) {
                            sent++;
                        }
                    }
                    pendingImages.delete(nodeId);
                    console.log(`[SendToApp] Cleared pending images for node ${nodeId}`);
                    if (sent > 0) {
                        showNotification(`Sent ${sent} image(s) to app`, 'success');
                    }
                } else {
                    showNotification('No images to send. Run the workflow first.', 'info');
                }
            });
            sendButton.serialize = false;

            // Add status text
            this.addWidget("text", "status", isInAppWebView() ? "✓ Connected to App" : "⚠ Not in App WebView");
        };
    }
});

// Make functions available globally for debugging
window.comfyUIAppBridgeDebug = {
    isInAppWebView,
    sendImageToApp,
    getPendingImages: () => Object.fromEntries(pendingImages),
    testBridge: () => {
        console.log("[SendToApp] Testing bridge...");
        console.log("[SendToApp] comfyUIAppBridge exists:", !!window.comfyUIAppBridge);
        if (window.comfyUIAppBridge) {
            console.log("[SendToApp] Bridge methods:", Object.keys(window.comfyUIAppBridge));
        }
    }
};

console.log("[SendToApp] Extension loaded. Debug: window.comfyUIAppBridgeDebug");
