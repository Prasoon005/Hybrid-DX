// Part of a link as text. A broken one (such as "%E0%A4") stays as it is, so the
// page can say "not found" instead of going blank.
export function decode(part) { try { return decodeURIComponent(part); } catch { return part; } }
