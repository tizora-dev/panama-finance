// Which Help items a person sees, and the search over them. Pure.

import type { Block, HelpItem, HelpSection } from "@/lib/help/content";

/** All the words of an item, for searching (lower case). */
export function itemText(item: HelpItem): string {
  const parts: string[] = [item.q];
  const block = (b: Block) => {
    switch (b.type) {
      case "p":
      case "note":
        parts.push(b.text);
        break;
      case "ul":
      case "ol":
        parts.push(...b.items);
        break;
      case "example":
        parts.push(b.title, ...b.rows.flat());
        break;
      case "table":
        parts.push(...b.head, ...b.rows.flat());
        break;
    }
  };
  item.blocks.forEach(block);
  return parts.join(" ").toLowerCase();
}

/** An agent does not see the items that are for the Owner only (and a section left empty disappears). */
export function visibleFor(sections: HelpSection[], role: "OWNER" | "AGENT"): HelpSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => role === "OWNER" || !item.ownerOnly),
    }))
    .filter((section) => section.items.length > 0);
}

/** Items that contain every word typed (any order). An empty search keeps everything. */
export function searchHelp(sections: HelpSection[], query: string): HelpSection[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return sections;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const text = itemText(item);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((section) => section.items.length > 0);
}
