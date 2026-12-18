import {
  hasVisibleContent,
  htmlToPlainText,
  sanitizeEmailHtml,
} from "./email-html.util";

describe("sanitizeEmailHtml", () => {
  it("keeps normal formatting", () => {
    const html =
      '<p><strong>Bold</strong> <em>italic</em> <u>under</u></p><ul><li>one</li></ul><ol><li>two</li></ol>';
    expect(sanitizeEmailHtml(html)).toBe(html);
  });

  it("removes scripts, event handlers, iframes and forms", () => {
    const out = sanitizeEmailHtml(
      '<p onclick="alert(1)">hi</p><script>alert(1)</script><iframe src="https://x"></iframe><form action="https://x"><input name="p"></form><img src="https://ok.example/a.png" onerror="alert(1)">',
    );
    expect(out).not.toMatch(/script|onclick|onerror|iframe|form|input|alert/i);
    expect(out).toContain('<img src="https://ok.example/a.png" style="max-width:100%;height:auto" />');
    expect(out).toContain("<p>hi</p>");
  });

  it("drops javascript: and data: URLs", () => {
    const out = sanitizeEmailHtml(
      '<a href="javascript:alert(1)">x</a><a href="data:text/html,hi">y</a><img src="data:image/png;base64,AAAA"><a href="https://quotecheckit.com">ok</a>',
    );
    expect(out).not.toMatch(/javascript:|data:/i);
    expect(out).not.toContain("<img");
    expect(out).toContain('href="https://quotecheckit.com"');
  });

  it("keeps an image's chosen size and stops it overflowing small screens", () => {
    expect(
      sanitizeEmailHtml('<img src="https://a.com/x.png" alt="logo" style="width: 300px; height: 120px">'),
    ).toBe('<img src="https://a.com/x.png" alt="logo" style="width:300px;height:120px;max-width:100%" />');
    expect(sanitizeEmailHtml('<img src="https://a.com/x.png" style="width:300px">')).toBe(
      '<img src="https://a.com/x.png" style="width:300px;max-width:100%;height:auto" />',
    );
  });

  it("does not count an image with an unsafe src as content", () => {
    expect(hasVisibleContent(sanitizeEmailHtml('<img src="data:image/png;base64,AAAA">'))).toBe(false);
  });

  it("forces safe link attributes", () => {
    expect(sanitizeEmailHtml('<a href="https://a.com" target="_self">a</a>')).toBe(
      '<a href="https://a.com" target="_blank" rel="noopener noreferrer">a</a>',
    );
  });

  it("keeps safe styles and drops dangerous ones", () => {
    const out = sanitizeEmailHtml(
      '<p style="color: #ff0000; text-align: center; background-image: url(https://evil); position: fixed">x</p>',
    );
    expect(out).toContain("color:#ff0000");
    expect(out).toContain("text-align:center");
    expect(out).not.toMatch(/background-image|position|url\(/);
  });

  it("removes <style> blocks with their contents", () => {
    expect(sanitizeEmailHtml("<style>body{display:none}</style><p>x</p>")).toBe(
      "<p>x</p>",
    );
  });
});

describe("htmlToPlainText", () => {
  it("turns blocks and breaks into lines and decodes entities", () => {
    expect(
      htmlToPlainText("<p>Hello &amp; welcome</p><p>Line<br>two</p><ul><li>a</li><li>b</li></ul>"),
    ).toBe("Hello & welcome\nLine\ntwo\n• a\n• b");
  });
});

describe("hasVisibleContent", () => {
  it("is false for empty editor output", () => {
    expect(hasVisibleContent(sanitizeEmailHtml("<p><br></p><p>&nbsp;</p>"))).toBe(false);
  });

  it("is true for text or an image", () => {
    expect(hasVisibleContent("<p>x</p>")).toBe(true);
    expect(hasVisibleContent('<img src="https://a.com/x.png" />')).toBe(true);
  });
});
