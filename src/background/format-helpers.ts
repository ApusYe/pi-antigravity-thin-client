const REASONING_SUFFIX = /^(.+)-(minimal|low|medium|high|xhigh|max)$/;

export function formatDuration(totalSeconds: number): string {
	const total = Math.max(0, Math.floor(totalSeconds));
	if (total < 60) return `${total} s`;
	const days = Math.floor(total / 86_400);
	const hours = Math.floor((total % 86_400) / 3_600);
	const minutes = Math.floor((total % 3_600) / 60);
	const seconds = total % 60;
	const parts: string[] = [];
	if (days > 0) parts.push(`${days}d`);
	if (hours > 0) parts.push(`${hours}h`);
	if (minutes > 0) parts.push(`${minutes}m`);
	if (seconds > 0) parts.push(`${seconds}s`);
	return parts.join(" ");
}

/** Collapse line breaks and tabs to a single space for one-line UI rows. */
export function singleLine(text: string): string {
	return text.replace(/\s*[\r\n\t\f\v\u2028\u2029]\s*/g, " ");
}

/** `gemini-4-neon-high` -> base model `gemini-4-neon`, reasoning level `high`. */
export function splitAgyModel(id: string): { baseId: string; reasoning?: string } {
	const match = REASONING_SUFFIX.exec(id.trim());
	return match ? { baseId: match[1], reasoning: match[2] } : { baseId: id.trim() };
}
