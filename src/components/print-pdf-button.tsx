"use client";

/**
 * Prints a PDF straight away: it is loaded out of sight and the print window opens, so nothing else
 * of the page is printed. Phones cannot print this way, so there the PDF is opened instead.
 */
export function PrintPdfButton({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className: string;
}) {
  const print = () => {
    if (window.matchMedia("(pointer: coarse)").matches) {
      window.open(href, "_blank", "noopener");
      return;
    }
    document.getElementById("print-frame")?.remove();
    const frame = document.createElement("iframe");
    frame.id = "print-frame";
    frame.title = label;
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.location.assign(href);
      }
    };
    frame.src = href;
    document.body.appendChild(frame);
  };

  return (
    <button type="button" onClick={print} className={className}>
      {label}
    </button>
  );
}
