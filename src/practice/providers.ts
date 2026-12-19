export const LIVE = 'gemini-4-live';
export const FLASH = 'gemini-3.6-flash';
// Keep the original 'gemini' value for saved Flash sessions.
export type Provider = 'ollama' | 'guide' | 'gemini' | typeof LIVE;

export const providerLabels: Record<Provider, string> = {
  ollama: 'Local AI',
  guide: 'Built-in guide',
  gemini: 'Gemini 3.6 Flash',
  [LIVE]: 'Gemini 4 Live',
};

export function isGemini(provider: unknown): provider is 'gemini' | typeof LIVE {
  return provider === 'gemini' || provider === LIVE;
}
