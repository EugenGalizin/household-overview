// Thin pdf.js wrapper: turns a PDF into positioned text items per page.
// `getDocument` is injected so the same code runs in Node (tests, tools) and in the browser.

/**
 * @param {Function} getDocument pdf.js getDocument
 * @param {Uint8Array} data PDF bytes
 */
export async function extractPages(getDocument, data) {
  const task = getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
  });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items = content.items
        .filter((i) => typeof i.str === "string" && i.str.trim() !== "")
        .map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], width: i.width }));
      pages.push({ items });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
