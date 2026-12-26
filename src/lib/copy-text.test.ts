import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./copy-text";

const clipboard = (parts: Partial<Clipboard>) => vi.stubGlobal("navigator", { clipboard: parts });

describe("copyText", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("copies text it already has", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard({ writeText });
    await expect(copyText("AB12")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("AB12");
  });

  it("starts copying during the click, before the text has arrived", async () => {
    const items: Record<string, Promise<Blob>>[] = [];
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(parts: Record<string, Promise<Blob>>) {
          items.push(parts);
        }
      },
    );
    const write = vi.fn(async () => void (await items[0]["text/plain"]));
    clipboard({ write });
    let arrive: (text: string) => void = () => {};
    const done = copyText(new Promise<string>((resolve) => (arrive = resolve)));
    expect(write).toHaveBeenCalledOnce();
    arrive("https://example.com/p/1");
    await expect(done).resolves.toBe(true);
    await expect((await items[0]["text/plain"]).text()).resolves.toBe("https://example.com/p/1");
  });

  it("says so when copying isn't allowed or the text never comes", async () => {
    clipboard({ writeText: vi.fn().mockRejectedValue(new DOMException("no", "NotAllowedError")) });
    await expect(copyText("AB12")).resolves.toBe(false);
    await expect(copyText(Promise.reject(new Error("No link")))).resolves.toBe(false);
  });
});
