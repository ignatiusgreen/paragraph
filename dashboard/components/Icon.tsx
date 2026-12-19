import { ICONS, type IconName } from "@/lib/icons";

/** One icon from the Paragraph+ set. Colour comes from the text colour (currentColor). */
export function Glyph({ name, size = 20, className = "" }: { name: IconName; size?: number | string; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={`pi ${className}`.trim()} fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
  );
}
