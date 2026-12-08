import { describe, expect, it } from "vitest";
import { absoluteUrl } from "./rich-text.ts";

describe("absoluteUrl", () => {
  it("adds https:// to a link without a scheme", () => {
    expect(absoluteUrl("www.m-tool.org")).toBe("https://www.m-tool.org");
    expect(absoluteUrl(" www.pik-potsdam.de/consent?x=1 ")).toBe("https://www.pik-potsdam.de/consent?x=1");
    expect(absoluteUrl("//example.org")).toBe("https://example.org");
    expect(absoluteUrl("survey.example/start?participant={USER_ID}")).toBe("https://survey.example/start?participant={USER_ID}");
  });

  it("treats a port as part of the host", () => {
    expect(absoluteUrl("www.example.org:8080/form")).toBe("https://www.example.org:8080/form");
  });

  it("keeps links with a scheme, so sanitising can still remove javascript:", () => {
    expect(absoluteUrl("http://example.org")).toBe("http://example.org");
    expect(absoluteUrl("HTTPS://example.org")).toBe("HTTPS://example.org");
    expect(absoluteUrl("mailto:info@example.org")).toBe("mailto:info@example.org");
    // A digit after the colon is a port, except for the schemes the links may have.
    expect(absoluteUrl("mailto:123@example.org")).toBe("mailto:123@example.org");
    expect(absoluteUrl("javascript:alert(1)")).toBe("javascript:alert(1)");
  });

  it("keeps an empty link empty", () => {
    expect(absoluteUrl("")).toBe("");
    expect(absoluteUrl("  ")).toBe("");
  });
});
