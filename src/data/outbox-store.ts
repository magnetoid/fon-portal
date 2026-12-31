"use client";

/** What happens to the messages in the outbox: checked against today's cases and applications, and tried again. */
import { getCases } from "./cases-store";
import { getHiring } from "./people-store";
import { getSettings, updateSettings } from "./settings-store";
import { simulateDue } from "./settings";
import { stepProblem, tryAgain } from "./step-mail";

export function runOutbox() {
  const { messages, rules } = getSettings();
  const now = Date.now();
  updateSettings({ messages: simulateDue(messages, rules, now, (m) => stepProblem(m, getCases(), getHiring().applications)) });
}
/** Only blocked messages can be tried again. A sent or skipped one never goes out twice. */
export function retryMessage(id: string) {
  const { messages, defaults } = getSettings();
  updateSettings({ messages: messages.map((m) => {
    if (m.id !== id) return m;
    const c = m.about?.kind === "case" ? getCases().find((x) => x.id === m.about!.id) : undefined;
    return tryAgain(m, defaults.sender, new Date().toISOString(), m.side === "external" && c?.contact ? `${c.party} (${c.contact})` : "");
  }) });
}
