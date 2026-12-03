import { describe, expect, it } from "vitest";

import { isLineBreakInput, isSendEnter } from "./enter";

const press = (extra: Partial<{ key: string; keyCode: number; code: string; isComposing: boolean }> = {}) => ({
  key: extra.key ?? "Enter",
  keyCode: extra.keyCode ?? 13,
  code: extra.code ?? "Enter",
  isComposing: extra.isComposing ?? false,
});

describe("isSendEnter", () => {
  it("sends on a plain Enter of a physical keyboard, the main one and the keypad's", () => {
    expect(isSendEnter(press())).toBe(true);
    expect(isSendEnter(press({ code: "NumpadEnter" }))).toBe(true);
  });

  it("sends on an on-screen keyboard's Enter — no physical key, whether its word is open or not", () => {
    expect(isSendEnter(press({ code: "" }))).toBe(true);
    // Chrome on Android: the keyboard's action key while the predicted word is still open
    expect(isSendEnter(press({ code: "", isComposing: true }))).toBe(true);
  });

  it("leaves the Enter that confirms a word of a desktop input method", () => {
    // a physical Enter inside an open composition
    expect(isSendEnter(press({ isComposing: true }))).toBe(false);
    // the key taken by the input method (Chrome, Firefox: 229 while composing)
    expect(isSendEnter(press({ keyCode: 229, isComposing: true }))).toBe(false);
    // Safari: the confirming Enter comes after compositionend — still 229
    expect(isSendEnter(press({ keyCode: 229 }))).toBe(false);
    // an Android composition step: neither Enter nor a key of its own
    expect(isSendEnter(press({ key: "Unidentified", keyCode: 229, code: "" }))).toBe(false);
  });

  it("is never another key", () => {
    expect(isSendEnter(press({ key: "Tab", keyCode: 9, code: "Tab" }))).toBe(false);
    expect(isSendEnter(press({ key: "a", keyCode: 65, code: "KeyA" }))).toBe(false);
  });
});

describe("isLineBreakInput", () => {
  it("is a line break, a paragraph, or a typed newline alone", () => {
    expect(isLineBreakInput({ inputType: "insertLineBreak", data: null })).toBe(true);
    expect(isLineBreakInput({ inputType: "insertParagraph", data: null })).toBe(true);
    expect(isLineBreakInput({ inputType: "insertText", data: "\n" })).toBe(true);
    expect(isLineBreakInput({ inputType: "insertText", data: "\r\n" })).toBe(true);
  });

  it("is not text, a word with a newline in it, a composition or a deletion", () => {
    expect(isLineBreakInput({ inputType: "insertText", data: "а" })).toBe(false);
    expect(isLineBreakInput({ inputType: "insertText", data: "слово\n" })).toBe(false);
    expect(isLineBreakInput({ inputType: "insertText", data: null })).toBe(false);
    expect(isLineBreakInput({ inputType: "insertCompositionText", data: "\n" })).toBe(false);
    expect(isLineBreakInput({ inputType: "deleteContentBackward", data: null })).toBe(false);
  });
});
