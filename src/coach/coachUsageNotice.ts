const limits = {
  daily_chat_limit: ["You've reached your daily coaching limit", "Your conversational coaching allowance resets at midnight UTC.", true],
  daily_deep_review_limit: ["You've reached your daily analysis limit", "Your deep review allowance resets at midnight UTC. You can still explore positions on the board.", true],
  insufficient_credits: ["You've used your coaching credits", "You can use the board and study tools while you wait for your next daily credit grant.", true],
  voice_limit: ["You've reached your neural voice limit", "Your voice allowance resets at midnight UTC. Text coaching remains available.", true],
  provider_rate_limit: ["The coaching provider is busy", "Try again in a little while, or continue with the board and study tools.", false],
  temporarily_busy: ["Cedar is busy right now", "Wait for the current turn to finish, or continue with the board and study tools.", false],
  service_unavailable: ["Online coaching is temporarily unavailable", "You can keep studying with the board and local tools.", false]
} as const;

export function mountCoachUsageNotice(root: HTMLElement, playerId: string) {
  const dialog = document.createElement("dialog");
  dialog.className = "coach-setup-dialog";
  dialog.setAttribute("aria-labelledby", "coach-usage-heading");
  dialog.innerHTML = '<h2 id="coach-usage-heading"></h2><p></p><div class="coach-setup-actions"><a href="/plans">Request an upgrade</a><button type="button">Continue with free features</button></div>';
  root.append(dialog);
  const heading = dialog.querySelector("h2")!;
  const description = dialog.querySelector("p")!;
  const upgrade = dialog.querySelector("a")!;
  dialog.querySelector("button")!.addEventListener("click", () => dialog.close());
  const shown = new Set<string>();
  return (code: unknown): boolean => {
    if (typeof code !== "string" || !Object.hasOwn(limits, code)) return false;
    const [title, message, personal] = limits[code as keyof typeof limits];
    const event = personal ? code + new Date().toISOString().slice(0, 10) : code;
    const key = "cedar.coach.limit:" + playerId + ":" + event;
    let seen = shown.has(event);
    try { if (personal && sessionStorage.getItem(key)) seen = true; } catch { /* Storage may be blocked. */ }
    if (!seen && !dialog.open) {
      shown.add(event);
      try { if (personal) sessionStorage.setItem(key, "1"); } catch { /* In-memory deduplication still applies. */ }
      heading.textContent = title;
      description.textContent = message;
      upgrade.hidden = !personal;
      dialog.showModal();
    }
    return true;
  };
}
