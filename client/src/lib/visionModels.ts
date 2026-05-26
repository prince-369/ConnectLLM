// Platforms where ALL models support vision
const VISION_PLATFORMS = new Set(['google', 'anthropic'])

// Model ID patterns that indicate vision support
const VISION_PATTERNS: RegExp[] = [
  /gpt-4o/i,
  /gpt-4\.1/i,
  /gpt-4-vision/i,
  /gpt-5/i,
  /o3/i,            // OpenAI o3 supports vision
  /o4/i,
  /llama-4/i,       // llama-4-scout / maverick support vision
  /pixtral/i,
  /qwen.*vl/i,
  /\bvl\b/i,
  /GLM-4\.6V/i,     // GLM-4.6V-Flash on LLM7 — the V means Vision
  /glm-4v/i,
  /llava/i,
  /phi.*vision/i,
  /moondream/i,
  /intern.*vl/i,
  /grok-2-vision/i,
  /grok-vision/i,
]

export function modelSupportsVision(platform: string, modelId: string): boolean {
  if (VISION_PLATFORMS.has(platform)) return true
  return VISION_PATTERNS.some(p => p.test(modelId))
}
