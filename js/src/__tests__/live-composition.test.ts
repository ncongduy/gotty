import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendCompositionLive, textDelta } from "../live-composition";

const DEL = "\x7f";

describe("textDelta", () => {
  it("is what was appended", () => {
    expect(textDelta("", "e")).toBe("e");
    expect(textDelta("ec", "ech")).toBe("h");
  });

  it("is empty when nothing changed", () => {
    expect(textDelta("echo", "echo")).toBe("");
  });

  it("is one DEL per character removed", () => {
    expect(textDelta("echo", "ec")).toBe(DEL + DEL);
  });

  it("rewrites from the first difference, e.g. an autocorrected word", () => {
    expect(textDelta("teh", "the ")).toBe(DEL + DEL + "he ");
    expect(textDelta("tie", "tiê")).toBe(DEL + "ê");
  });

  it("counts an emoji as one character", () => {
    expect(textDelta("a😀", "a")).toBe(DEL);
    expect(textDelta("😀", "😁")).toBe(DEL + "😁");
  });
});

describe("sendCompositionLive", () => {
  let elem: HTMLElement;
  let textarea: HTMLTextAreaElement;
  let active: boolean;
  let sent: string[];
  // Event types that got through to the textarea, where xterm listens.
  let seen: string[];

  beforeEach(() => {
    elem = document.createElement("div");
    textarea = document.createElement("textarea");
    elem.append(textarea);
    document.body.append(elem);
    active = true;
    sent = [];
    seen = [];
    for (const type of ["keydown", "compositionstart", "compositionupdate", "compositionend", "input"]) {
      textarea.addEventListener(type, () => seen.push(type), true);
    }
    sendCompositionLive(elem, textarea, () => active, (data) => sent.push(data));
  });

  afterEach(() => {
    elem.remove();
    vi.restoreAllMocks();
  });

  const fire = (event: Event) => textarea.dispatchEvent(event);
  const keydown = (keyCode: number) => fire(new KeyboardEvent("keydown", { keyCode, bubbles: true }));
  const composition = (type: string) => fire(new CompositionEvent(type, { bubbles: true }));

  // Change the text the way a browser does: beforeinput, the change, input.
  function edit(value: string) {
    fire(new InputEvent("beforeinput", { bubbles: true }));
    textarea.value = value;
    fire(new InputEvent("input", { bubbles: true }));
  }

  // One keystroke of a composing keyboard, in Chromium's event order.
  function compose(value: string) {
    keydown(229);
    composition("compositionupdate");
    edit(value);
  }

  it("sends each character as it is composed, and only once", () => {
    keydown(229);
    composition("compositionstart");
    compose("b");
    compose("bd");
    compose("bd ");
    composition("compositionend");
    expect(sent).toEqual(["b", "d", " "]);
  });

  it("hides the composition from xterm, which would send it again", () => {
    keydown(229);
    composition("compositionstart");
    compose("b");
    composition("compositionend");
    expect(seen).toEqual([]);
  });

  it("sends only the change when the keyboard re-opens a sent word", () => {
    compose("echo");
    composition("compositionstart");
    compose("ech");
    expect(sent).toEqual(["echo", DEL]);
  });

  it("leaves ordinary keys to xterm", () => {
    keydown(65);
    edit("a");
    expect(sent).toEqual([]);
    expect(seen).toEqual(["keydown", "input"]);
  });

  it("leaves ordinary keys to xterm again after a composition", () => {
    composition("compositionstart");
    compose("ls");
    composition("compositionend");
    keydown(13);
    edit("ls\n");
    expect(sent).toEqual(["ls"]);
    expect(seen).toEqual(["keydown", "input"]);
  });

  it("leaves compositions to xterm while inactive", () => {
    active = false;
    composition("compositionstart");
    compose("ni");
    composition("compositionend");
    expect(sent).toEqual([]);
    expect(seen).toEqual(["compositionstart", "keydown", "compositionupdate", "input", "compositionend"]);
  });

  it("keeps a composition it started when it turns inactive halfway", () => {
    composition("compositionstart");
    compose("l");
    active = false;
    compose("ls");
    composition("compositionend");
    expect(sent).toEqual(["l", "s"]);
    expect(seen).toEqual([]);
  });

  it("does not take over a composition xterm started", () => {
    active = false;
    composition("compositionstart");
    active = true;
    compose("ni");
    composition("compositionend");
    expect(sent).toEqual([]);
    expect(seen).toEqual(["compositionstart", "keydown", "compositionupdate", "input", "compositionend"]);
  });
});
