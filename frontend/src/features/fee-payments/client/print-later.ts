import { ApiError } from "@/lib/shared/api-error";

// Opens the print window at once (inside the click, so pop-up blockers allow
// it), then writes the page once it has loaded and opens the print dialog.
const printLater = async (load: () => Promise<string>): Promise<void> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing…</p>");
  try {
    const html = await load();
    view.document.open();
    view.document.write(html);
    view.document.close();
    view.focus();
    view.print();
  } catch (error) {
    view.close();
    throw error;
  }
};

export { printLater };
