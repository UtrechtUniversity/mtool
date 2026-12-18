import { UNSUPPORTED_MEDIA_MESSAGE } from "@mtool/schemas";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../db/client.ts";
import { validSettings } from "../fixtures.ts";
import { loggedIn, testApp } from "../test-util.ts";

function multipart(fields: Record<string, string>, file?: { name: string; content: Buffer }) {
  const boundary = "----mtooltest";
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  if (file) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`));
    parts.push(file.content, Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

describe.runIf(process.env.DATABASE_URL)("media", () => {
  const conn = createDb(process.env.DATABASE_URL ?? "");
  const t = testApp(conn.db, { MAX_FILE_SIZE_MB: 0.001 });
  afterAll(async () => {
    await t.app.close();
    await conn.close();
  });
  const upload = (cookie: string, fields: Record<string, string>, file?: { name: string; content: Buffer }) => {
    const body = multipart(fields, file);
    return t.app.inject({ method: "POST", url: "/api/media", payload: body.payload, headers: { ...body.headers, cookie } });
  };
  const png = { name: "fish stock.png", content: Buffer.from("not really a png") };

  it("uploads, lists, serves publicly and deletes a file", async () => {
    const { cookie, id } = await loggedIn(t);
    const res = await upload(cookie, { name: "fish", note: "a note" }, png);
    expect(res.statusCode).toBe(200);
    const entry = res.json();
    expect(entry).toMatchObject({ name: "fish", type: "image", note: "a note", filename: "fish stock.png", link: `/api/files/${id}/fish%20stock.png` });

    const list = await t.app.inject({ method: "GET", url: "/api/media", headers: { cookie } });
    expect(list.json()).toHaveLength(1);

    const file = await t.app.inject({ method: "GET", url: entry.link });
    expect(file.statusCode).toBe(200);
    expect(file.body).toBe("not really a png");

    expect((await t.app.inject({ method: "DELETE", url: `/api/media/${entry.id}`, headers: { cookie } })).statusCode).toBe(200);
    expect((await t.app.inject({ method: "GET", url: entry.link })).statusCode).toBe(404);
  });

  it("refuses duplicates, missing fields and too large files", async () => {
    const { cookie } = await loggedIn(t);
    await upload(cookie, { name: "fish" }, png);
    expect((await upload(cookie, { name: "fish" }, { ...png, name: "other.png" })).json().message).toBe(
      "User media with given name and type has already been uploaded!",
    );
    expect((await upload(cookie, { name: "other" }, png)).json().message).toBe("User media with given name has already been uploaded!");
    expect((await upload(cookie, { name: "" }, { ...png, name: "x.png" })).statusCode).toBe(400);
    const big = await upload(cookie, { name: "big" }, { name: "big.mp4", content: Buffer.alloc(5000) });
    expect(big.statusCode).toBe(403);
    expect(big.json().message).toBe("Media file is too large. Allowed are 0.001 Mb.");
  });

  it("refuses to delete a file that a study uses, and other researchers' files", async () => {
    const { cookie } = await loggedIn(t);
    const entry = (await upload(cookie, { name: "welcome" }, { name: "welcome.mp3", content: Buffer.from("x") })).json();
    const settings = validSettings();
    settings.introduction.audio = { link: entry.link };
    await t.app.inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } });
    const res = await t.app.inject({ method: "DELETE", url: `/api/media/${entry.id}`, headers: { cookie } });
    expect(res.json().message).toBe("Could not delete file! Currently in use in study.");

    const other = await loggedIn(t);
    expect((await t.app.inject({ method: "DELETE", url: `/api/media/${entry.id}`, headers: { cookie: other.cookie } })).statusCode).toBe(400);
    expect((await t.app.inject({ method: "GET", url: "/api/media", headers: { cookie: other.cookie } })).json()).toEqual([]);
  });

  it("keeps the consent audio of a study: it can't be deleted, and a duplicate and a rename keep it (#366)", async () => {
    const { cookie } = await loggedIn(t);
    const entry = (await upload(cookie, { name: "consent", type: "audio" }, { name: "consent.mp3", content: Buffer.from("x") })).json();
    const settings = validSettings({ consentText: "Do you agree?", consentAudio: { link: entry.link } });
    const study = (await t.app.inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } })).json();
    const remove = () => t.app.inject({ method: "DELETE", url: `/api/media/${entry.id}`, headers: { cookie } });
    expect((await remove()).json().message).toBe("Could not delete file! Currently in use in study.");

    const copy = (await t.app.inject({ method: "POST", url: `/api/studies/${study.id}/duplicate`, headers: { cookie } })).json();
    expect((await t.app.inject({ method: "PATCH", url: `/api/media/${entry.id}`, payload: { name: "renamed" }, headers: { cookie } })).statusCode).toBe(200);
    for (const id of [study.id, copy.id]) {
      expect((await t.app.inject({ method: "GET", url: `/api/session-data?study-id=${id}` })).json().consentAudio).toBe(entry.link);
    }

    // Back to "None" in both studies: the file is free again.
    for (const s of [study, copy]) {
      const none = { ...s.settings, consentAudio: undefined };
      expect((await t.app.inject({ method: "PUT", url: `/api/studies/${s.id}`, payload: { settings: none }, headers: { cookie } })).statusCode).toBe(200);
    }
    expect((await remove()).statusCode).toBe(200);
  });

  it("renames a file; studies using it keep working", async () => {
    const { cookie } = await loggedIn(t);
    const entry = (await upload(cookie, { name: "welcome" }, { name: "welcome.mp3", content: Buffer.from("x") })).json();
    await upload(cookie, { name: "taken" }, { name: "taken.mp3", content: Buffer.from("x") });
    const settings = validSettings();
    settings.introduction.audio = { link: entry.link };
    const study = (await t.app.inject({ method: "POST", url: "/api/studies", payload: { settings }, headers: { cookie } })).json();
    const rename = (name: string, c = cookie) => t.app.inject({ method: "PATCH", url: `/api/media/${entry.id}`, payload: { name }, headers: { cookie: c } });

    const res = await rename(" hello ");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: entry.id, name: "hello", filename: "welcome.mp3", link: entry.link });
    expect((await t.app.inject({ method: "GET", url: entry.link })).statusCode).toBe(200);
    const participant = await t.app.inject({ method: "GET", url: `/api/session-data?study-id=${study.id}` });
    expect(participant.json().welcomeAudio).toBe(entry.link);

    expect((await rename("taken")).json().message).toBe("User media with given name and type has already been uploaded!");
    expect((await rename(" ")).statusCode).toBe(400);
    const other = await loggedIn(t);
    expect((await rename("mine", other.cookie)).statusCode).toBe(400);
  });

  it("takes the type from the file and refuses an unsupported file", async () => {
    const { cookie } = await loggedIn(t);
    const x = Buffer.from("x");
    expect((await upload(cookie, { name: "icon" }, { name: "Icon.PNG", content: x })).json().type).toBe("image");
    expect((await upload(cookie, { name: "sound" }, { name: "sound.flac", content: x })).json().type).toBe("audio");
    expect((await upload(cookie, { name: "intro" }, { name: "intro.mp4", content: x })).json().type).toBe("video");
    expect((await upload(cookie, { name: "talk", type: "audio" }, { name: "talk.mp4", content: x })).json().type).toBe("video");
    expect((await upload(cookie, { name: "food" }, { name: "food.m4a", content: x })).json().type).toBe("audio");
    const unknown = await upload(cookie, { name: "notes" }, { name: "notes.txt", content: x });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().message).toBe(UNSUPPORTED_MEDIA_MESSAGE);
  });

  it("moves a file into a folder and back; name, file name and link stay", async () => {
    const { cookie } = await loggedIn(t);
    const entry = (await upload(cookie, { name: "fish" }, png)).json();
    expect(entry).toMatchObject({ folderId: null });
    const folder = (await t.app.inject({ method: "POST", url: "/api/media-folders", payload: { name: "Icons" }, headers: { cookie } })).json();
    const patch = (payload: object, c = cookie) => t.app.inject({ method: "PATCH", url: `/api/media/${entry.id}`, payload, headers: { cookie: c } });

    expect((await patch({ folderId: folder.id })).json()).toMatchObject({ name: "fish", filename: "fish stock.png", link: entry.link, folderId: folder.id });
    expect((await patch({ folderId: null })).json()).toMatchObject({ name: "fish", folderId: null });

    const other = await loggedIn(t);
    const theirs = (await t.app.inject({ method: "POST", url: "/api/media-folders", payload: { name: "Theirs" }, headers: { cookie: other.cookie } })).json();
    expect((await patch({ folderId: theirs.id })).json().message).toBe("User doesn't own a folder with given ID!");
    expect((await upload(cookie, { name: "x", folderId: theirs.id }, { name: "x.png", content: Buffer.from("x") })).statusCode).toBe(400);
  });

  it("creates, renames, moves and deletes folders", async () => {
    const { cookie } = await loggedIn(t);
    const call = (method: "POST" | "PATCH" | "DELETE", url: string, payload?: object, c = cookie) =>
      t.app.inject({ method, url: `/api${url}`, payload, headers: { cookie: c } });
    const create = async (name: string, parentId?: string) => (await call("POST", "/media-folders", { name, parentId })).json();

    const studyA = await create("Study A");
    const icons = await create("Icons", studyA.id);
    const studyB = await create("Study B");
    await create("Icons", studyB.id);
    expect((await call("POST", "/media-folders", { name: " Icons ", parentId: studyA.id })).json().message).toBe(
      "A folder with this name already exists here. Please choose another name.",
    );
    expect((await call("POST", "/media-folders", { name: "  " })).statusCode).toBe(400);

    expect((await call("PATCH", `/media-folders/${icons.id}`, { name: "Images" })).json()).toMatchObject({ name: "Images", parentId: studyA.id });
    expect((await call("PATCH", `/media-folders/${studyA.id}`, { parentId: icons.id })).json().message).toBe("A folder can't be moved into itself.");
    expect((await call("PATCH", `/media-folders/${studyA.id}`, { parentId: studyA.id })).json().message).toBe("A folder can't be moved into itself.");
    expect((await call("PATCH", `/media-folders/${icons.id}`, { parentId: null })).json()).toMatchObject({ parentId: null });
    expect((await call("PATCH", `/media-folders/${icons.id}`, { parentId: studyA.id })).json()).toMatchObject({ parentId: studyA.id });

    const file = (await upload(cookie, { name: "fish", folderId: icons.id }, png)).json();
    expect(file.folderId).toBe(icons.id);
    expect((await call("DELETE", `/media-folders/${studyA.id}`)).json().message).toBe("Folder has been deleted!");
    const folders = (await t.app.inject({ method: "GET", url: "/api/media-folders", headers: { cookie } })).json();
    expect(folders).toEqual(expect.arrayContaining([{ id: icons.id, name: "Images", parentId: null }]));
    expect(folders).toHaveLength(3);
    expect((await call("DELETE", `/media-folders/${icons.id}`)).statusCode).toBe(200);
    const [moved] = (await t.app.inject({ method: "GET", url: "/api/media", headers: { cookie } })).json();
    expect(moved).toMatchObject({ id: file.id, folderId: null });

    // Deleting Study B would put its "Icons" next to another "Icons" at the top.
    expect(await create("Icons")).toMatchObject({ name: "Icons", parentId: null });
    expect((await call("DELETE", `/media-folders/${studyB.id}`)).json().message).toBe(
      "Could not delete folder! The folder above already has a folder with the same name as one inside it.",
    );
    const afterRefusal = (await t.app.inject({ method: "GET", url: "/api/media-folders", headers: { cookie } })).json();
    expect(afterRefusal).toHaveLength(3);
    expect(afterRefusal).toEqual(expect.arrayContaining([{ id: studyB.id, name: "Study B", parentId: null }]));

    const other = await loggedIn(t);
    expect((await call("PATCH", `/media-folders/${studyB.id}`, { name: "Mine" }, other.cookie)).statusCode).toBe(400);
    expect((await call("DELETE", `/media-folders/${studyB.id}`, undefined, other.cookie)).statusCode).toBe(400);
    expect((await call("POST", "/media-folders", { name: "Sub", parentId: studyB.id }, other.cookie)).statusCode).toBe(400);
    expect((await t.app.inject({ method: "GET", url: "/api/media-folders", headers: { cookie: other.cookie } })).json()).toEqual([]);
  });

  it("deletes a folder that holds a folder with its own name", async () => {
    const { cookie } = await loggedIn(t);
    const call = (method: "POST" | "DELETE", url: string, payload?: object) => t.app.inject({ method, url: `/api${url}`, payload, headers: { cookie } });
    const outer = (await call("POST", "/media-folders", { name: "Icons" })).json();
    const inner = (await call("POST", "/media-folders", { name: "Icons", parentId: outer.id })).json();
    expect((await call("DELETE", `/media-folders/${outer.id}`)).json().message).toBe("Folder has been deleted!");
    expect((await t.app.inject({ method: "GET", url: "/api/media-folders", headers: { cookie } })).json()).toEqual([{ id: inner.id, name: "Icons", parentId: null }]);
  });

  it("moving two folders into each other at the same time leaves no cycle", async () => {
    const { cookie } = await loggedIn(t);
    const call = (method: "POST" | "PATCH", url: string, payload: object) => t.app.inject({ method, url: `/api${url}`, payload, headers: { cookie } });
    for (let round = 0; round < 5; round++) {
      const a = (await call("POST", "/media-folders", { name: `A${round}` })).json();
      const b = (await call("POST", "/media-folders", { name: `B${round}` })).json();
      const results = await Promise.all([call("PATCH", `/media-folders/${a.id}`, { parentId: b.id }), call("PATCH", `/media-folders/${b.id}`, { parentId: a.id })]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    }
    const folders: { id: string; parentId: string | null }[] = (await t.app.inject({ method: "GET", url: "/api/media-folders", headers: { cookie } })).json();
    for (const f of folders) {
      let steps = 0;
      for (let p = f.parentId; p; p = folders.find((x) => x.id === p)!.parentId) expect(++steps).toBeLessThan(folders.length);
    }
  });

  it("requires a login", async () => {
    expect((await t.app.inject({ method: "GET", url: "/api/media" })).statusCode).toBe(401);
    expect((await t.app.inject({ method: "GET", url: "/api/media-folders" })).statusCode).toBe(401);
  });
});
