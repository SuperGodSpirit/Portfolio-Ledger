export const deepDiveMessages = {
  quota: "Gemini’s quota is exhausted for this project. Ask an administrator to check AI Studio’s rate limits and billing before retrying.",
  unavailable: "Gemini is temporarily unavailable. Try again later.",
  incomplete: "Gemini returned an incomplete report. Try generating it again.",
  configuration: "Deep Dive is unavailable. Ask an administrator to check the Gemini configuration.",
  failed: "Deep Dive couldn’t be generated. Try again later.",
};

export function describeDeepDiveError(error: string | undefined): string {
  if (error && Object.values(deepDiveMessages).some(message => message === error)) return error;
  if (error && /(?:Gemini API Error: 429|RESOURCE_EXHAUSTED)/i.test(error)) return deepDiveMessages.quota;
  if (error && /parse Deep Dive report as JSON|No candidates returned/i.test(error)) return deepDiveMessages.incomplete;
  return deepDiveMessages.failed;
}
