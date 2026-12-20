// Runs inside a temporary copy of the app, in place of initStorage().
// Use the real event listeners, scheduler and UI without touching saved decks.
{
  const failures = [];
  let passed = 0;
  function check(name, run) {
    const random = Math.random;
    try {
      if (S) clearTimeout(S.autoTimer);
      cancelAnimationFrame(raf);
      S = null;
      decks.clear();
      P = { ...defaultProfile(), autoNext: false, music: false, sound: false, fx: false };
      run();
      passed++;
    } catch (e) { failures.push(name + " — " + e.message); }
    finally { Math.random = random; }
  }
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const deck = (name = "A", count = 3) => {
    const cards = Array.from({ length: count }, (_, i) => ({
      q: name + i, choices: ["correct", "incorrect", "no", "also no"], answer: 0, explain: ""
    }));
    const d = makeDeck({ title: "Test › " + name, cards });
    Object.assign(d, { order: "ordered", seconds: 0, newPerDay: 1 });
    decks.set(d.id, d);
    return d;
  };
  const pick = (correct = true) => {
    const i = S.order.findIndex(n => (n === S.card.answer) === correct);
    document.querySelectorAll("#d-choices .choice")[i].click();
  };
  const key = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));
  const parent = () => kidsOf(buildTree([...decks.values()]))[0];

  check("Undo from the next subdeck", () => {
    const a = deck("A"), b = deck("B");
    a.cards[0].guid = b.cards[2].guid = "note";
    playStack(parent());
    pick();
    assert(newLeft(a) === 0 && b.cards[2].buriedUntil, "first review did not count");
    $("#btn-next").click();
    assert(S.card === b.cards[0], "expected deck B");
    $("#btn-undo").click();
    assert(!a.cards[0].seen && !b.cards[2].buriedUntil && P.lifetime === 0, "review still applied");
    assert(newLeft(a) === 1 && !b.newToday, "daily allowance was not restored on A");
  });
  check("Correct a miss in custom study", () => {
    const d = deck();
    d.cards[0].flag = 1;
    d.newToday = { day: dayKey(), count: -10 };
    startCustom("flagged", "Flagged");
    pick(false);
    $("#btn-right").click();
    assert(d.newToday.count === -9 && S.right === 1 && !S.missed.size, "correction charged twice");
    assert(d.cards[0].reps === 1 && P.lifetime === 1, "correction recorded two attempts");
  });
  check("Parent totals, due-only quiz and Play all agree", () => {
    const a = deck("A"), b = deck("B");
    a.cards[0].guid = b.cards[0].guid = "shared";
    Object.assign(b.cards[0], { seen: true, box: 2, stab: 2 });
    b.newPerDay = 1;
    const node = parent(), stack = stackDeck(node);
    const ids = customIds(stack, 20, "due");
    playStack(node);
    assert(S.queue.includes(b.cards[0].id) && !S.queue.includes(a.cards[0].id), "a new sibling displaced a due review");
    assert(S.queue.includes(a.cards[1].id) && S.queue.length === 3, "unused daily slot");
    assert(ids.length === S.queue.length && ids.every(id => S.queue.includes(id)), "due-only quiz differs");
    assert(stackEl(node).querySelector(".play").textContent === "Play all 3 due", "wrong parent total");
    for (let i = 0; i < 3; i++) { pick(); $("#btn-next").click(); }
    assert(!$("#view-summary").classList.contains("hidden"), "missing results");
    assert(!$("#s-next").textContent.includes("still due now"), "summary ignored daily limits");
  });
  check("Quiet mode on both sides of a card", () => {
    const d = deck();
    Object.assign(d.cards[0], { say: "hola", snd: ["front"], asnd: ["back"], vid: ["v"], avid: ["av"] });
    P.quiet = P.sound = true;
    const audio = [], oldPlay = playSnd, oldSpeak = speak;
    playSnd = list => { if (list?.length) audio.push(list[0]); };
    speak = text => audio.push(text);
    try {
      for (const mode of ["pick", "flip"]) {
        d.answerModes = [mode];
        startDrill(d, "every");
        if (S.flip) $("#btn-reveal").click(); else pick();
        assert(!audio.length && ![...document.querySelectorAll(".qvid")].some(v => v.autoplay), "card media started automatically");
        $("#d-play").click();
        $("#d-say").click();
        assert(audio.join() === "back,hola", "explicit replay should work");
        audio.length = 0;
      }
    } finally { playSnd = oldPlay; speak = oldSpeak; }
  });
  check("Flip keyboard shortcuts", () => {
    const d = deck();
    d.answerModes = ["flip"];
    startDrill(d, "due");
    key("1"); key("a");
    assert(!S.answered && !S.locked && !S.revealed, "answered an invisible choice");
    key(" "); key(" ", { repeat: true });
    assert(S.revealed && !S.answered, "holding Space auto-graded the answer");
    key("3");
    assert(S.right === 1 && S.answered === 1, "grading failed");
  });
  check("Type it and browser shortcuts", () => {
    const d = deck();
    d.answerModes = ["type"];
    startDrill(d, "due");
    key("a"); key("1");
    assert(!S.answered, "picked a hidden choice outside the text field");
    $("#d-type").value = "correct";
    $("#d-typeform").dispatchEvent(new Event("submit", { cancelable: true }));
    assert(S.right === 1, "typed answer failed");
    d.answerModes = ["pick"];
    startDrill(d, "every");
    key("d", { ctrlKey: true }); key("a", { metaKey: true });
    assert(!S.answered, "browser shortcut counted as an answer");
  });
  check("Auto-next turned off during fast feedback", () => {
    const d = deck();
    P.autoNext = true;
    startDrill(d, "every");
    pick();
    $("#btn-auto").click();
    assert(!$("#d-feedback").classList.contains("hidden") && !$("#btn-next").classList.contains("hidden"), "no manual way forward");
    $("#btn-next").click();
    assert(S.card === d.cards[1] && !S.locked, "did not advance just once");
  });
  check("Undo cancels an earned UAV", () => {
    const d = deck("A", 4);
    startDrill(d, "every");
    for (let i = 0; i < 2; i++) { pick(); $("#btn-next").click(); }
    pick();
    assert(S.pendUav, "no UAV after three right");
    $("#btn-undo").click();
    assert(!S.pendUav && !S.assisted && !$("#d-choices .gone"), "undone reward still crossed out an answer");
  });
  check("Last-card loot is included in the results", () => {
    const d = deck();
    startDrill(d, "due");
    Math.random = () => 0;
    pick(); $("#btn-next").click();
    assert($("#s-crates").textContent === "1" && P.stats.crates === 1, "crate credited too late");
  });
  check("End early with timer off", () => {
    const d = deck();
    startDrill(d, "every");
    S.start -= 20000;
    pick(); endDrill();
    assert($("#s-cards").textContent === "1", "counted unplayed cards");
    assert(parseFloat($("#s-avg").textContent) >= 20, "untimed answer clipped to timer");
  });
  check("Cram keeps the schedule and Undo crosses rounds", () => {
    const d = deck("A", 1);
    startDrill(d, "cram");
    pick();
    assert($("#d-flash").textContent.includes("schedule unchanged"), "misleading next review");
    $("#btn-next").click();
    assert(S.round === 2 && !d.cards[0].seen && !d.newToday, "changed a card in cram");
    key("u");
    assert(S.round === 1 && S.answered === 0 && S.card === d.cards[0], "undo stayed on round 2");
    pick(false);
    $("#btn-next").click();
    assert(S.round === 1 && S.missed.size === 1, "retry missing");
  });
  check("Custom priorities survive an ordered deck", () => {
    const d = deck();
    Object.assign(d.cards[2], { seen: true, due: 0, stab: 4, box: 3 });
    Object.assign(d.cards[1], { seen: true, due: Date.now() + DAY, stab: 1, box: 1 });
    startDrill(d, "custom", customIds(d, 3, "duefirst"));
    assert(S.card === d.cards[2] && S.queue[1] === d.cards[0].id, "due cards were shuffled behind extra cards");
    startDrill(d, "custom", customIds(d, 3, "weak"));
    assert(S.card === d.cards[1], "lost weakest-first order");
  });
  check("One flashcard without distractors", () => {
    const d = deck();
    d.cards = [freshFlash({ q: "Bonjour", a: "Hello" })];
    startDrill(d, "due");
    assert(S.flip && $("#d-choices").classList.contains("hidden"), "gave away the only answer");
    $("#btn-reveal").click();
    assert($("#d-answer").textContent === "Hello", "missing answer");
  });
  check("Think first, pause, answer and undo", () => {
    const d = deck();
    d.answerModes = ["think"];
    startDrill(d, "due");
    key("1"); key("p"); key(" ");
    assert(!S.answered && S.paused && S.think, "answered while choices were hidden");
    key("p"); key(" ");
    key(String(S.order.indexOf(0) + 1));
    assert(S.right === 1, "visible choice not accepted");
    key("z", { ctrlKey: true });
    assert(!S.answered && S.think && P.coins === 0 && !d.cards[0].seen, "keyboard undo failed");
  });
  check("Only quick practice stops at 30", () => {
    const d = deck("Large", 45);
    d.newPerDay = 0;
    startDrill(d, "due");
    assert(S.queue.length === 45, "due session cut short");
    startDrill(d, "all");
    assert(S.queue.length === 30, "quick practice cap changed");
  });
  check("Switching Quiet mode mid-drill skips listening cards without grading them", () => {
    const d = deck("Listen", 4);
    d.cards[1].listen = d.cards[2].listen = true;
    startDrill(d, "every");
    pick(); $("#btn-next").click(); $("#btn-dquiet").click();
    assert(S.card === d.cards[3] && S.answered === 1 && !d.cards[1].seen, "listening cards should wait");
    $("#btn-undo").click();
    assert(P.quiet && S.card === d.cards[0], "undo reset Quiet mode");
  });

  const report = document.createElement("pre");
  report.id = "test-result";
  report.textContent = passed + " passed, " + failures.length + " failed\n" + failures.join("\n");
  report.dataset.status = failures.length ? "failed" : "passed";
  document.body.replaceChildren(report);
  console.log(report.textContent);
}
