// Sends text to the terminal while the keyboard is still composing it.
// Android keyboards with predictive text compose every word, and xterm only
// sends a composition once it is committed, e.g. by a space. Until then a Tab
// from the key strip would overtake the word, and an armed Ctrl would never
// see the single character it applies to.

const DEL = "\x7f";

// What to type to turn `before` into `after`: a DEL for each character after
// the part they share, then the rest of `after`.
export function textDelta(before: string, after: string): string {
    const from = [...before];
    const to = [...after];
    let same = 0;
    while (same < from.length && same < to.length && from[same] === to[same]) {
        same++;
    }
    return DEL.repeat(from.length - same) + to.slice(same).join("");
}

// Take composed input away from xterm while `isActive`, and `send` each
// change as it happens. `elem` must be an ancestor of xterm's `textarea`, so
// that its capture listeners run before xterm's own.
export function sendCompositionLive(
    elem: HTMLElement,
    textarea: HTMLTextAreaElement,
    isActive: () => boolean,
    send: (data: string) => void,
): void {
    let composing = false;
    // Whether the current input is ours rather than xterm's. Fixed for the
    // length of a composition, so neither side sees only half of one.
    let ours = false;
    let before = "";

    const claim = (e: Event) => {
        if (!composing) ours = isActive();
        if (ours) e.stopPropagation();
    };

    elem.addEventListener("keydown", (e) => {
        // 229 means the keyboard is handling the key itself, so the text
        // only shows up in the textarea. Any other key is xterm's to send.
        if (e.keyCode === 229) claim(e);
        else if (!composing) ours = false;
    }, true);
    elem.addEventListener("compositionstart", (e) => {
        claim(e);
        composing = true;
    }, true);
    elem.addEventListener("compositionupdate", (e) => {
        if (ours) e.stopPropagation();
    }, true);
    elem.addEventListener("compositionend", (e) => {
        if (ours) e.stopPropagation();
        composing = false;
    }, true);

    // Compare the text itself rather than use the events' data: a keyboard
    // can re-open a word it already committed, and then reports all of it.
    elem.addEventListener("beforeinput", () => { before = textarea.value; }, true);
    elem.addEventListener("input", (e) => {
        if (!ours) return;
        e.stopPropagation();
        const data = textDelta(before, textarea.value);
        if (data !== "") send(data);
    }, true);
}
