import { describe, expect, it } from "vitest";
import { DEFAULT_MEDIA, mappingIconError, newIcon, newMapping, newStudy, studySettings } from "./study.ts";

describe("fixed and start icon among the icons (#272)", () => {
  const link = "/api/files/a/fish.png";
  const screen = (icons = [{ name: "fish", image: { link }, use: true }]) => ({ ...newMapping(), icons });

  it("refuses the image of the fixed or start icon as an icon ticked Use", () => {
    const message = 'Mapping Screen 1 has more than one icon named "fish". Please choose a different image for each icon.';
    expect(mappingIconError({ mapping1: { ...screen(), fixedIcon: { ...newMapping().fixedIcon, image: { link } } }, mapping2: null })).toBe(message);
    expect(mappingIconError({ mapping1: { ...screen(), startIcon: { ...newMapping().startIcon!, image: { link } } }, mapping2: null })).toBe(message);
    expect(mappingIconError({ mapping1: null, mapping2: { ...screen(), fixedIcon: { ...newMapping().fixedIcon, image: { link } } } })).toMatch(/^Mapping Screen 2 /);
  });

  it("accepts the image as an icon not ticked Use, and no fixed or start icon", () => {
    expect(mappingIconError({ mapping1: { ...screen([{ name: "fish", image: { link }, use: false }]), fixedIcon: { ...newMapping().fixedIcon, image: { link } } }, mapping2: null })).toBeNull();
    expect(mappingIconError({ mapping1: { ...screen(), fixedIcon: { ...newMapping().fixedIcon, image: { link: "" } } }, mapping2: null })).toBeNull();
  });

  it("leaves the default fixed icon out of the default icons, so a new study can be saved", () => {
    expect(newMapping().icons.map((i) => i.image.link)).not.toContain(DEFAULT_MEDIA.fixedIconImage);
    expect(mappingIconError(newStudy())).toBeNull();
  });

  it("still parses a study saved with such an icon", () => {
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const old = { ...s, mapping1: { ...s.mapping1!, icons: [...s.mapping1!.icons, { name: "Y", image: { link: DEFAULT_MEDIA.fixedIconImage }, use: true }] } };
    expect(studySettings.safeParse(old).success).toBe(true);
    expect(mappingIconError(old)).toMatch(/named "Y"/);
  });
});

describe("unique icon names on a Mapping screen (#111)", () => {
  it("adds the first default icon not yet on the screen, with its own image and audio", () => {
    const m = newMapping();
    expect(newIcon({ ...m, icons: m.icons.filter((i) => i.name !== "C") })).toEqual({
      name: "C",
      image: { link: "/participant/images/C.png" },
      audio: { link: "/participant/audio/C.m4a" },
      use: true,
    });
    expect(newIcon({ ...m, icons: [] }).name).toBe("A");
  });

  it("skips the name of the fixed and start icon, and adds an icon without an image when every default is taken", () => {
    const m = newMapping();
    expect(newIcon(m)).toEqual({ name: "", image: { link: "" }, use: true });
    expect(newIcon({ ...m, fixedIcon: { ...m.fixedIcon, image: { link: "" } } }).name).toBe("Y");
    const withoutB = m.icons.filter((i) => i.name !== "B");
    expect(newIcon({ ...m, icons: withoutB, startIcon: { ...m.startIcon!, image: { link: "/participant/images/B.png" } } }).image.link).toBe("");
    expect(newIcon({ ...m, icons: withoutB, fixedIcon: { ...m.fixedIcon, image: { link: "/api/files/a/b.png" }, name: "B" } }).name).toBe("Y");
    expect(newIcon({ ...m, icons: withoutB, startIcon: { ...m.startIcon!, image: { link: "/api/files/a/b.png" }, name: "B" } }).image.link).toBe("");
  });

  it("refuses an icon without an image, also when it is not ticked Use", () => {
    const m = newMapping();
    expect(mappingIconError({ mapping1: { ...m, icons: [...m.icons, newIcon(m)] }, mapping2: null })).toBe(
      "Icon 16 of Mapping Screen 1 has no image. Please choose an image or delete the icon.",
    );
    expect(mappingIconError({ mapping1: null, mapping2: { ...m, icons: [{ ...newIcon(m), use: false }] } })).toMatch(/^Icon 1 of Mapping Screen 2 has no image/);
  });

  it("refuses an icon ticked Use with the name of an uploaded fixed or start icon", () => {
    const m = newMapping();
    const uploaded = { image: { link: "/api/files/a/c.png" }, name: "C" };
    const message = 'Mapping Screen 1 has more than one icon named "C". Please choose a different image for each icon.';
    expect(mappingIconError({ mapping1: { ...m, fixedIcon: { ...m.fixedIcon, ...uploaded } }, mapping2: null })).toBe(message);
    expect(mappingIconError({ mapping1: { ...m, startIcon: { ...m.startIcon!, ...uploaded } }, mapping2: null })).toBe(message);
    const unused = m.icons.map((i) => (i.name === "C" ? { ...i, use: false } : i));
    expect(mappingIconError({ mapping1: { ...m, icons: unused, fixedIcon: { ...m.fixedIcon, ...uploaded } }, mapping2: null })).toBeNull();
  });

  it("refuses two fixed icons with the same name but different images, and still parses a study saved with them", () => {
    const m = newMapping();
    const y = { image: { link: "/api/files/a/y.png" }, name: "Y", movable: false };
    const message = 'Mapping Screen 1 has more than one icon named "Y". Please choose a different image for each icon.';
    const withStart = { ...m, startIcon: { ...y, position: "left-center" as const } };
    const withCenter = { ...m, centerIcon: { ...y, position: "center" as const } };
    expect(mappingIconError({ mapping1: withStart, mapping2: null })).toBe(message);
    expect(mappingIconError({ mapping1: withCenter, mapping2: null })).toBe(message);
    const noEnd = { ...m.fixedIcon, image: { link: "" } };
    expect(mappingIconError({ mapping1: { ...withCenter, fixedIcon: noEnd }, mapping2: null })).toBeNull();
    expect(mappingIconError({ mapping1: { ...withCenter, fixedIcon: noEnd, startIcon: { ...y, image: { link: "/api/files/b/y.png" }, position: "left-center" } }, mapping2: null })).toBe(message);
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    expect(studySettings.safeParse({ ...s, mapping1: withCenter }).success).toBe(true);
  });

  it("refuses two icons with the same name, also when one is not ticked Use", () => {
    const m = newMapping();
    expect(mappingIconError({ mapping1: { ...m, icons: [...m.icons, { ...m.icons[0]! }] }, mapping2: null })).toBe(
      'Mapping Screen 1 has more than one icon named "A". Please choose a different image for each icon.',
    );
    expect(mappingIconError({ mapping1: m, mapping2: { ...m, icons: [...m.icons, { ...m.icons[3]!, use: false }] } })).toMatch(/^Mapping Screen 2 .* named "D"/);
  });

  it("accepts the icons Add icon makes, and still parses a study saved with a name twice", () => {
    const m = { ...newMapping(), fixedIcon: { ...newMapping().fixedIcon, image: { link: "" } } };
    const icons = m.icons.filter((i) => i.name !== "C" && i.name !== "D");
    for (let k = 0; k < 3; k++) icons.push(newIcon({ ...m, icons }));
    expect(icons.slice(-3).map((i) => i.name)).toEqual(["C", "D", "Y"]);
    expect(mappingIconError({ mapping1: { ...m, icons }, mapping2: null })).toBeNull();
    const s = { ...newStudy(), topic: "Fish", barChart: null, introduction: { ...newStudy().introduction, message: "Hi" }, thankYou: { ...newStudy().thankYou, message: "Bye" } };
    const old = { ...s, mapping1: { ...s.mapping1!, icons: [...s.mapping1!.icons, { ...s.mapping1!.icons[0]! }] } };
    expect(studySettings.safeParse(old).success).toBe(true);
    expect(mappingIconError(old)).toMatch(/named "A"/);
  });
});
