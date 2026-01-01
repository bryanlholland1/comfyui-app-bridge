"""
SendToApp node implementation for ComfyUI.

This node receives images and sends them to the companion app via the WebView
JavaScript bridge. It automatically extracts metadata from the ComfyUI workflow
including model name, prompts, and generation parameters.
"""

import base64
import io
import json
import re
from PIL import Image
from PIL.PngImagePlugin import PngInfo
import numpy as np
import torch

from server import PromptServer


class SendToAppNode:
    """
    A ComfyUI node that sends generated images to the companion iOS/macOS/visionOS app.

    Automatically extracts workflow metadata (model, prompts, seed, steps, etc.)
    from the ComfyUI execution context - no manual wiring required.
    """

    CATEGORY = "ComfyUI App Bridge"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "images": ("IMAGE",),
            },
            "optional": {
                "auto_send": ("BOOLEAN", {"default": True}),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
                "unique_id": "UNIQUE_ID",
            }
        }

    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("images",)
    FUNCTION = "send_to_app"
    OUTPUT_NODE = True

    def send_to_app(
        self,
        images,
        auto_send=True,
        prompt=None,
        extra_pnginfo=None,
        unique_id=None
    ):
        """
        Process images and send them to the companion app.

        Automatically extracts metadata from the workflow context.
        """

        # Extract metadata from the workflow
        metadata = self._extract_workflow_metadata(prompt, extra_pnginfo)

        print(f"[SendToApp] Processing {len(images)} image(s)")
        print(f"[SendToApp] Auto-send: {auto_send}")
        print(f"[SendToApp] Extracted metadata: {json.dumps(metadata, indent=2)}")

        results = []

        for idx, image in enumerate(images):
            # Convert from torch tensor to PIL Image
            # ComfyUI images are in BHWC format with values 0-1
            img_np = (image.cpu().numpy() * 255).astype(np.uint8)
            pil_image = Image.fromarray(img_np)

            # Get image dimensions
            width, height = pil_image.size

            # Embed workflow metadata in PNG
            png_info = PngInfo()
            if extra_pnginfo:
                for key, value in extra_pnginfo.items():
                    png_info.add_text(key, json.dumps(value))
            if prompt:
                png_info.add_text("prompt", json.dumps(prompt))

            # Convert to base64
            buffer = io.BytesIO()
            pil_image.save(buffer, format='PNG', pnginfo=png_info)
            img_base64 = base64.b64encode(buffer.getvalue()).decode('utf-8')

            # Add image dimensions to metadata
            image_metadata = {
                **metadata,
                "width": width,
                "height": height,
                "batchIndex": idx,
                "batchSize": len(images),
            }

            result = {
                "type": "imageGenerated",
                "imageData": img_base64,
                "metadata": image_metadata,
                "autoSend": auto_send,
                "nodeId": unique_id,
                "imageIndex": idx,
            }

            results.append(result)

            # Send to frontend via WebSocket
            if auto_send:
                print(f"[SendToApp] Sending image {idx + 1}/{len(images)} to frontend...")
                self._send_to_frontend(result)

        # Store results for manual sending via button
        self._pending_results = results

        print(f"[SendToApp] Done processing. Sent {len(results)} image(s).")

        # Return the original images (passthrough)
        return (images,)

    def _extract_workflow_metadata(self, prompt, extra_pnginfo):
        """
        Extract generation metadata from the ComfyUI workflow.

        Parses the prompt/workflow to find:
        - Model/checkpoint name
        - Positive and negative prompts
        - Sampler settings (seed, steps, cfg, sampler, scheduler)
        - Other generation parameters
        """
        metadata = {}

        if not prompt:
            print("[SendToApp] No prompt data available")
            return metadata

        print(f"[SendToApp] Parsing workflow with {len(prompt)} nodes")

        try:
            # Search through all nodes in the workflow
            for node_id, node_data in prompt.items():
                class_type = node_data.get("class_type", "")
                inputs = node_data.get("inputs", {})

                # Extract checkpoint/model name
                if class_type in ["CheckpointLoaderSimple", "CheckpointLoader", "UNETLoader"]:
                    ckpt_name = inputs.get("ckpt_name") or inputs.get("unet_name")
                    if ckpt_name:
                        metadata["model"] = ckpt_name
                        print(f"[SendToApp] Found model: {ckpt_name}")

                # Extract prompts from CLIP Text Encode nodes
                if class_type in ["CLIPTextEncode", "CLIPTextEncodeSDXL"]:
                    text = inputs.get("text", "")
                    if text:
                        # Try to determine if positive or negative based on connections
                        # For now, use heuristics based on common negative prompt keywords
                        is_negative = self._is_likely_negative_prompt(text)
                        if is_negative and "negativePrompt" not in metadata:
                            metadata["negativePrompt"] = text
                            print(f"[SendToApp] Found negative prompt: {text[:50]}...")
                        elif not is_negative and "positivePrompt" not in metadata:
                            metadata["positivePrompt"] = text
                            print(f"[SendToApp] Found positive prompt: {text[:50]}...")

                # Extract sampler settings from KSampler nodes
                if class_type in ["KSampler", "KSamplerAdvanced", "SamplerCustom"]:
                    if "seed" in inputs:
                        seed_val = inputs["seed"]
                        # Handle both direct values and connected values
                        if isinstance(seed_val, (int, float)):
                            metadata["seed"] = int(seed_val)
                    if "steps" in inputs:
                        metadata["steps"] = inputs["steps"]
                    if "cfg" in inputs:
                        metadata["cfg"] = inputs["cfg"]
                    if "sampler_name" in inputs:
                        metadata["sampler"] = inputs["sampler_name"]
                    if "scheduler" in inputs:
                        metadata["scheduler"] = inputs["scheduler"]
                    if "denoise" in inputs:
                        metadata["denoise"] = inputs["denoise"]
                    print(f"[SendToApp] Found sampler settings from {class_type}")

                # Extract from EmptyLatentImage for dimensions (if not already set by image)
                if class_type == "EmptyLatentImage":
                    if "width" not in metadata:
                        metadata["latentWidth"] = inputs.get("width")
                    if "height" not in metadata:
                        metadata["latentHeight"] = inputs.get("height")

        except Exception as e:
            print(f"[SendToApp] Error extracting metadata: {e}")

        # Clean up None values
        metadata = {k: v for k, v in metadata.items() if v is not None}

        return metadata

    def _is_likely_negative_prompt(self, text):
        """
        Heuristic to determine if a prompt is likely a negative prompt.
        """
        negative_keywords = [
            "ugly", "blurry", "bad quality", "worst quality", "low quality",
            "deformed", "disfigured", "mutation", "mutated", "extra limbs",
            "bad anatomy", "watermark", "signature", "text", "error",
            "cropped", "jpeg artifacts", "duplicate", "morbid"
        ]
        text_lower = text.lower()
        matches = sum(1 for kw in negative_keywords if kw in text_lower)
        return matches >= 2  # If 2+ negative keywords, probably negative prompt

    def _send_to_frontend(self, data):
        """Send image data to the frontend via WebSocket."""
        try:
            print(f"[SendToApp] Broadcasting to frontend: comfyui_app_bridge.image_ready")
            PromptServer.instance.send_sync(
                "comfyui_app_bridge.image_ready",
                data
            )
            print(f"[SendToApp] Broadcast complete")
        except Exception as e:
            print(f"[SendToApp] Failed to send to frontend: {e}")
            import traceback
            traceback.print_exc()

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        """Always execute this node."""
        return float("nan")
