/**
 * Copy text, saying whether it worked. The text can still be on its way from the server: Safari only
 * lets a page copy as part of the click itself, so call this straight away and pass the promise,
 * rather than waiting for the text first.
 */
export async function copyText(text: string | Promise<string>): Promise<boolean> {
  try {
    if (typeof text !== "string" && typeof ClipboardItem !== "undefined") {
      const blob = text.then((t) => new Blob([t], { type: "text/plain" }));
      // Refused before the text arrives: nothing else would catch a failed promise.
      blob.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
    return true;
  } catch {
    return false;
  }
}
