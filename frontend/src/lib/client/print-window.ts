import { ApiError } from "@/lib/shared/api-error";

// Opens a print window at once (still inside the click, so pop-up blockers
// allow it), builds the page, writes it, waits for its images and prints.
// The window closes if building fails.

const printPage = async (what: string, build: () => Promise<string>): Promise<void> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError(`Allow pop-ups for this site to print the ${what}.`, { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write(`<p style='font-family: Arial, sans-serif'>Preparing the ${what}…</p>`);
  try {
    const html = await build();
    view.document.open();
    view.document.write(html);
    view.document.close();
    await Promise.all(
      Array.from(view.document.images).map((image) =>
        image.complete
          ? null
          : new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
            }),
      ),
    );
    view.focus();
    view.print();
  } catch (error) {
    view.close();
    throw error;
  }
};

// The printed-on date, Asia/Dhaka: "2 Dec 2026".
const printedOn = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(now);

export { printedOn, printPage };
