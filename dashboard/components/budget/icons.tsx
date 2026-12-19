// The budget portal's icons, drawn from the shared Paragraph+ set (lib/icons.ts).
import { ICONS, type IconName } from "@/lib/icons";

const P: Record<string, IconName> = {
  home: "home", calendar: "calendar", list: "list", sheet: "document", globe: "globe", sigma: "sigma", coins: "coins",
  info: "info", history: "history", download: "download", plus: "add", chev: "arrow", back: "back", dots: "more",
  trash: "trash", up: "up", down: "down", copy: "copy", undo: "undo", redo: "redo", film: "film", clock: "clock",
  people: "people", flag: "flag", search: "search", archive: "archive",
};

export function Icon({ name, className = "ic" }: { name: keyof typeof P | string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[P[name] ?? "info"] }} />
  );
}
