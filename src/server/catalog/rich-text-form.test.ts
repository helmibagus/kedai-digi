import { describe, expect, it } from "vitest";
import { htmlToText, textToHtml } from "./rich-text";

describe("textToHtml / htmlToText", () => {
  it("turns paragraphs and '- ' lines into safe HTML and back", () => {
    const html = textToHtml(
      "Akun siap pakai.\n\n- Login & password\n- 2FA aktif\n\nCatatan <script>x</script>",
    );
    expect(html).toBe(
      "<p>Akun siap pakai.</p><ul><li>Login &amp; password</li><li>2FA aktif</li></ul><p>Catatan &lt;script&gt;x&lt;/script&gt;</p>",
    );
    expect(htmlToText(html)).toBe(
      "Akun siap pakai.\n\n- Login & password\n- 2FA aktif\n\nCatatan <script>x</script>",
    );
  });

  it("handles a paragraph followed by a list in one block", () => {
    expect(textToHtml("Isi paket:\n- A\n- B")).toBe("<p>Isi paket:</p><ul><li>A</li><li>B</li></ul>");
  });
});
