const personalLimits = new Set([
  'daily_chat_limit', 'daily_deep_review_limit', 'insufficient_credits', 'voice_limit'
]);

export function coachAvailability(error) {
  if (personalLimits.has(error?.message)) return error.message;
  if (error?.message === 'concurrency_limit') return 'temporarily_busy';
  return 'service_unavailable';
}
