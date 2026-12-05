export function getFallbackModels(model: string): string[];
export function buildModelGenerationConfig(
  model: string,
  mode: 'REAL_TIME' | 'TURN_BASED',
  systemPrompt: string
): {
  systemInstruction: string;
  responseMimeType: string;
  responseSchema: unknown;
  temperature: number;
  maxOutputTokens: number;
  thinkingConfig: { thinkingLevel: 'low' | 'medium' | 'high' };
};
