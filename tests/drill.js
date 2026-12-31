// Runs inside a temporary copy of the app, in place of initStorage().
// Use the real event listeners, scheduler and UI without touching saved decks.
{
  const failures = [];
  let passed = 0;
  function check(name, run) {
    if (name.startsWith("Android") !== NATIVE) return; // Android's checks have a page of their own, inside a stand-in for the app (see run-browser.mjs).
    const random = Math.random;
    try {
      if (S) { clearTimeout(S.autoTimer); if (S.hfTimer) clearTimeout(S.hfTimer); }
      cancelAnimationFrame(raf);
      S = null;
      decks.clear();
      quickMode = "due"; quickSize = 10; libFilter = "all"; tagFilter = ""; backupNudgeDismissed = false;
      editDeck = null; editingId = null; previewId = null; edSelected.clear(); resetDedup(); impFiles = []; impCache = null;
      $("#deck-search").value = "";
      P = { ...defaultProfile(), autoNext: false, music: false, sound: false, fx: false, firstLook: false, askTwice: false };
      show("play"); // every check starts on the app's first screen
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
    // A UAV may have crossed out one of the wrong ones.
    const all = document.querySelectorAll("#d-choices .choice"), i = S.order.findIndex((n, j) => (n === S.card.answer) === correct && !all[j].disabled);
    all[i].click();
  };
  const key = (k, opts = {}) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));
  const parent = () => kidsOf(buildTree([...decks.values()]))[0];

  const flash = (name, pairs) => {
    const d = makeDeck({ title: name, cards: [] });
    d.cards = pairs.map(([q, a]) => freshFlash({ q, a }));
    Object.assign(d, { order: "ordered", seconds: 0 });
    decks.set(d.id, d);
    return d;
  };
  const choose = text => [...document.querySelectorAll("#d-choices .choice")].find(b => b.lastChild.textContent === text).click();

  check("Edit a whole parent deck", () => {
    const a = deck("A"), b = deck("B");
    openStack(parent());
    assert($("#c-list").children.length === 6 && $("#ed-title").value === "Test", "not every subdeck's cards are listed");
    assert([...$("#c-part").options].map(o => o.textContent).join() === "All 2 subdecks,A,B", "wrong subdeck filter");
    // Bulk edit across subdecks
    $("#c-search").value = "0"; $("#c-search").dispatchEvent(new Event("input"));
    $("#c-sel-all").click(); $("#c-bulk-tag").value = "first"; $("#c-bulk-addtag").click();
    assert(a.cards[0].tags[0] === "first" && b.cards[0].tags[0] === "first" && !a.cards[1].tags, "tag did not reach both subdecks");
    $("#c-sel-clear").click(); $("#c-search").value = ""; $("#c-search").dispatchEvent(new Event("input"));
    // Add to the picked subdeck
    $("#ed-target").value = b.id; $("#ed-q").value = "new"; $("#ed-a").value = "card"; $("#ed-add").click();
    assert(b.cards.length === 4 && a.cards.length === 3 && b.cards[0].q === "new", "card went to the wrong subdeck");
    // Move and delete
    edSelected.add(a.cards[2].id); $("#c-bulk-move").value = b.id; $("#c-bulk-move-go").click();
    assert(a.cards.length === 2 && b.cards.length === 5, "move between subdecks failed");
    edSelected.add(a.cards[0].id); edSelected.add(b.cards[0].id); renderCards();
    $("#c-bulk-del").click(); $("#c-bulk-del").click();
    assert(a.cards.length === 1 && b.cards.length === 4 && editDeck.cards.length === 5, "delete missed a subdeck");
    // Rename and folder
    $("#ed-title").value = "Renamed"; $("#ed-title").dispatchEvent(new Event("change"));
    assert(a.title === "Renamed › A" && b.title === "Renamed › B", "rename: " + a.title);
    $("#ed-tts-lang").value = "ja-JP"; $("#ed-tts-lang").dispatchEvent(new Event("change"));
    assert(a.ttsLang === "ja-JP" && b.ttsLang === "ja-JP", "read aloud did not change everywhere");
    $("#btn-cards-play").click();
    assert(S && S.queue.every(id => editDeck === null || true) && !$("#view-drill").classList.contains("hidden"), "whole deck did not play");
  });
  check("Edit a parent inside a parent", () => {
    const d = makeDeck({ title: "Top › Mid › Leaf", cards: [{ q: "x", choices: ["1", "2"], answer: 0 }] }), e = makeDeck({ title: "Top › Mid › Twig", cards: [] }), o = makeDeck({ title: "Top › Other", cards: [] });
    for (const x of [d, e, o]) decks.set(x.id, x);
    const mid = kidsOf(parent()).find(n => n.name === "Mid");
    openStack(mid);
    $("#ed-title").value = "Middle"; $("#ed-title").dispatchEvent(new Event("change"));
    assert(d.title === "Top › Middle › Leaf" && e.title === "Top › Middle › Twig" && o.title === "Top › Other", d.title + " / " + o.title);
    assert($("#ed-heading").textContent === "Middle" && $("#c-count").textContent === "1 card in 2 subdecks, part of Top", "heading kept the old name: " + $("#c-count").textContent);
  });
  check("A sync while a parent deck is open", () => {
    const a = deck("A"), b = deck("B");
    show("library"); openStack(parent());
    const remote = serialize(b); remote.cards.push({ ...remote.cards[0], id: "remote1", q: "from phone" });
    applyMerged({ decks: [serialize(a), remote], profile: P, removedIds: [] }, { profile: false });
    assert(editDeck.cards.some(c => c.id === "remote1") && editHome(editDeck.cards.find(c => c.id === "remote1")) === b, "card from the sync is missing");
    applyMerged({ decks: [serialize(a)], profile: P, removedIds: [b.id] }, { profile: false });
    assert(editDeck && editDeck.sources.size === 1 && editDeck.cards.length === 3, "deleted subdeck still open");
  });
  check("Library search finds cards", () => {
    const d = flash("Food", [["el café", "coffee"], ["el té", "tea"]]);
    $("#deck-search").value = "CAFE"; renderLibrary();
    assert($("#card-hits").querySelectorAll("li").length === 1, "accents or capitals broke the search");
    $("#card-hits").querySelector("li button").click();
    assert(editDeck === d && $("#c-list").children.length === 1 && editingId === d.cards[0].id, "did not open the card");
    $("#c-only").querySelector("button").click();
    assert($("#c-list").children.length === 2, "could not get back to every card");
    $("#deck-search").value = ""; renderLibrary();
    assert($("#card-hits").classList.contains("hidden"), "results stayed after clearing");
  });
  check("First look at a new card", () => {
    P.firstLook = true;
    const d = flash("New", [["q0", "a0"], ["q1", "a1"], ["q2", "a2"], ["q3", "a3"], ["q4", "a4"]]);
    d.answerMode = "pick";
    startDrill(d, "every");
    const order = [];
    for (let i = 0; i < 4; i++) {
      assert(S.looking && !$("#d-feedback").classList.contains("hidden") && $("#d-choices").classList.contains("hidden"), "card " + i + " was not shown first");
      key("1"); key("0"); assert(S.answered === 0, "answered during a first look");
      order.push(S.card.q); key("Enter");
    }
    assert(order.join() === "q0,q1,q2,q3" && !S.looking && S.card.q === "q0", "expected the quiz on q0, got " + S.card.q);
    choose("a0");
    assert(S.right === 1 && d.cards[0].reps === 1 && d.cards[0].stab < 2, "a card just shown was scheduled too far out");
    undoLast();
    assert(S.card.q === "q0" && !S.looking && !d.cards[0].seen, "undo did not return to the question");
    choose("a0"); $("#btn-next").click();
    buryCurrentCard();
    const n = S.queue.length; assert(S.queue.slice(S.idx).every(id => S.byId.get(id).q !== "q1"), "buried card is still queued");
    while (!S.looking) { choose("a" + S.card.q.slice(1)); $("#btn-next").click(); }
    $("#btn-nolook").click();
    assert(P.firstLook === false && !S.looking, "could not turn first looks off");
  });
  check("Mix-ups are remembered, drilled and cleared", () => {
    const d = flash("Words", [["ser", "to be"], ["estar", "to stay"], ["ir", "to go"], ["ver", "to see"], ["dar", "to give"]]);
    d.answerModes = ["pick"];
    const [ser, estar] = d.cards;
    startDrill(d, "ids", [ser.id]);
    let wrong; choose(wrong = [...document.querySelectorAll("#d-choices .choice")].map(b => b.lastChild.textContent).find(t => t !== "to be"));
    const other = d.cards.find(c => c.a === wrong);
    assert(ser.mix && ser.mix[0].id === other.id && ser.mix[0].n === 1, "wrong pick was not saved");
    assert($("#d-mix").textContent.includes(other.q) && !$("#d-mix").classList.contains("hidden"), "the other card is not named");
    toggleGuess(); assert(!ser.mix, "a guess counted as a mix-up");
    toggleGuess(); assert(ser.mix && ser.mix[0].id === other.id, "unmarking the guess lost it");
    S = null; go("play");
    assert($("#quick-mix").textContent === "2", "wrong count: " + $("#quick-mix").textContent);
    const due = ser.due;
    for (let round = 0; round < 2; round++) {
      startQuickPlay([d], "mix", 10);
      assert(S.queue.length === 2 && S.queue[0] === ser.id && S.queue[1] === other.id, "pair is not side by side");
      for (const c of [ser, other]) {
        const shown = [...document.querySelectorAll("#d-choices .choice")].map(b => b.lastChild.textContent);
        assert(shown.includes("to be") && shown.includes(other.a) && shown.length === 4, "choices leave out the confused answer");
        choose(c.a); if (S && S.locked) $("#btn-next").click();
      }
    }
    assert(!mixOpen(ser) && ser.due === due, "not cleared, or the schedule moved");
    go("play"); assert($("#quick-mix").textContent === "0", "cleared pair still counted");
  });
  check("Typed and multiple-choice mix-ups", () => {
    const d = flash("T", [["ser", "to be"], ["ir", "to go"]]); d.answerModes = ["type"];
    startDrill(d, "ids", [d.cards[0].id]);
    $("#d-type").value = "go"; $("#d-typeform").requestSubmit();
    assert(d.cards[0].mix[0].id === d.cards[1].id, "typed answer was not matched to its card");
    S = null;
    const m = deck("M", 1); startDrill(m, "every"); choose("no");
    assert(m.cards[0].mix[0].t === "no", "wrong choice not saved");
    S = null; startQuickPlay([m], "mix", 10); assert(S.queue.length === 1, "multiple-choice card cannot be drilled");
  });
  check("Review log follows every schedule change", () => {
    const d = deck("A", 1), c = d.cards[0], t0 = Date.now() - 30 * DAY;
    applyGrade(c, 3, t0); applyGrade(c, 3, t0 + 4 * DAY); applyGrade(c, 1, t0 + 14 * DAY);
    assert(c.log.length === 3 && !c.log0, "log is incomplete");
    const m = replayLog(c, W0);
    assert(Math.abs(m.s - c.stab) < 0.01 && Math.abs(m.d - c.diff) < 0.01, `replay gives ${m.s}, card has ${c.stab}`);
    // A card studied before the log existed starts from what was known.
    const e = { seen: true, stab: 10, diff: 5, last: t0, reps: 4 }; applyGrade(e, 3, t0 + 9 * DAY);
    assert(e.log.length === 1 && e.log0[0] === 10 && Math.abs(replayLog(e, W0).s - e.stab) < 0.05, "old card's memory was lost");
    for (let i = 0; i < 60; i++) applyGrade(e, 3, t0 + (10 + i) * DAY);
    assert(e.log.length === LOG_MAX && Math.abs(replayLog(e, W0).s / e.stab - 1) < 0.01, "trimming changed the memory");
    // Undo takes the log entry back too.
    const f = deck("F", 1); startDrill(f, "every"); pick(); assert(f.cards[0].log.length === 1, "no log entry"); undoLast(); assert(!f.cards[0].log, "undo left a log entry");
  });
  check("Sync keeps answers from both devices", () => {
    const d = deck("A", 1), c = d.cards[0], t = Date.now() - 20 * DAY; c.seen = true;
    applyGrade(c, 3, t);
    const base = makeSyncBase({ decks: [cloneJson(d)] }), l = cloneJson(d), r = cloneJson(d);
    applyGrade(l.cards[0], 3, t + 4 * DAY); applyGrade(r.cards[0], 1, t + 6 * DAY);
    addMix(l.cards[0], { id: "x" }); addMix(r.cards[0], { id: "y" });
    const out = mergeDeck(l, r, base.decks[d.id]).deck.cards[0];
    assert(out.log.length === 3 && out.reps === 3, "a review was dropped: " + JSON.stringify([out.log, out.log0, out.reps, l.cards[0].log, r.cards[0].log]));
    assert(out.mix.length === 2, "a mix-up was dropped");
  });
  check("Reminders say what is due and protect the streak", () => {
    const now = new Date(2026, 5, 10, 12, 0), at = (d, h = 0) => +new Date(2026, 5, 10 + d, h);
    const d = deck("A", 4); d.newPerDay = -1;
    [0, 2, 2].forEach((x, i) => Object.assign(d.cards[i], { seen: true, due: at(x) })); d.cards[3].suspended = true;
    P.streakDays = 12; P.lastGoalDay = "2026-06-09";
    let p = planReminders("19:00", now);
    assert(p[0].title === "Your 12-day streak ends tonight" && p[0].body.startsWith("1 card is due"), p[0].title + p[0].body);
    assert(+p[0].at === at(0, 19) && p[1].body === "1 card is due." && p[2].body === "3 cards are due.", "wrong counts later on");
    P.lastGoalDay = "2026-06-10"; p = planReminders("19:00", now);
    assert(+p[0].at === at(1, 19) && p[0].title.includes("streak"), "reminded on a day the goal was already met");
    assert(+planReminders("09:00", new Date(2026, 5, 10, 12))[0].at === at(1, 9), "planned a time that has passed");
    P.streakDays = 0; d.cards.forEach(c => { c.suspended = true; });
    assert(!planReminders("19:00", now).length, "reminded with nothing due");
  });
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

  const play = (mode, size = 10) => {
    renderLibrary();
    $('[data-quick="' + mode + '"]').click();
    if (mode !== "survival") $('[data-size="' + size + '"]').click();
    assert(!$("#quick-start").disabled, "mode should have cards");
    $("#quick-start").click();
    assert(S && S.deck.quickMode === mode, "did not launch " + mode);
  };
  check("Quick Play follows search and folder filters, including empty results", () => {
    const a = deck("English"), b = deck("Spanish");
    b.folder = "spanish";
    a.cards[0].starred = true;
    libFilter = "spanish"; renderLibrary();
    assert($("#quick-starred").textContent === "0" && $("#quick-due").textContent === "1", "wrong folder");
    $("#deck-search").value = "English";
    $("#deck-search").dispatchEvent(new Event("input"));
    assert($("#quick-start").disabled && $("#play-scope").value === "search", "an empty search can still be played, or cannot be cleared from Play");
    libFilter = "all"; play("starred");
    assert(S.uniq === 1 && S.card === a.cards[0], "search ignored");
  });
  check("Due Now counts reviews before new cards, honors each deck's limit and preserves home settings", () => {
    const a = deck("A"), b = deck("B");
    a.cards[0].guid = b.cards[0].guid = "same";
    Object.assign(b.cards[0], { seen: true, box: 2, stab: 2 });
    b.seconds = 11; b.answerModes = ["flip"];
    play("due");
    assert(S.uniq === 3 && S.card === b.cards[0] && S.flip && S.dur === 22000, "review priority or deck settings lost");
    key(" "); key("3");
    assert(b.cards[0].due > Date.now() && a.cards[0].buriedUntil && !b.newToday, "review consumed a new card");
    for (let i = 0; i < 2; i++) {
      if (S.flip) { key(" "); key("3"); }
      else { assert(S.noTimer, "A has no timer"); pick(); $("#btn-next").click(); }
    }
    assert(!newLeft(a) && !newLeft(b) && !dueForDecks([a,b]).length, "daily limits charged to wrong deck");
  });
  check("A short round leaves the rest due and All includes every eligible card", () => {
    const d = deck("Large", 41); d.newPerDay = 0;
    play("due", 5);
    assert(S.uniq === 5, "wrong length");
    for (let i = 0; i < 5; i++) { pick(); $("#btn-next").click(); }
    assert($("#s-next").textContent.includes("36 still due now"), "incorrect remaining total");
    $("#btn-back").click();
    play("due", 0);
    assert(S.uniq === 36, "All truncated");
  });
  check("Quick Play counts only available notes, including in Quiet mode", () => {
    const d = deck("A", 5);
    for (const c of d.cards) Object.assign(c, { focusLeft: 2, starred: true });
    d.cards[0].suspended = true; d.cards[1].listen = true; d.cards[2].buriedUntil = Date.now() + DAY;
    d.cards[3].guid = d.cards[4].guid = "siblings"; P.quiet = true;
    play("weak");
    for (const id of ["due", "survival", "starred", "weak"]) assert($("#quick-" + id).textContent === "1", id + " total");
    assert(S.uniq === 1 && S.card.guid === "siblings", "wrong eligible cards");
  });
  check("Stars are independent of guesses, grades, Undo and imported flags", () => {
    const d = deck(), c = d.cards[0]; c.flag = 2;
    startDrill(d, "every");
    key("p"); key("s"); key("p"); key("s", { ctrlKey: true });
    assert(!c.starred, "shortcut fired while paused or with a modifier");
    key("g"); pick(); key("s");
    assert(weakLeft(c) === 2 && c.starred && c.flag === 2, "bookmark and guess interfered");
    key("u");
    assert(!weakLeft(c) && c.starred && $("#d-star").getAttribute("aria-pressed") === "true", "undo lost bookmark or retained guess");
    pick(false); $("#d-star").click(); key("u");
    assert(!c.starred && !weakLeft(c), "undo revived a removed star");
    pick(false); endDrill(); $("#s-misses .starred").click();
    assert(serialize(d).cards[0].starred && serialize(d).cards[0].focusLeft === 2, "backup lost practice data");
  });
  check("The deck editor filters and removes stars without affecting Anki flags", () => {
    const d = deck(); d.cards[1].flag = 1;
    openCards(d); $("#c-list .starred").click();
    $("#c-starred").checked = true; $("#c-starred").dispatchEvent(new Event("change"));
    assert(document.querySelectorAll("#c-list .crow").length === 1 && d.cards[0].starred, "filter failed");
    $("#c-list .starred").click();
    assert(!$("#c-list .crow") && !d.cards[0].starred && d.cards[1].flag === 1, "did not refresh after removal");
  });
  check("Weak Spots requires two consecutive correct answers and remembers cleared misses", () => {
    const d = deck("A", 2), c = d.cards[0];
    const due = Date.now() + DAY;
    Object.assign(c, { lastFail: Date.now(), seen: true, due, stab: 12 });
    d.cards[1].lastFail = Date.now() - 8 * DAY;
    play("weak");
    assert(S.uniq === 1 && S.card === c, "existing recent miss not found");
    pick(); $("#btn-next").click();
    assert(weakLeft(c) === 1, "first answer cleared too soon");
    $("#btn-replay").click(); key("g"); pick(); $("#btn-next").click();
    assert(weakLeft(c) === 2, "correct guess did not reset progress");
    $("#s-guesses .starred").click();
    assert(c.starred, "guess could not be starred");
    for (let i = 0; i < 2; i++) { $("#btn-replay").click(); pick(); $("#btn-next").click(); }
    assert(c.focusLeft === 0 && !weakLeft(c) && $("#btn-replay").classList.contains("hidden"), "miss resurfaced");
    assert(c.due === due && c.stab === 12 && !c.reps && !d.newToday, "practice changed reviews");
    $("#btn-back").click();
    assert($("#quick-start").disabled && $("#quick-weak").textContent === "0", "empty session still enabled");
  });

  check("Starred practices each card once, including misses, and keeps new slots intact", () => {
    const d = deck("A", 2);
    d.cards.forEach(c => c.starred = true);
    play("starred");
    const first = S.card; key("0");
    assert(S.queue.length === 2 && first.focusLeft === 2 && !first.lastFail, "practice inserted a retry or changed history");
    $("#btn-next").click(); pick(); $("#btn-next").click();
    assert(!$("#view-summary").classList.contains("hidden") && !d.newToday && d.cards.every(c => !c.seen), "practice changed schedules");
    $("#btn-again").click();
    assert(S.card === first && S.uniq === 1 && S.practice, "retry not isolated");
    pick(); $("#btn-next").click();
    assert(first.focusLeft === 1 && !first.seen && !d.newToday, "retry changed schedule");
  });
  check("Survival ends at three misses and saves the best score across replays", () => {
    const d = deck("Survival", 12);
    play("survival");
    assert(livesLeft() === 3 && S.uniq === 12 && $("#quick-size").classList.contains("hidden"), "wrong opening state");
    for (const right of [true, false, true, false, false]) { pick(right); $("#btn-next").click(); }
    assert(!$("#view-summary").classList.contains("hidden") && S.answered === 5 && !livesLeft(), "continued after last life");
    assert(P.stats.survivalBest === 2 && $("#s-next").textContent.includes("Score 2"), "score lost");
    $("#btn-replay").click();
    assert(S.answered === 0 && livesLeft() === 3 && $("#d-lives").textContent.includes("Best 2"), "replay did not reset");
    for (let i = 0; i < 3; i++) { key("0"); $("#btn-next").click(); }
    assert(P.stats.survivalBest === 2 && !d.newToday && d.cards.every(c => !c.seen), "worse score replaced best or spent new cards");
    $("#btn-again").click();
    assert(!S.survival && S.practice && S.uniq === 3 && $("#d-lives").classList.contains("hidden"), "retry still in Survival");
    pick(); endDrill();
    assert(!d.newToday && P.stats.survivalBest === 2, "retry changed schedule or score");
  });
  check("Survival restores a life on Undo and handles flip, timeouts and normal drills", () => {
    const d = deck("A", 4);
    d.answerModes = ["flip"];
    play("survival"); key(" "); key("1");
    assert(livesLeft() === 2, "flip miss cost wrong number of lives");
    key("u");
    assert(livesLeft() === 3 && !weakLeft(S.card), "Undo did not restore life");
    key(" "); key("3");
    assert(S.right === 1 && livesLeft() === 3, "flip grade lost");
    endDrill(); $("#btn-back").click();
    d.answerModes = ["pick"]; play("survival"); answer(null);
    assert(livesLeft() === 2 && S.missed.size === 1, "timeout not counted");
    endDrill(); $("#btn-back").click();
    startDrill(d, "due"); pick(); $("#btn-next").click();
    assert(d.newToday.count === 1 && $("#btn-replay").classList.contains("hidden") && $("#d-lives").classList.contains("hidden"), "practice state leaked into study");
  });
  check("A perfect Survival run ends when the deck runs out", () => {
    const d = deck("A", 2);
    play("survival");
    for (let i = 0; i < 2; i++) { pick(); $("#btn-next").click(); }
    assert(!$("#view-summary").classList.contains("hidden") && P.stats.survivalBest === 2, "perfect run did not finish");
    assert(dueCards(d).length === 1 && !d.newToday, "perfect practice changed due count");
  });
  check("Quick Play on the sample deck keeps its score separate", () => {
    play("survival"); pick(); endDrill();
    assert(S.deck.example && survivalBest(true) === 1 && !survivalBest(false) && decks.size === 0, "example changed the saved record");
    $("#btn-back").click(); play("due", 5);
    assert(S.deck.example && S.uniq === 5 && dueCards(S.deck).length === EXAMPLE.cards.length, "sample due cards missing");
  });
  check("A backup restores stars, confidence and the Survival record", () => {
    const d = deck();
    d.cards[0] = { ...freshFlash({ q: "Bonjour", a: "Hello" }), starred: true, focusLeft: 1 };
    P.stats.survivalBest = 17;
    const backup = JSON.parse(backupText());
    decks.clear(); P = defaultProfile();
    applyBackup(backup);
    const c = decks.get(d.id).cards[0];
    assert(c.starred && weakLeft(c) === 1 && survivalBest(false) === 17, "backup lost Quick Play progress");
    assert($("#quick-starred").textContent === "1" && $("#quick-weak").textContent === "1", "restored cards missing");
  });
  // A real iframe changes the CSS viewport so both phone and desktop rules run in one Chrome session.
  if (window.getComputedStyle) check("Quick Play fits phone and desktop widths", () => {
    deck(); renderLibrary();
    const frame = document.createElement("iframe");
    frame.style.cssText = "height:600px;border:0;position:fixed;top:0;left:0";
    document.body.append(frame);
    try {
      const doc = frame.contentDocument;
      for (const style of document.querySelectorAll("style")) if (style.textContent.includes(".quick-modes")) doc.head.append(style.cloneNode(true));
      const wrap = doc.createElement("div");
      wrap.className = "wrap"; doc.body.append(wrap);
      for (const mode of ["weak", "survival"]) {
        $('[data-quick="' + mode + '"]').click();
        wrap.replaceChildren($("#quick-play").cloneNode(true));
        const buttons = [...doc.querySelectorAll("[data-quick]")];
        for (const b of buttons) b.querySelector("b").textContent = "12,345";
        for (const width of [320, 360, 390, 780, 1000]) {
          frame.style.width = width + "px";
          const panel = doc.querySelector("#quick-play");
          assert(panel.offsetWidth > 0 && doc.documentElement.scrollWidth <= width, "panel overflow at " + width);
          assert(buttons.every(b => b.scrollWidth <= b.clientWidth), "mode overflow at " + width);
          assert((buttons[0].offsetTop === buttons[2].offsetTop) === (width > 770), "wrong mode grid at " + width);
        }
      }
    } finally { frame.remove(); }
  });

  if (window.getComputedStyle) check("The drill's top bar stays on one line on a phone in every mode", () => {
    deck("Top bar", 12);
    P.stats = { ...P.stats, survivalBest: 118, blitzBest: 164 };
    const frame = document.createElement("iframe");
    frame.style.cssText = "height:600px;border:0;position:fixed;top:0;left:0";
    document.body.append(frame);
    try {
      const doc = frame.contentDocument;
      for (const style of document.querySelectorAll("style")) if (style.textContent.includes(".d-top")) doc.head.append(style.cloneNode(true));
      const wrap = doc.createElement("div");
      wrap.className = "wrap"; doc.body.append(wrap);
      for (const mode of ["due", "survival", "blitz"]) {
        play(mode);
        const lives = $("#d-lives");
        assert(mode === "due" ? lives.classList.contains("hidden") : lives.textContent.includes("Best 1"), "wrong lives or best score in " + mode);
        wrap.replaceChildren($(".d-top").cloneNode(true));
        doc.querySelector("#d-pos").textContent = mode === "blitz" ? "34 \u00b7 R2" : "112/131";
        const row = doc.querySelector(".d-where > div");
        for (const width of [320, 360, 390, 412]) {
          frame.style.width = width + "px";
          assert(row.offsetHeight > 0 && row.offsetHeight < 30, mode + " wraps at " + width + ": " + row.offsetHeight + "px tall");
          assert(row.scrollWidth <= row.clientWidth && doc.documentElement.scrollWidth <= width, mode + " is too wide at " + width);
        }
      }
    } finally { frame.remove(); }
  });

  check("Drill status banner (#d-flash) is visible after answering", () => {
    const d = deck("Flash", 2);
    startDrill(d, "due");
    pick();
    const cs = getComputedStyle($("#d-flash"));
    assert($("#d-flash").textContent.length > 0, "missing #d-flash text");
    assert(cs.opacity === "1" && cs.position !== "fixed", "#d-flash hidden by .flash overlay CSS");
  });
  check("Toggling game SFX preserves celebration effect and migrates legacy fx booleans", () => {
    P = { ...defaultProfile(), sfx: true, fx: "fireworks", fxs: ["classic", "fireworks"] };
    refreshCoins();
    $("#vol-fx").click();
    assert(P.sfx === false && P.fx === "fireworks", "disabling SFX wiped P.fx");
    $("#vol-fx").click();
    assert(P.sfx === true && P.fx === "fireworks", "enabling SFX wiped P.fx");
    const { sfx: _omit, ...legacy } = defaultProfile();
    loadProfileData({ ...legacy, ksMig: true, fx: false });
    assert(P.sfx === false && P.fx === "classic", "legacy fx: false migration failed");
    loadProfileData({ ...legacy, ksMig: true, fx: true });
    assert(P.sfx === true && P.fx === "classic", "legacy fx: true migration failed");
  });
  check("New profiles skip ksMig refund while legacy profiles still refund", () => {
    const fresh = { ...defaultProfile(), ksMig: true };
    loadProfileData(fresh);
    assert(P.coins === 0, "fresh profile received refund: " + P.coins);
    loadProfileData({ ...defaultProfile(), coins: 0, items: { fifty: 1 } });
    assert(P.coins === 60 && P.ksMig === true && P.items.fifty === 0, "legacy refund failed: " + P.coins);
  });
  check("Crafting the first relic does not increment relicsFound", () => {
    P = { ...defaultProfile(), dust: 100, relics: {}, stats: { ...defaultProfile().stats, relicsFound: 0 } };
    craftRelic("net", 0);
    assert(relicCount("net0") === 1 && P.stats.relicsFound === 0, "craftRelic counted as found");
  });
  check("Renaming a multi-part parent stack preserves (part N) suffixes", () => {
    const p1 = makeDeck({ title: "Bio", cards: [{ q: "a", a: "1" }] });
    const p2 = makeDeck({ title: "Bio (part 2)", cards: [{ q: "b", a: "2" }] });
    decks.set(p1.id, p1); decks.set(p2.id, p2);
    const node = kidsOf(buildTree([...decks.values()]))[0];
    const elStack = stackEl(node);
    const inp = elStack.querySelector('input[aria-label="Deck name"]');
    inp.value = "Biology";
    inp.dispatchEvent(new Event("change"));
    assert(p1.title === "Biology" && p2.title === "Biology (part 2)", "lost part suffix: " + p1.title + ", " + p2.title);
  });
  check("Make reverse cards skips sound-only and image-occlusion cards", () => {
    const d = makeDeck({ title: "Rev", cards: [] });
    d.cards.push(
      freshFlash({ q: "Hello", a: "Hola" }),
      freshFlash({ q: SND_Q, a: "Adios", snd: ["s1"] }),
      freshFlash({ q: "Name the part", a: "Valve", img: "i1", io: { n: 1, shapes: [] } })
    );
    decks.set(d.id, d);
    openCards(d);
    $("#ed-reverse").click();
    assert(d.cards.length === 4, "expected 1 reverse card, got " + (d.cards.length - 3));
    assert(d.cards[3].q === "Hola" && d.cards[3].a === "Hello", "wrong reverse card");
  });
  check("Undo preserves sound/sfx and Quiet mode while paused waits until resume", () => {
    const d = deck("Q", 3);
    d.cards[1].listen = true;
    P.sound = true; P.sfx = true; P.quiet = false;
    startDrill(d, "every");
    pick();
    P.sound = false; P.sfx = false;
    $("#btn-undo").click();
    assert(P.sound === false && P.sfx === false, "undo reverted sound/sfx");
    pick(); $("#btn-next").click();
    assert(S.card === d.cards[1], "expected listening card");
    pauseDrill();
    toggleQuiet();
    assert(S.paused && S.card === d.cards[1], "toggling Quiet mode unpaused drill");
    resumeDrill();
    assert(!S.paused && S.card === d.cards[2], "listening card was not skipped on resume");
  });
  check("musicStop clears track preview state", () => {
    MUS.preview = "lofi"; MUS.cur = "lofi";
    musicStop();
    assert(MUS.preview === null && MUS.cur === "", "musicStop left preview active");
  });
  if (window.getComputedStyle) check("Mobile .qimg max-height rule is not overridden", () => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "width:390px;height:600px;border:0;position:fixed;top:0;left:0";
    document.body.append(frame);
    try {
      const doc = frame.contentDocument;
      for (const style of document.querySelectorAll("style")) if (style.textContent.includes(".qimg")) doc.head.append(style.cloneNode(true));
      const img = doc.createElement("img"); img.className = "qimg"; doc.body.append(img);
      assert(frame.contentWindow.getComputedStyle(img).maxHeight === "180px", "expected 30vh (180px) at 390x600, got " + frame.contentWindow.getComputedStyle(img).maxHeight);
    } finally { frame.remove(); }
  });

  check("Mid-drill Flag, Bury+Undo, Suspend+Undo, and inline Edit work live", () => {
    const d = deck("MD", 3);
    startDrill(d, "every");
    key("f");
    assert(S.card.flag === 1 && $("#d-flag").textContent === "Red", "f key did not cycle flag to Red");
    document.querySelector('#d-flag-bar .flag-dot[data-flag="4"]').click();
    assert(S.card.flag === 4 && $("#d-flag").textContent === "Blue", "flag dot did not set Blue flag");
    const c0 = d.cards[0];
    key("b");
    assert(c0.buriedUntil > Date.now() && S.card === d.cards[1], "bury did not bury and advance");
    $("#btn-undo").click();
    assert(!c0.buriedUntil && S.card === c0, "undo did not restore buried card");
    key("S", { shiftKey: true });
    assert(c0.suspended && S.card === d.cards[1], "Shift+S did not suspend and advance");
    $("#btn-undo").click();
    assert(!c0.suspended && S.card === c0, "undo did not restore suspended card");
    key("E", { shiftKey: true });
    assert(S.editing && !$("#d-editor").classList.contains("hidden"), "Shift+E did not open inline editor");
    const ta = $("#d-editor textarea");
    ta.value = "Updated Q";
    const tg = $('#d-editor input[aria-label="Tags"]');
    tg.value = "edited mid";
    [...$("#d-editor").querySelectorAll("button")].find(b => b.textContent === "Save card").click();
    assert(!S.editing && c0.q === "Updated Q" && c0.tags.join(",") === "edited,mid", "inline edit did not save");
    assert($("#d-q").textContent.includes("Updated Q"), "inline edit did not update live DOM");
  });
  check("fuzzDays bounds and spreadOverdue distributes without mutating stability", () => {
    assert(fuzzDays(2) === 2 && fuzzDays(1) === 1, "short intervals should not be fuzzed");
    for (let i = 0; i < 100; i++) {
      const f = fuzzDays(10);
      assert(f >= 8 && f <= 12, "fuzzDays(10) out of range: " + f);
    }
    const d = deck("OD", 10), now = Date.now();
    d.cards.forEach((c, i) => Object.assign(c, { seen: true, stab: 5 + i, diff: 5, due: now - (i + 1) * DAY }));
    const moved = spreadOverdue(5, now);
    assert(moved === 8, "expected 8 overdue cards moved (2 stay today), got " + moved);
    const buckets = new Set(d.cards.map(c => c.due <= now ? dayKey(new Date(now)) : dayKey(new Date(c.due))));
    assert(buckets.size === 5, "expected cards spread across 5 day buckets, got " + buckets.size);
    assert(d.cards.every((c, i) => c.stab === 5 + i && c.diff === 5), "spreadOverdue mutated stab/diff");
  });
  check("fmtEstTime formats estimates and stack play button text stays intact", () => {
    assert(fmtEstTime(5) === "under 1 min", "expected under 1 min, got " + fmtEstTime(5));
    assert(fmtEstTime(50) === "~5 min", "expected ~5 min, got " + fmtEstTime(50));
    assert(fmtEstTime(900) === "~1h 30m", "expected ~1h 30m, got " + fmtEstTime(900));
    const d = deck("Est", 3); d.newPerDay = 0;
    renderLibrary();
    assert($("#lib-summary").textContent.includes("under 1 min"), "library summary missing estimate");
    const playText = stackEl(parent()).querySelector(".play").textContent;
    assert(playText === "Play all 3 due", "stack play button text changed: " + playText);
  });
  check("Hands-free mode disables quiet, forces Flip mode, and clears timer on pause/end", () => {
    const d = deck("HF", 2);
    P.quiet = true;
    startDrill(d, "every");
    P.quiet = true;
    key("h");
    assert(P.handsFree === true && P.quiet === false, "hands-free did not enable and turn off quiet");
    assert(S.flip === true && S.hfTimer > 0, "hands-free did not force Flip mode and schedule timer");
    pauseDrill();
    assert(!S.hfTimer, "pauseDrill did not clear hfTimer");
    resumeDrill();
    assert(S.hfTimer > 0, "resumeDrill did not reschedule hfTimer");
    endDrill();
    assert(!S, "endDrill did not exit drill");
    P.handsFree = false;
  });
  check("Deck editor tags, flags, bulk actions, move, and duplicate finder work", () => {
    const d = makeDeck({ title: "Ed1", cards: [] });
    const other = makeDeck({ title: "Ed2", cards: [] });
    decks.set(d.id, d); decks.set(other.id, other);
    openCards(d);
    $("#ed-q").value = "One"; $("#ed-a").value = "Uno"; $("#ed-tags").value = "unit1 #verbs"; $("#ed-flag").value = "2";
    $("#ed-add").click();
    assert(d.cards.length === 1 && d.cards[0].tags.join(",") === "unit1,verbs" && d.cards[0].flag === 2, "add with tags/flag failed");
    const dupKeep = freshFlash({ q: "Two", a: "Dos", seen: true, reps: 5 });
    const dupDrop = freshFlash({ q: "two", a: "dos", seen: false, reps: 0 });
    d.cards.push(dupKeep, dupDrop);
    renderCards();
    $("#c-dedup").click();
    assert(edSelected.size === 1 && edSelected.has(dupDrop.id), "dedup should select lower-progress duplicate");
    $("#c-dedup").click();
    assert(d.cards.length === 2 && d.cards.includes(dupKeep) && !d.cards.includes(dupDrop), "dedup delete failed");
    $("#c-sel-all").click();
    $("#c-bulk-tag").value = "bulk"; $("#c-bulk-addtag").click();
    assert(d.cards.every(c => c.tags.includes("bulk")), "bulk add tag failed");
    $("#c-bulk-rmtag").click();
    assert(d.cards.every(c => !c.tags || !c.tags.includes("bulk")), "bulk remove tag failed");
    $("#c-bulk-flag").value = "5"; $("#c-bulk-flag").dispatchEvent(new Event("change"));
    assert(d.cards.every(c => c.flag === 5), "bulk flag failed");
    $("#c-bulk-susp").click();
    assert(d.cards.every(c => c.suspended), "bulk suspend failed");
    $("#c-bulk-unsusp").click();
    assert(d.cards.every(c => !c.suspended), "bulk unsuspend failed");
    $("#c-bulk-move").value = other.id; $("#c-bulk-move-go").click();
    assert(d.cards.length === 0 && other.cards.length === 2, "bulk move failed");
  });
  check("Cloze wrap, cloze expansion, and image occlusion card builder work", () => {
    const d = makeDeck({ title: "ClzIO", cards: [] });
    decks.set(d.id, d);
    openCards(d);
    const ta = $("#ed-q");
    ta.value = "OSPF uses Dijkstra";
    ta.setSelectionRange(0, 4);
    wrapClozeSelection(ta);
    assert(ta.value === "{{c1::OSPF}} uses Dijkstra", "first cloze wrap wrong: " + ta.value);
    ta.setSelectionRange(ta.value.indexOf("Dijkstra"), ta.value.length);
    wrapClozeSelection(ta);
    assert(ta.value === "{{c1::OSPF}} uses {{c2::Dijkstra}}", "second cloze wrap wrong: " + ta.value);
    $("#ed-add").click();
    assert(d.cards.length === 2 && d.cards[0].guid === d.cards[1].guid && d.cards[0].a !== d.cards[1].a, "cloze expansion failed");
    const ioCards = buildIoCards({ q: "Part?", img: "data:image/png;base64,AA", masks: [{ l: 0.1, t: 0.2, w: 0.3, h: 0.2, label: "Valve" }, { l: 0.5, t: 0.5, w: 0.2, h: 0.2, label: "Piston" }], hideAll: true, tags: ["anat"], flag: 3 });
    assert(ioCards.length === 2 && ioCards[0].flipOnly && ioCards[0].guid === ioCards[1].guid, "IO cards missing flipOnly/guid");
    assert(ioCards[0].io.n === 1 && ioCards[1].io.n === 2 && ioCards[0].io.shapes.length === 2 && ioCards[0].io.shapes[0].oi === 1, "IO shapes invalid");
    assert(ioCards[0].tags[0] === "anat" && ioCards[0].flag === 3, "IO tags/flag missing");
  });
  check("Per-deck TTS cardSpeakFor handles q, a, both, audio overrides, and legacy say", () => {
    const home = { ttsLang: "fr-FR", ttsSide: "q" };
    const c = freshFlash({ q: "Bonjour", a: "Hello" });
    assert(cardSpeakFor(c, home, "q").lang === "fr-FR" && !cardSpeakFor(c, home, "a"), "ttsSide q wrong");
    home.ttsSide = "a";
    assert(!cardSpeakFor(c, home, "q") && cardSpeakFor(c, home, "a").text === "Hello", "ttsSide a wrong");
    home.ttsSide = "both";
    assert(cardSpeakFor(c, home, "q") && cardSpeakFor(c, home, "a"), "ttsSide both wrong");
    c.snd = ["s1"];
    assert(!cardSpeakFor(c, home, "q") && cardSpeakFor(c, home, "a"), "real front audio should suppress TTS");
    const legacy = freshFlash({ q: "Hola", a: "Hi", say: "Hola", lang: "es-MX" });
    assert(cardSpeakFor(legacy, home, "q").legacy === true && cardSpeakFor(legacy, home, "q").lang === "es-MX", "legacy say lost priority");
  });
  check("Card preview toggles front and back inside deck editor", () => {
    const d = deck("Prev", 1);
    d.cards[0].explain = "Details here";
    openCards(d);
    const press = t => [...document.querySelectorAll("#c-list button")].find(b => b.textContent === t).click();
    press("⋯"); press("Preview");
    const pv = document.querySelector("#c-list .card-prev");
    assert(pv && pv.textContent.includes("Prev0") && pv.textContent.includes("correct") && pv.textContent.includes("Details here"), "preview missing content");
    press("Hide preview");
    assert(!document.querySelector("#c-list .card-prev"), "preview did not collapse");
  });
  check("Blitz 60s adds/subtracts time, supports Undo, and separates personal bests", () => {
    const prevEx = EXAMPLE.blitzBest;
    try {
      EXAMPLE.blitzBest = 0;
      const d = deck("Blz", 3);
      startQuickPlay([d], "blitz", 0);
      assert(S.blitz && S.blitzLeft > 59000 && S.blitzLeft <= 60000 && !S.noTimer, "Blitz did not initialize properly: " + S.blitzLeft);
      const beforeRight = S.blitzLeft;
      pick(true);
      assert(S.blitzLeft >= beforeRight + 2000, "correct answer did not add >=2s in Blitz: " + S.blitzLeft);
      const afterRight = S.blitzLeft;
      $("#btn-next").click();
      const beforeWrong = S.blitzLeft;
      pick(false);
      assert(S.blitzLeft === beforeWrong - 3000, "wrong answer did not subtract 3s in Blitz");
      $("#btn-undo").click();
      assert(Math.abs(S.blitzLeft - beforeWrong) < 50, "undo did not restore blitzLeft: " + S.blitzLeft + " vs " + beforeWrong);
      S.blitzLeft = 1000;
      pick(false);
      assert(!$("#view-summary").classList.contains("hidden") && P.stats.blitzBest === 1, "hitting 0s did not finish Blitz and save best");
      assert(EXAMPLE.blitzBest === 0, "real deck Blitz mutated EXAMPLE.blitzBest");
    } finally { EXAMPLE.blitzBest = prevEx; }
  });
  check("Tag-filtered Quick Play scopes counts and launch cards including nested tags", () => {
    const d = deck("TF", 4);
    d.newPerDay = 0;
    d.cards[0].tags = ["net"];
    d.cards[1].tags = ["net::ospf"];
    d.cards[2].tags = ["linux"];
    d.cards[3].tags = ["linux"];
    renderLibrary();
    $("#tag-filter").value = "net";
    $("#tag-filter").dispatchEvent(new Event("change"));
    assert($("#quick-due").textContent === "2" && $("#quick-scope").textContent.includes("#net"), "tag filter did not update Quick Play counts/scope");
    startQuickPlay([d], "survival", 0, "net");
    assert(S.queue.length === 2 && S.queue.every(id => cardById(id).tags.some(t => t.startsWith("net"))), "tag-filtered launch included wrong cards");
  });
  check("Flip mode swipe gestures map left to Again, right to Good, and up to Easy", () => {
    const d = deck("Swp", 3); d.answerMode = "flip";
    startDrill(d, "every");
    const qc = $("#view-drill .qcard");
    const swipe = (dx, dy) => {
      const ts = new Event("touchstart"); ts.touches = [{ clientX: 100, clientY: 200 }]; qc.dispatchEvent(ts);
      const te = new Event("touchend"); te.changedTouches = [{ clientX: 100 + dx, clientY: 200 + dy }]; qc.dispatchEvent(te);
    };
    revealAnswer(); swipe(-80, 0);
    assert(S.missed.has(d.cards[0].id) && S.right === 0, "left swipe did not grade Again");
    revealAnswer(); swipe(80, 0);
    assert(S.right === 1 && S.card === d.cards[2], "right swipe did not grade Good");
    revealAnswer(); swipe(0, -90);
    assert(S.right === 2, "up swipe did not grade Easy");
  });
  check("Stats analytics records duration/mode/speed and renders breakdown panels", () => {
    const d = deck("St", 3);
    const now = Date.now();
    d.cards[1].seen = true; d.cards[1].due = now - 2 * DAY; d.cards[1].stab = 3;
    d.cards[2].seen = true; d.cards[2].due = now - 3 * DAY; d.cards[2].stab = 3;
    startDrill(d, "every");
    S.start = performance.now() - 2500;
    pick(true);
    assert(P.days[dayKey()][2] > 0 && P.stats.modes.pick[0] === 1 && P.stats.speed.fast[0] === 1 && d.timeN === 1, "telemetry not recorded on answer");
    renderStats();
    assert($("#st-modes").textContent.includes("Pick"), "#st-modes missing Pick row");
    assert($("#st-speed").textContent.includes("Fast"), "#st-speed missing Fast row");
    assert($("#st-decks summary").textContent.includes("Test"), "#st-decks missing the world's row");
    assert(!$("#st-catchup").classList.contains("hidden"), "#st-catchup should appear with 2 overdue cards");
  });
  check("Backup freshness nudge and deckExportJson behave properly", () => {
    const oldMode = mode;
    try {
      mode = "local";
      const d = deck("Bk", 1); d.ttsLang = "es-MX"; d.ttsSide = "both"; d.cards[0].tags = ["t1"]; d.cards[0].flag = 2;
      P.lifetime = 35; P.lastBackup = 0;
      renderBackupNudge(1);
      assert(!$("#backup-nudge").classList.contains("hidden"), "backup nudge should show when never backed up with >=30 reps");
      P.lastBackup = Date.now();
      renderBackupNudge(1);
      assert($("#backup-nudge").classList.contains("hidden"), "backup nudge should hide after fresh backup");
      const out = deckExportJson(d);
      assert(out.ttsLang === "es-MX" && out.ttsSide === "both" && out.cards[0].tags[0] === "t1" && out.cards[0].flag === 2, "deckExportJson dropped metadata");
    } finally { mode = oldMode; }
  });
  check("Import preview counts new, updated, duplicates, and respects merge: false", () => {
    const d = deck("Imp", 1); d.cards[0].guid = "g1"; d.cards[0].ord = 0;
    const raw = [
      { q: "A", a: "1", guid: "g1", ord: 0 },
      { q: "B", a: "2" },
      { q: "b", a: "2" },
      { q: "C", a: "3" }
    ];
    const m = analyzeImportCards(raw, { name: "Demo", merge: true });
    assert(m.newCount === 2 && m.updatedCount === 1 && m.dupCount === 1, "merge=true counts wrong: " + JSON.stringify(m));
    const nm = analyzeImportCards(raw, { name: "Demo", merge: false });
    assert(nm.newCount === 3 && nm.updatedCount === 0 && nm.dupCount === 1, "merge=false counts wrong: " + JSON.stringify(nm));
    $("#pairs-in").value = "Q1 :: A1\nQ2 :: A2\nQ1 :: A1";
    renderMap();
    assert(!$("#imp-preview").classList.contains("hidden") && $("#imp-preview").textContent.includes("2 new") && $("#imp-preview").textContent.includes("1 duplicates skipped"), "live import preview wrong: " + $("#imp-preview").textContent);
    $("#pairs-in").value = ""; renderMap();
  });

  check("Mark/unmark guess after answering in Pick, Typing, and after advancing", () => {
    const d = deck("PG", 3);
    startDrill(d, "every");
    const c0 = d.cards[0];
    c0.starred = true;
    pick(true);
    assert(!$("#d-idkbar").classList.contains("hidden") && !$("#btn-guess").classList.contains("hidden"), "guess button hidden after answering");
    assert($("#btn-guess").textContent === "That was a guess (G)" && $("#btn-idk").classList.contains("hidden"), "wrong post-answer button state");
    const goodStab = c0.stab;
    key("g");
    assert(weakLeft(c0) === 2 && S.guesses.length === 1 && c0.starred === true, "post-answer guess did not record or lost star");
    assert($("#d-verdict").textContent === "Right, but it was a guess" && $("#btn-guess").textContent === "Marked as guess (G)", "feedback/button did not update");
    assert(c0.stab < goodStab, `expected Hard stab (${c0.stab}) < Good stab (${goodStab})`);
    key("g");
    assert(S.guesses.length === 0 && !weakLeft(c0) && c0.stab === goodStab, "unmarking guess did not restore Good schedule");
    assert($("#d-verdict").textContent === "Correct", "verdict did not revert on unmark");

    // Typing mode allows marking guess after submitting
    const td = deck("TPG", 2); td.answerMode = "type";
    startDrill(td, "every");
    $("#d-type").value = td.cards[0].choices[td.cards[0].answer];
    $("#d-typeform").dispatchEvent(new Event("submit", { cancelable: true }));
    assert(!$("#btn-guess").classList.contains("hidden"), "guess button hidden after typing answer");
    key("g");
    assert(weakLeft(td.cards[0]) === 2 && S.guesses.length === 1, "post-answer guess failed in Typing mode");

    // Advancing shows "Last was a guess" for the previous card, and Undo rolls back both
    const ad = deck("LG", 3);
    startDrill(ad, "every");
    pick(true);
    $("#btn-next").click();
    assert(!$("#btn-last-guess").classList.contains("hidden"), "Last was a guess button missing on next card");
    $("#btn-last-guess").click();
    assert(weakLeft(ad.cards[0]) === 2 && S.guesses.length === 1 && $("#btn-last-guess").classList.contains("hidden"), "Last was a guess did not mark previous card");
    $("#btn-undo").click();
    assert(!ad.cards[0].seen && !weakLeft(ad.cards[0]) && S.guesses.length === 0 && S.card === ad.cards[0], "Undo did not roll back retroactive guess");
  });

  check("A parent deck's options can be reached folded or unfolded, on the page itself", () => {
    deck("A"); deck("B"); go("library");
    const key = treeKey(parent()), was = collapsed.has(key);
    const shown = q => { const n = document.querySelector("#view-library .stack > " + q); return !!n && n.getClientRects().length > 0; };
    try {
      for (const folded of [true, false]) {
        const say = folded ? "folded" : "unfolded";
        if (folded) collapsed.add(key); else collapsed.delete(key);
        renderLibrary();
        assert(shown("details.more > summary"), "no Options on a parent that is " + say);
        document.querySelector("#view-library .stack > details.more > summary").click();
        assert(shown("details.more .modes"), "Options didn't open on a parent that is " + say);
        document.querySelector("#view-library .stack > details.more > summary").click();
        assert(shown(".mini") === !folded && shown(".boxlegend") === !folded, "wrong progress bar on a parent that is " + say);
      }
    } finally { if (was) collapsed.add(key); else collapsed.delete(key); saveCollapsed(); }
  });
  check("Custom New cards a day and Timer values work in deck tiles, stacks, and forms", () => {
    const d = deck("Cust", 2);
    renderLibrary();
    const nSel = $("#new-" + d.id);
    nSel.value = "custom"; nSel.dispatchEvent(new Event("change"));
    const nField = nSel.closest(".opt-field");
    assert(!nField.querySelector(".opt-custom").classList.contains("hidden"), "custom new-card input did not open");
    nField.querySelector("input").value = "7";
    nField.querySelector(".opt-custom button").click();
    assert(d.newPerDay === 7 && $("#new-" + d.id).value === "7", "custom newPerDay 7 failed: " + d.newPerDay);
    const nSel2 = $("#new-" + d.id);
    nSel2.value = "custom"; nSel2.dispatchEvent(new Event("change"));
    const nField2 = nSel2.closest(".opt-field");
    nField2.querySelector("input").value = "0";
    nField2.querySelector(".opt-custom button").click();
    assert(d.newPerDay === NO_NEW && $("#new-" + d.id).value === String(NO_NEW), "custom newPerDay 0 did not map to NO_NEW");

    const sSel = $("#secs-" + d.id);
    sSel.value = "custom"; sSel.dispatchEvent(new Event("change"));
    const sField = sSel.closest(".opt-field");
    sField.querySelector("input").value = "15";
    sField.querySelector(".opt-custom button").click();
    assert(d.seconds === 15 && $("#secs-" + d.id).value === "15", "custom seconds 15 failed: " + d.seconds);
    const sSel2 = $("#secs-" + d.id);
    sSel2.value = "custom"; sSel2.dispatchEvent(new Event("change"));
    const sField2 = sSel2.closest(".opt-field");
    sField2.querySelector("input").value = "0";
    sField2.querySelector(".opt-custom button").click();
    assert(d.seconds === 0 && $("#secs-" + d.id).value === "0", "custom seconds 0 failed");

    // Parent stack applies custom values to all subdecks
    const b = deck("CustB", 2);
    renderLibrary();
    const stEl = stackEl(parent());
    const findOpt = (root, txt) => [...root.querySelectorAll(":scope > details.more .opt-field")].find(f => f.querySelector("label").textContent.includes(txt));
    const stNew = findOpt(stEl, "New cards a day (each)");
    stNew.querySelector("select").value = "custom";
    stNew.querySelector("select").dispatchEvent(new Event("change"));
    stNew.querySelector("input").value = "14";
    stNew.querySelector(".opt-custom button").click();
    assert(d.newPerDay === 14 && b.newPerDay === 14, "stack custom newPerDay did not update all subdecks");

    const stEl2 = stackEl(parent());
    const stSec = findOpt(stEl2, "Timer");
    stSec.querySelector("select").value = "custom";
    stSec.querySelector("select").dispatchEvent(new Event("change"));
    stSec.querySelector("input").value = "25";
    stSec.querySelector(".opt-custom button").click();
    assert(d.seconds === 25 && b.seconds === 25, "stack custom seconds did not update all subdecks");

    // New Deck & Import custom inputs (plus makeDeck preserving seconds: 0)
    $("#gen-secs-custom").value = "17";
    $("#gen-secs-custom").dispatchEvent(new Event("input"));
    assert(form.secs === 17, "gen-secs-custom did not set form.secs");
    $("#gen-secs-custom").value = "0";
    $("#gen-secs-custom").dispatchEvent(new Event("input"));
    assert(form.secs === 0 && makeDeck({ title: "Z", seconds: 0, cards: [] }).seconds === 0, "seconds: 0 not preserved");
    $("#imp-newday-custom").value = "13";
    $("#imp-newday-custom").dispatchEvent(new Event("input"));
    assert(form.newDay === 13, "imp-newday-custom did not set form.newDay");
    $("#imp-newday-custom").value = "0";
    $("#imp-newday-custom").dispatchEvent(new Event("input"));
    assert(form.newDay === -2, "imp-newday-custom 0 did not map to -2");
  });

  check("Bulk deck add and bulk re-add work via JSON bundles, paste, and batch preview", () => {
    // 1. Existing MC deck "Deck A" with progress
    const existing = makeDeck({
      title: "Deck A",
      cards: [
        { q: "Q1", choices: ["Right", "Wrong"], answer: 0, explain: "old", t: null },
        { q: "Q2", choices: ["Yes", "No"], answer: 0, explain: "", t: null }
      ]
    });
    Object.assign(existing.cards[0], { seen: true, stab: 10, starred: true });
    decks.set(existing.id, existing);

    // 2. Bulk add ("Deck B") + re-add ("Deck A") with merge: true
    const bundle = [
      {
        title: "Deck A",
        cards: [
          { q: "Q1", choices: ["Right", "Wrong"], answer: 0, explain: "updated", tags: ["core"] },
          { q: "Q3", choices: ["New", "Old"], answer: 0, explain: "added" }
        ]
      },
      {
        title: "Deck B",
        cards: [
          { q: "B1", choices: ["A", "B"], answer: 1 },
          { q: "B2", choices: ["C", "D"], answer: 0 }
        ]
      }
    ];
    const r1 = importJsonDecks(bundle, { folder: "mine", merge: true });
    assert(r1.decksUpdated === 1 && r1.decksCreated === 1 && r1.updated === 1 && r1.added === 3, "unexpected merge result: " + JSON.stringify(r1));
    assert(existing.cards.length === 3 && existing.cards[0].explain === "updated", "Deck A did not merge in place");
    assert(existing.cards[0].seen && existing.cards[0].stab === 10 && existing.cards[0].starred && existing.cards[0].tags[0] === "core", "merge lost progress or dropped tags");

    // 3. Re-add same bundle with merge: false -> creates 2 new decks without touching originals
    const beforeSize = decks.size;
    const r2 = importJsonDecks(bundle, { folder: "mine", merge: false });
    assert(r2.decksCreated === 2 && r2.decksUpdated === 0 && decks.size === beforeSize + 2, "merge=false did not create fresh copies");
    assert(existing.cards.length === 3, "merge=false modified existing Deck A");

    // 4. Bulk Q&A JSON paste via #json-in + #btn-import
    const qaDeck = makeDeck({ title: "QA One", cards: [] });
    qaDeck.cards.push(freshFlash({ q: "Port 22", a: "SSH", explain: "old", seen: true, stab: 7 }));
    decks.set(qaDeck.id, qaDeck);
    $("#json-merge").checked = true;
    $("#json-in").value = JSON.stringify([
      { title: "QA One", cards: [{ q: "Port 22", a: "SSH", explain: "secure shell" }, { q: "Port 443", a: "HTTPS" }] },
      { title: "QA Two", cards: [{ q: "DNS", a: "53" }, { q: "HTTP", a: "80" }] }
    ]);
    const prePaste = decks.size;
    $("#btn-import").click();
    assert(decks.size === prePaste + 1, "expected 1 updated + 1 new Q&A deck");
    assert(qaDeck.cards.length === 2 && qaDeck.cards[0].explain === "secure shell" && qaDeck.cards[0].stab === 7, "Q&A paste merge lost progress or failed to update");
    assert(!!findDeckByTitle("QA Two"), "QA Two was not created");

    // 5. Title-matched preview counts & batch preview rendering
    const m = analyzeImportCards([{ q: "Port 22", a: "SSH" }, { q: "Port 25", a: "SMTP" }], { name: "QA One", merge: true });
    assert(m.updatedCount === 1 && m.newCount === 1, "title-matched preview counts wrong: " + JSON.stringify(m));
    const nm = analyzeImportCards([{ q: "Port 22", a: "SSH" }, { q: "Port 25", a: "SMTP" }], { name: "QA One", merge: false });
    assert(nm.updatedCount === 0 && nm.newCount === 2, "merge=false title-matched counts wrong: " + JSON.stringify(nm));
    renderImportPreview({
      items: [
        { name: "QA One", deckNames: ["QA One"], newCount: 1, updatedCount: 1, dupCount: 0, merge: true, isAnki: false },
        { name: "QA Three", deckNames: ["QA Three"], newCount: 2, updatedCount: 0, dupCount: 1, merge: true, isAnki: false }
      ],
      errors: []
    });
    const pvTxt = $("#imp-preview").textContent;
    assert(!$("#imp-preview").classList.contains("hidden") && pvTxt.includes("2 decks") && pvTxt.includes("3 new") && pvTxt.includes("1 updated") && pvTxt.includes("updates existing"), "batch preview wrong: " + pvTxt);
  });

  check("Pure-JS SHA-256 matches FIPS 180-4 test vector", () => {
    const h = sha256Hex("abc");
    assert(h === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "bad sha256: " + h);
  });

  check("3-way card SRS merge handles newer review, offline conflicts, and Undo/Reset", () => {
    const base = { mod: 100, cSig: cardContentSig({ q: "Q", a: "A" }), seen: true, box: 2, due: 2000, stab: 3, diff: 5, last: 1000, reps: 2, right: 2, wrong: 0, lapses: 0, starred: true, flag: 2, suspended: false, buriedUntil: 0 };
    const localOld = { id: "c1", q: "Q", a: "A", seen: true, box: 2, due: 2000, stab: 3, diff: 5, last: 1000, reps: 2, right: 2, wrong: 0, lapses: 0, starred: true, flag: 2 };
    const remoteNew = { id: "c1", q: "Q", a: "A", seen: true, box: 4, due: 9000, stab: 10, diff: 4, last: 5000, reps: 3, right: 3, wrong: 0, lapses: 0, starred: false, flag: 0 };
    const m1 = mergeCard(localOld, remoteNew, base, 100, 5000);
    assert(m1.last === 5000 && m1.stab === 10 && m1.reps === 3 && !m1.starred && !m1.flag, "single-side review + unstar/unflag did not apply: " + JSON.stringify(m1));

    // Offline conflict: both sides reviewed since base -> newer FSRS state wins, counts combine deltas.
    const localOff = { id: "c1", q: "Q", a: "A", seen: true, box: 3, due: 6000, stab: 5, diff: 5, last: 4000, reps: 3, right: 2, wrong: 1, lapses: 1, starred: true, flag: 2 };
    const m2 = mergeCard(localOff, remoteNew, base, 4000, 5000);
    assert(m2.last === 5000 && m2.stab === 10 && m2.reps === 4 && m2.right === 3 && m2.wrong === 1 && m2.lapses === 1, "offline conflict did not combine counts: " + JSON.stringify(m2));

    // Single-side Reset Card Progress against base preserves reset even though remote still has older review.
    const localReset = { id: "c1", q: "Q", a: "A", seen: false, box: 0, due: 0, last: 0, reps: 0, right: 0, wrong: 0, lapses: 0, mod: 6000, starred: true, flag: 2 };
    const m3 = mergeCard(localReset, localOld, base, 6000, 1000);
    assert(!m3.seen && m3.reps === 0 && !m3.stab, "single-side reset was clobbered by older remote: " + JSON.stringify(m3));

    // Content edit on remote + suspension toggle on local.
    const localSusp = { id: "c1", q: "Q", a: "A", seen: true, box: 2, due: 2000, last: 1000, reps: 2, right: 2, wrong: 0, suspended: true, mod: 3000 };
    const remoteEdit = { id: "c1", q: "Q edited", a: "A2", seen: true, box: 2, due: 2000, last: 1000, reps: 2, right: 2, wrong: 0, mod: 2500 };
    const m4 = mergeCard(localSusp, remoteEdit, base, 3000, 2500);
    assert(m4.q === "Q edited" && m4.a === "A2" && m4.suspended === true, "content edit + suspend did not both survive: " + JSON.stringify(m4));
  });

  check("3-way deck merge honors remote deletions but preserves cards/decks edited after base", () => {
    const dKeep = { id: "d1", title: "Keep", created: 100, mod: 1000, cards: [{ id: "c1", q: "1", a: "1", last: 500 }, { id: "c2", q: "2", a: "2", last: 500 }] };
    const dDel = { id: "d2", title: "Deleted", created: 100, mod: 1000, cards: [{ id: "c3", q: "3", a: "3", last: 500 }] };
    const dSaved = { id: "d3", title: "Edited", created: 100, mod: 1000, cards: [{ id: "c4", q: "4", a: "4", last: 500 }] };
    const base = makeSyncBase({ madeAt: 2000, decks: [dKeep, dDel, dSaved], profile: {} });

    const localEdited = { ...dSaved, mod: 3000, cards: [{ id: "c4", q: "4", a: "4", last: 3000 }] };
    const localKeep = { ...dKeep, cards: [{ id: "c1", q: "1", a: "1", last: 500 }, { id: "c2", q: "2", a: "2", last: 500 }] };
    const remoteKeep = { ...dKeep, cards: [{ id: "c1", q: "1", a: "1", last: 500 }] }; // c2 deleted remotely
    const remoteNew = { id: "d4", title: "New Remote", created: 2500, mod: 2500, cards: [{ id: "c5", q: "5", a: "5" }] };

    const res = mergeSyncData(
      { decks: [localKeep, dDel, localEdited], profile: {} },
      { decks: [remoteKeep, remoteNew], profile: {} },
      base
    );
    const ids = res.decks.map(d => d.id).sort();
    assert(ids.join(",") === "d1,d3,d4", "unexpected merged deck IDs: " + ids.join(","));
    assert(res.removedIds.length === 1 && res.removedIds[0] === "d2", "expected d2 removed");
    const mKeep = res.decks.find(d => d.id === "d1");
    assert(mKeep.cards.length === 1 && mKeep.cards[0].id === "c1", "remote card delete not honored");
  });

  check("3-way profile merge handles coin deltas, heatmap days, unlocks, prestige, and keeps credentials out", () => {
    const baseP = { ...defaultProfile(), coins: 100, xp: 200, skins: ["classic"], prestige: 0, upgrades: { money: 5, combo: 5, speed: 5, insure: 5, luck: 5, xp: 5 }, days: { "2026-12-01": [10, 8, 5000] }, mod: 1000 };
    const localP = { ...baseP, coins: 140, xp: 250, skins: ["classic", "neon"], prestige: 1, upgrades: { money: 0, combo: 0, speed: 0, insure: 0, luck: 0, xp: 0 }, days: { "2026-12-01": [15, 12, 7000], "2026-12-02": [4, 4, 2000] }, goal: 40, mod: 2000 };
    const remoteP = { ...baseP, coins: 70, xp: 230, skins: ["classic", "sunset"], days: { "2026-12-01": [12, 10, 6000], "2026-12-02": [6, 5, 3000] }, mod: 3000 };

    const m = mergeProfile(localP, remoteP, baseP);
    assert(m.coins === 110, "expected delta coins 100 + 40 - 30 = 110, got " + m.coins);
    assert(m.xp === 280, "expected delta xp 280, got " + m.xp);
    assert(m.prestige === 1 && m.upgrades.money === 0, "prestige reset did not keep reset upgrades");
    assert(m.skins.includes("neon") && m.skins.includes("sunset"), "skins union failed");
    assert(m.days["2026-12-01"][0] === 17 && m.days["2026-12-02"][0] === 10, "heatmap delta/sum failed: " + JSON.stringify(m.days));
    assert(m.goal === 40, "single-side goal change should win over unmodified remote");

    // Both sides changed goal (or no base): newer mod wins.
    const remoteConflict = { ...remoteP, goal: 25 };
    const mConflict = mergeProfile(localP, remoteConflict, baseP);
    assert(mConflict.goal === 25, "conflicting goal change should follow newer mod");

    // Manual backup merge (no base) uses Math.max on shared days instead of double-counting.
    const mNoBase = mergeProfile(localP, remoteConflict, null);
    assert(mNoBase.days["2026-12-01"][0] === 15 && mNoBase.days["2026-12-02"][0] === 6, "no-base heatmap max failed: " + JSON.stringify(mNoBase.days));
    assert(mNoBase.goal === 25, "no-base setting should follow newer mod");

    // Credentials never leak into backupText() or P.
    const savedWd = { ...syncCfg.webdav }, savedCid = syncCfg.gdriveClientId;
    syncCfg.webdav = { url: "https://dav.example/", user: "alice", pass: "s3cr3t-pw" };
    syncCfg.gdriveClientId = "cid-secret-check.apps.googleusercontent.com";
    const bt = backupText();
    syncCfg.webdav = savedWd; syncCfg.gdriveClientId = savedCid;
    assert(!bt.includes("s3cr3t-pw") && !bt.includes("cid-secret-check") && !("webdav" in P), "sync credentials leaked into backupText or P");
  });

  check("Backup merges by default and overwrites when #bk-merge is unchecked", () => {
    const localD = makeDeck({ title: "Local Only", cards: [{ q: "L1", choices: ["A", "B"], answer: 0 }] });
    const sharedD = makeDeck({ title: "Shared", cards: [{ q: "S1", choices: ["A", "B"], answer: 0 }] });
    sharedD.cards[0].last = 1000; sharedD.cards[0].stab = 2; sharedD.cards[0].seen = true; sharedD.cards[0].reps = 1;
    decks.set(localD.id, localD); decks.set(sharedD.id, sharedD);

    const backup = {
      app: "rapid-recall", version: 3,
      decks: [
        { id: sharedD.id, title: "Shared", created: 100, cards: [{ id: sharedD.cards[0].id, q: "S1", choices: ["A", "B"], answer: 0, last: 5000, stab: 9, seen: true, reps: 2 }] },
        { id: "d_backup_only", title: "Backup Only", created: 100, cards: [{ id: "cb1", q: "B1", a: "Ans" }] }
      ],
      profile: { ...defaultProfile(), skins: ["classic", "neon"] }
    };
    assert($("#bk-merge").checked === true, "#bk-merge should be checked by default");
    const rMerge = applyBackup(JSON.parse(JSON.stringify(backup)), { merge: true });
    assert(decks.has(localD.id) && decks.has("d_backup_only"), "merge lost local deck or skipped backup deck");
    assert(decks.get(sharedD.id).cards[0].stab === 9 && rMerge.added === 1 && rMerge.updated === 1, "merge did not take newer card review");
    assert(P.skins.includes("neon"), "merge did not union profile skins");

    // Overwrite mode replaces matching deck even when backup review is older.
    const older = { app: "rapid-recall", version: 3, decks: [{ id: sharedD.id, title: "Shared Overwritten", created: 100, cards: [{ id: sharedD.cards[0].id, q: "Old", choices: ["A", "B"], answer: 0, last: 100, stab: 1, seen: true, reps: 1 }] }] };
    applyBackup(older, { merge: false });
    assert(decks.get(sharedD.id).title === "Shared Overwritten" && decks.get(sharedD.id).cards[0].stab === 1, "overwrite mode failed");
  });

  check("Sync panel switches providers, computes redirect URI, and hides backup nudge when recently synced", () => {
    const prevCfg = JSON.parse(JSON.stringify(syncCfg));
    const prevMode = mode;
    try {
      mode = "local";
      decks.set("d1", makeDeck({ title: "Deck 1", cards: [{ q: "Q", choices: ["A", "B"], answer: 0 }] }));
      P.lifetime = 50; P.lastBackup = 0;

      syncCfg.kind = "off"; syncCfg.lastSync = 0;
      renderSyncPanel();
      assert($("#sync-gdrive").classList.contains("hidden") && $("#sync-folder").classList.contains("hidden") && $("#sync-webdav").classList.contains("hidden"), "off should hide provider boxes");
      renderBackupNudge(1);
      assert(!$("#backup-nudge").classList.contains("hidden"), "backup nudge should show when unsynced and unbacked");

      syncCfg.kind = "gdrive"; syncCfg.lastSync = Date.now();
      renderSyncPanel();
      assert(!$("#sync-gdrive").classList.contains("hidden"), "gdrive box should be visible");
      renderBackupNudge(1);
      assert($("#backup-nudge").classList.contains("hidden"), "backup nudge should hide after recent sync");

      syncCfg.kind = "webdav"; renderSyncPanel();
      assert(!$("#sync-webdav").classList.contains("hidden"), "webdav box should be visible");

      syncCfg.kind = "manual"; renderSyncPanel();
      assert(!$("#sync-folder").classList.contains("hidden"), "folder/file box should be visible");
      const kinds = [...$("#sync-kind").querySelectorAll("button")].map(b => b.dataset.kind);
      assert(kinds[0] === "off" && kinds[1] === "folder", "universal folder/file sync should be first after Off: " + kinds.join());
      assert(!!$("#sync-new-file"), "New sync file button missing");

      // Built-in Google OAuth Client ID is used when custom input is empty.
      syncCfg.gdriveClientId = "";
      assert(gdriveClientId() === "620706337483-j7umtklq57itqat7tk547nir6oogij2i.apps.googleusercontent.com", "unexpected default gdriveClientId: " + gdriveClientId());

      // file:// test environment returns empty redirect URI; non-empty on https.
      const redir = gdriveRedirectUri();
      assert(redir === "" || /^https?:\/\/.*\/oauth\.html$/.test(redir), "unexpected redirect URI: " + redir);
    } finally {
      Object.assign(syncCfg, prevCfg);
      mode = prevMode;
      renderSyncPanel();
    }
  });

  check("Rebalanced upgrades, Prestige scaling, Tier 2 Mastery Gates, and Prestige reset work", () => {
    P = { ...defaultProfile(), coins: 500000, lifetime: 50, prestige: 0 };
    const basePrice = upgradePrice(0, 0);
    assert(basePrice === 250 && upgradePrice(0, 1) > basePrice, "upgrade price did not scale with prestige");
    // Tier 2 gate blocks level 6 (lvl === 5) until 150 lifetime cards.
    P.upgrades.money = 5;
    buyUpgrade("money");
    assert(P.upgrades.money === 5, "Tier 2 gate failed to block level 6");
    P.lifetime = 150;
    buyUpgrade("money");
    assert(P.upgrades.money === 6, "Tier 2 gate did not open at 150 cards");
    // Max all upgrades and verify Prestige requires runCards + resets coins & upgrades while preserving permanent unlocks.
    for (const u of UPGRADES) P.upgrades[u.id] = u.vals.length - 1;
    P.coins = prestigeCost(0) + 50000;
    P.runCards = 10;
    P.overclock.bounty = 2;
    P.tokens = 77;
    prestigeArmed = Date.now();
    doPrestige();
    assert((P.prestige || 0) === 0, "Prestige allowed with insufficient runCards");
    P.runCards = prestigeNeedCards(0);
    prestigeArmed = Date.now();
    doPrestige();
    assert(P.prestige === 1 && P.coins === 0 && P.runCards === 0 && P.upgrades.money === 0, "Prestige did not reset coins/runCards/upgrades");
    assert(P.overclock.bounty === 2 && P.tokens === 77, "Prestige wiped permanent Overclock or tokens");
  });

  check("Combo step (+0.1), streak-scaled miss penalty, non-stacking multipliers, and Accuracy Bounty work", () => {
    assert(comboMult(5) === 1.5, "expected comboMult(5) === 1.5, got " + comboMult(5));
    const d = deck("Econ", 12);
    P = { ...defaultProfile(), coins: 1000, upgrades: { ...defaultProfile().upgrades, money: 0, insure: 5, bounty: 2 } };
    startDrill(d, "every");
    S.doubleLeft = 2; S.tripleLeft = 2;
    const earned = gameOnAnswer(true, false);
    // base 10 * combo 1.0 * 2.5 (not 2.5 * 1.75)
    assert(earned === 25 && S.tripleLeft === 1 && S.doubleLeft === 2, "killstreak coin multipliers stacked: " + earned);
    // Streak-scaled miss penalty at prevStreak 10 = 10 * 2.0 * 0.25 = 5; "I don't know" costs 0.
    S.prevStreak = 10; S.idk = false;
    assert(gameOnAnswer(false, false) === -5, "expected streak-scaled miss penalty -5");
    S.idk = true;
    assert(gameOnAnswer(false, false) === 0, "I don't know should cost 0 coins");
    // Accuracy Bounty pays 1.5x at 100% on 10+ cards.
    P = { ...defaultProfile(), coins: 0, upgrades: { ...defaultProfile().upgrades, money: 0, bounty: 2 } }; // bounty lvl 2 = 30%
    ctState(); P.ct.done = contractsToday().map(c => c.key); // on some days "Earn 1 Accuracy Bounty" is a contract, and would pay on top
    startDrill(d, "every");
    S.answered = 10; S.right = 10; S.coinsEarned = 100; P.coins = 100;
    finishDrill();
    assert(P.coins === 145 && P.stats.bounties === 1, "expected 100% Accuracy Bounty +45 -> 145, got " + P.coins);
  });

  check("Mystery box cashback cap prevents infinite money and Relic Vault requires Prestige 2", () => {
    P = {
      ...defaultProfile(), coins: 50000, prestige: 1,
      skins: SKINS.filter(k => k.price).map(k => k.id),
      tracks: TRACKS.filter(t => t.price).map(t => t.id),
      ksOwned: STREAKS.map(k => k.id),
      pets: PETS.filter(p => !p.excl).map(p => p.id),
      fxs: EFFECTS.filter(x => x.price).map(x => x.id),
      sounds: SOUNDS.filter(x => x.price).map(x => x.id)
    };
    openMystery("legend");
    assert(P.coins === 42500 && P.dust === 15, "legend box cashback should net half price + 15 dust, got coins=" + P.coins + " dust=" + P.dust);
    openMystery("vault");
    assert(P.coins === 42500, "Relic Vault opened below Prestige 2");
    P.prestige = 2;
    openMystery("vault");
    assert(P.coins === 12500 && P.stats.relicsFound === 1, "Relic Vault did not deduct price or grant relic");
  });

  check("The flawless gate says how long a drill has to be, and counts one that long", () => {
    Object.assign(P, { lifetime: 1800, upgrades: { ...P.upgrades, combo: 8 } });
    shopTab = "upgrades"; go("shop");
    assert($("#view-shop").textContent.includes("1 flawless drill: 20+ answers, no misses (0/1)"), "the lock doesn't explain a flawless drill");
    const run = n => { startDrill(deck("Flawless" + n, n), "every"); S.answered = S.right = n; finishDrill(); };
    run(19); assert(!upgradeGate(8).ok, "19 answers opened the gate");
    run(20); assert(upgradeGate(8).ok, "20 answers didn't open the gate");
  });

  check("Challenge Modifiers (Speed, Strict, Ironman, Wager) and Skill Trials work", () => {
    const d = deck("Chal", 12);
    d.seconds = 0;
    P = { ...defaultProfile(), coins: 1000, firstLook: false, askTwice: false, challenges: { sudden: true, speed: true, strict: true, ironman: true, wager: true } };
    ctState(); P.ct.done = contractsToday().map(c => c.key); // on some days a challenge contract completes in finishDrill() and pays on top
    const cm = challengeMults();
    assert(cm.active === 5 && cm.syn === 40 && cm.coins === 195, "challenge synergy calculation wrong: " + JSON.stringify(cm));
    startDrill(d, "every");
    assert(S.wager === 150 && P.coins === 850, "wager stake not deducted: wager=" + S.wager + " coins=" + P.coins);
    assert(S.typing === true && S.dur === 5000 && !S.noTimer, "Strict/Speed modifiers not applied");
    assert($("#btn-guess").classList.contains("hidden"), "Ironman did not hide guess button");
    takeUndo();
    assert($("#btn-undo").disabled === true, "Ironman did not disable Undo button");
    undoLast();
    assert(S.answered === 0 && S.wager === 150, "Ironman Undo should be blocked");
    // Win wager with 10+ cards at 90%+.
    S.answered = 10; S.right = 10;
    finishDrill();
    assert(P.coins === 1150 && P.stats.wagersWon === 1 && P.stats.challengeDrills === 1 && P.stats.flawlessMax === 10, "wager win or trial stats failed: " + P.coins);
    // Skill Trial claim pays coins, tokens, and dust.
    claimTrial("ironwill");
    assert(trialClaimed("ironwill") === 1 && P.tokens === 2 && P.dust === 5 && totalTrialTiers() === 1, "trial claim failed");
  });

  check("Infinite Overclock and The Monument work and unlock Monolith theme at Tier 5", () => {
    P = { ...defaultProfile(), coins: 2000000, prestige: 0 };
    buyOverclock("bounty");
    assert(overclockLvl("bounty") === 0, "Overclock allowed before Prestige 1");
    P.prestige = 1;
    buyOverclock("bounty");
    assert(overclockLvl("bounty") === 1 && overclockVal("bounty") === 4, "Overclock buy failed");
    const need1 = monumentNeed(0);
    donateMonument(need1);
    assert(monumentTier() === 1 && Math.abs(monumentMult() - 1.01) < 1e-6, "Monument Tier 1 failed");
    donateMonument(1500000);
    assert(monumentTier() >= 5 && exclOk("monument:5"), "Monument Tier 5 did not unlock Monolith theme");
  });

  check("Prestige 5 Support Pet (50%), Prestige 3 4th loadout slot, Celestial relic drops, and BM additions work", () => {
    P = { ...defaultProfile(), prestige: 5, pets: ["cat", "owl", "griffin"], pet: "cat", pet2: "owl", tokens: 300 };
    assert(loadoutMax() === 4, "Prestige 3+ should allow 4 killstreak slots");
    assert(petPerk("coins") === 2 && petPerk("xp") === 1.5, "Support pet should grant 50% perk");
    feedPet(20);
    assert(P.petXp.cat === 20 && P.petXp.owl === 10, "Support pet should gain 50% study XP");
    // Black Market Contract reroll & Relic Cache.
    ctState();
    const beforeKey = contractsToday()[0].key;
    buyBM("reroll");
    assert(P.tokens === 285 && P.ct.reroll === 1 && contractsToday()[0].key !== beforeKey, "BM contract reroll failed");
    buyBM("reliccache");
    assert(P.tokens === 165 && P.stats.relicsFound === 1, "BM Relic Cache failed");
    // Celestial relic drops with 1+ Challenge Modifier and 20+ combo.
    const d = deck("Cos", 2);
    startDrill(d, "every");
    S.mods = { sudden: true }; S.streak = 20;
    Math.random = () => 0;
    relicRoll();
    assert(RELIC_SETS.find(z => z.challenge).relics.some((_, i) => relicCount("cosmos" + i) > 0), "Celestial relic did not drop");
  });

  check("mergeProfile preserves new economy fields, earned cosmetics, and resetParts(game) clears them", () => {
    const baseP = { ...defaultProfile(), prestige: 7, runCards: 100, overclock: { bounty: 1 }, monument: { tier: 2, donated: 5000 }, trials: { ironwill: 1 }, stats: { ...defaultProfile().stats, drills90: 2, flawlessMax: 20 } };
    const localP = { ...baseP, runCards: 130, overclock: { bounty: 2 }, monument: { tier: 3, donated: 1000 }, trials: { ironwill: 2 }, skin: "aether", track: "starlight", pet2: "owl", pets: ["cat", "owl"], challenges: { sudden: true }, stats: { ...baseP.stats, drills90: 4, flawlessMax: 25 }, mod: 3000 };
    const remoteP = { ...baseP, runCards: 120, overclock: { bounty: 1, relic: 1 }, monument: { tier: 2, donated: 9000 }, trials: { ironwill: 1, nuker: 1 }, stats: { ...baseP.stats, drills90: 3, flawlessMax: 30 }, mod: 2000 };
    const m = mergeProfile(localP, remoteP, baseP);
    assert(m.runCards === 150, "runCards delta merge failed: " + m.runCards);
    assert(m.overclock.bounty === 2 && m.overclock.relic === 1, "overclock merge failed");
    assert(m.monument.tier === 3 && m.monument.donated === 1000, "monument higher tier did not win");
    assert(m.trials.ironwill === 2 && m.trials.nuker === 1, "trials merge failed");
    assert(m.stats.drills90 === 5 && m.stats.flawlessMax === 30, "new stats merge failed");
    assert(m.skin === "aether" && m.track === "starlight" && m.pet2 === "owl" && m.challenges.sudden === true, "earned cosmetics or challenges stripped by mergeProfile");
    // Render HUD and every shop tab cleanly with the merged profile.
    P = m;
    renderHud();
    const prevTab = shopTab;
    try {
      for (const [id] of SHOP_TABS) { shopTab = id; renderShop(); }
    } finally { shopTab = prevTab; }
  });

  check("A merge updates open decks and cards in place, so later edits are saved", () => {
    const d = deck("Open", 3), card = d.cards[1];
    editDeck = d;
    const next = JSON.parse(JSON.stringify(serialize(d)));
    next.title = "Renamed elsewhere"; next.cards[1].starred = true; next.cards.splice(2, 1);
    applyMerged({ decks: [next], profile: P, removedIds: [] });
    assert(decks.get(d.id) === d && editDeck === d, "deck object was swapped");
    assert(d.cards[1] === card && card.starred && d.cards.length === 2 && d.title === "Renamed elsewhere", "merged values missing");
    card.explain = "typed later";
    assert(serialize(decks.get(d.id)).cards[1].explain === "typed later", "later edit is not on the saved deck");
  });

  check("Retrying after a failed upload doesn't add coins again", () => {
    const prof = (coins, xp) => ({ ...defaultProfile(), coins, xp });
    const snap = (rev, profile, history = []) => ({ app: "rapid-recall", rev, history, madeAt: 5, decks: [], profile });
    const r0 = snap("r0", prof(100, 10)), r1 = snap("r1", prof(150, 60), ["r0"]);
    const bases = { r0: makeSyncBase(r0), r1: makeSyncBase(r1) };
    let local = mergeSyncData(snap("", prof(120, 30)), r1, bases[pickBaseRev({ revs: ["r0"] }, r1)]);
    assert(local.profile.coins === 170 && local.profile.xp === 80, "first merge wrong: " + local.profile.coins);
    // p1 never arrived, so the remote still holds r1.
    for (let i = 0; i < 3; i++) local = mergeSyncData({ decks: [], profile: local.profile }, r1, bases[pickBaseRev({ revs: ["p1", "r1", "r0"] }, r1)]);
    assert(local.profile.coins === 170 && local.profile.xp === 80, "retries inflated coins: " + local.profile.coins);
    assert(trimRing(["p4", "p3", "p2", "p1", "r1"], "r1").join() === "p4,p3,p2,r1", "failed uploads pushed out the remote's copy");
  });

  check("A new deck survives another device overwriting its upload", () => {
    const mk = (id, mod) => ({ id, title: id, created: 1, mod, cards: [{ id: id + "c", q: "Q", a: "A" }] });
    const wrap = (rev, history, list) => ({ app: "rapid-recall", rev, history, madeAt: 1000, decks: list, profile: {} });
    const r1 = wrap("r1", [], [mk("old", 1)]), p1 = wrap("p1", ["r1"], [mk("old", 1), mk("newA", 500)]);
    const b1 = wrap("b1", ["r1"], [mk("old", 1), mk("newB", 500)]); // pushed over p1
    const bases = { r1: makeSyncBase(r1), p1: makeSyncBase(p1) }, line = { revs: ["p1", "r1"] };
    assert(pickBaseRev(line, b1) === "r1" && pickBaseRev(line, p1) === "p1", "wrong shared copy picked");
    const m = mergeSyncData(p1, b1, bases[pickBaseRev(line, b1)]);
    assert(m.removedIds.length === 0 && m.decks.map(d => d.id).sort().join() === "newA,newB,old", "deck lost: " + m.decks.map(d => d.id));
    // A real delete on the other device still counts.
    const del = mergeSyncData(p1, wrap("b2", ["p1", "r1"], [mk("old", 1)]), bases.p1);
    assert(del.removedIds.join() === "newA", "remote delete ignored");
  });

  check("Merging keeps every stat and paid contract rerolls", () => {
    P.stats.nukes = 12; P.stats.killstreaks = 40; P.stats.bestKs = 33; ctState(); P.ct.reroll = 2;
    const base = cloneJson(P), l = cloneJson(P), r = cloneJson(P);
    l.stats.nukes = 13; r.stats.nukes = 14; r.stats.bestKs = 35;
    for (const b of [base, null]) {
      const m = mergeProfile(l, r, b);
      assert(m.stats.nukes === (b ? 15 : 14) && m.stats.killstreaks === 40 && m.stats.bestKs === 35, "stats lost: " + JSON.stringify(m.stats));
      assert(m.ct.reroll === 2, "reroll lost");
    }
  });

  check("Find duplicates keeps cards with different pictures or masks", () => {
    const masks = [{ l: 0.1, t: 0.1, w: 0.1, h: 0.1 }, { l: 0.3, t: 0.3, w: 0.1, h: 0.1 }];
    const d = deck("IO", 0);
    d.cards.push(...buildIoCards({ img: "data:image/png;base64,AA", masks }), ...buildIoCards({ img: "data:image/png;base64,BB", masks }));
    editDeck = d;
    $("#c-dedup").click();
    assert(edSelected.size === 0, "different pictures were marked as duplicates");
    d.cards.push(...["x1", "x2"].map(() => freshFlash({ q: "Same", a: "Same" })));
    $("#c-dedup").click();
    assert(edSelected.size === 1, "a real duplicate was missed");
  });

  check("Sync refuses files that aren't sync files", () => {
    for (const text of ["not json", "[]", '{"title":"My deck","cards":[]}']) {
      let code = "";
      try { parseSyncText(text); } catch (e) { code = e.code; }
      assert(code === "notsync", "accepted: " + text);
    }
    assert(parseSyncText(backupText()).app === "rapid-recall", "rejected a real copy");
  });

  check("Importing a JSON deck again keeps its timer", () => {
    const json = extra => ({ title: "Verbs", cards: [{ q: "New one", choices: ["a", "b"], answer: 0 }], ...extra });
    const d = deck("Verbs"); d.title = "Verbs"; d.seconds = 20;
    importJsonDecks(json(), { defaultSeconds: 8 });
    assert(d.cards.length === 4 && d.seconds === 20, "timer reset to " + d.seconds);
    importJsonDecks(json({ seconds: 12 }));
    assert(d.seconds === 12, "the file's own timer was ignored");
    importJsonDecks({ ...json(), title: "Fresh" }, { defaultSeconds: 5 });
    assert(findDeckByTitle("Fresh").seconds === 5, "a new deck lost the default timer");
  });

  check("The top bar and the Shop show the real balance after a game's bonus and after a sync", () => {
    const savedP = P;
    try {
      P = { ...defaultProfile(), coins: 1000, upgrades: { ...defaultProfile().upgrades, bounty: 2 } };
      const d = { id: "pill", title: "Pill", cards: Array.from({ length: 12 }, (_, i) => ({ id: "pill" + i, q: "Q" + i, choices: ["a", "b", "c", "d"], answer: 0 })) };
      decks.set(d.id, d);
      startDrill(d, "all", d.cards.map(c => c.id));
      S.answered = S.right = 12; S.coinsEarned = 1000; refreshCoins();
      finishDrill();
      assert(P.coins > 1000 && $("#coin-pill").textContent === money(P.coins), `top bar says ${$("#coin-pill").textContent}, balance is ${money(P.coins)}`);
      go("shop");
      applyMerged({ decks: [], profile: { ...P, coins: 4321 }, removedIds: [] });
      assert($("#coin-pill").textContent === "$4,321" && $("#shop-wallet").textContent.includes("$4,321"), "the open Shop kept the balance from before the sync");
    } finally { decks.delete("pill"); S = null; P = savedP; refreshCoins(); show("library"); }
  });
  check("High Roller only stakes drills that can win", () => {
    const start = n => { P.coins = 1000; P.challenges = { wager: true }; startDrill(deck("W" + n, n), "all"); };
    start(9);
    assert(P.coins === 1000 && !S.wager && !S.mods.wager, "staked a 9-card drill");
    start(10);
    assert(P.coins === 850 && S.wager === 150, "a 10-card drill was not staked");
    endDrill();
    assert(P.coins === 1000, "leaving before answering kept the stake");
    start(12);
    pick(); endDrill();
    assert(P.coins < 900, "quitting partway returned the stake");
  });

  check("High Roller returns the stake when cards run out", () => {
    P.coins = 1000; P.challenges = { wager: true };
    startDrill(deck("Short", 10), "all");
    S.queue.length = 1;
    pick();
    const before = P.coins;
    $("#btn-next").click();
    assert(!$("#view-summary").classList.contains("hidden") && P.coins === before + 150, "stake kept: " + P.coins);
  });

  check("Add a deck fits a narrow phone", () => {
    show("new");
    const v = $("#view-new"), wide = [];
    v.style.width = "284px";
    for (const tab of ["import", "blank", "text", "picture", "json"]) {
      newTab(tab);
      const open = [...v.querySelectorAll("[data-pane]")].filter(e => !e.classList.contains("hidden"));
      assert(open.length === 1 && open[0].dataset.pane === tab, "wrong panel for " + tab);
      wide.push(...open.filter(e => e.offsetWidth > 284 || e.scrollWidth > e.clientWidth));
    }
    v.style.width = ""; newTab("import");
    assert(!wide.length, wide.length + " panels are too wide");
  });

  check("The main menu opens each screen and leaves the editor and results cleanly", () => {
    const d = deck("Nav", 3), tap = v => $(`#main-nav [data-go="${v}"]`).click();
    const only = v => views.every(n => $("#view-" + n).classList.contains("hidden") === (n !== v));
    openCards(d);
    for (const v of ["stats", "shop", "settings", "library"]) {
      tap(v);
      assert(only(v), v + " did not open alone");
      assert($("#main-nav [aria-current]").dataset.go === v, v + " is not marked as current");
      assert(!editDeck, "editor still open behind " + v);
    }
    startDrill(d, "every");
    tap("shop");
    assert(S && only("drill"), "the menu interrupted a drill");
    pick(); endDrill();
    assert(only("summary"), "results missing");
    tap("library");
    assert(!S && only("library"), "results not cleared");
  });
  check("Settings holds the goal, retention, sync, backup and reset; the sync pill opens Sync", () => {
    deck("Set", 2);
    go("settings"); settingsTab("study");
    $('#seg-goal [data-v="50"]').click(); $('#seg-ret [data-v="0.95"]').click();
    assert(P.goal === 50 && P.retention === 0.95, "study settings not saved");
    assert($('#seg-goal [data-v="50"]').getAttribute("aria-pressed") === "true", "goal not shown as picked");
    for (const [tab, id] of [["study", "seg-goal"], ["study", "seg-ret"], ["sync", "sync-panel"], ["backup", "bk-save"], ["backup", "st-store"], ["reset", "reset-panel"]]) {
      settingsTab(tab);
      assert($("#" + id).offsetParent, `#${id} is not visible under ${tab}`);
    }
    go("library"); $("#store-pill").click();
    assert($("#sync-panel").offsetParent, "the sync pill did not open Sync");
  });
  check("Every shop tab sits in one group and each group remembers its tab", () => {
    const prev = shopTab;
    try {
      const ids = SHOP_TABS.map(t => t[0]);
      assert(new Set(ids).size === ids.length && ids.every(id => SHOP_NOTES[id]), "a tab is repeated or has no note");
      shopTab = "music"; renderShop();
      const groups = () => [...$("#shop-groups").children];
      assert(groups()[2].getAttribute("aria-pressed") === "true", "Music is not under Style");
      groups()[0].click(); groups()[2].click();
      assert(shopTab === "music", "Style forgot its tab");
      shopTab = "upgrades"; renderShop();
      assert($("#shop-body").children.length === UPGRADES.length, "Upgrades should list only upgrades");
    } finally { shopTab = prev; }
  });

  // Bosses
  const studied = (name, count, seen = count) => { const d = deck(name, count); d.cards.forEach((c, i) => { if (i < seen) { c.seen = true; c.due = Date.now() + 5 * DAY; c.stab = 5; } }); return d; };
  const stage = d => worldNodes(deckList()).flatMap(stageBosses).find(b => b.key === d.id);
  check("A boss sleeps until enough of its deck is studied", () => {
    const d = studied("Boss", 40, 9);
    let b = stage(d);
    assert(!b.ready && !b.tier && b.need === 10, "awake too early");
    startBoss(b); assert(!S, "a sleeping boss could be fought");
    d.cards[9].seen = true; b = stage(d);
    assert(b.ready && b.tier === 1, "10 studied cards did not wake it");
    P.bosses[d.id] = 1; b = stage(d);
    assert(!b.ready && b.need === 20 && b.tier === 1, "Silver should need half the deck, with a Bronze rematch open");
    P.bosses[d.id] = 2; d.cards.forEach((c, i) => c.seen = i < 39); assert(!stage(d).ready, "Gold needs every card");
    d.cards[39].seen = true; assert(stage(d).ready && stage(d).tier === 3, "Gold never opens");
    assert(!stage(studied("Tiny", 4)).exists, "a 4-card deck has a boss");
  });
  check("Winning a boss fight pays the medal once and leaves review dates alone", () => {
    const d = studied("Boss", 12), before = JSON.stringify(d.cards.map(c => [c.due, c.stab, c.box, c.right]));
    P.challenges = { wager: true }; P.coins = 1000;
    startBoss(stage(d));
    assert(S.boss && S.practice && !S.wager && !$("#d-boss").classList.contains("hidden"), "fight did not start cleanly");
    assert(S.queue.length === 12 && S.bossHp === 100, "wrong cards or health");
    let n = 0; while (S.bossHp > 0 && n++ < 30) { pick(); nextCard(); }
    assert(!$("#view-summary").classList.contains("hidden") && n <= 10, "the fight did not end at 0 HP");
    assert(P.bosses[d.id] === 1 && P.tokens === 1 && P.stats.bossWins === 1, "medal or token missing");
    assert(!$("#s-reward").classList.contains("hidden") && $("#s-reward").textContent.includes("Bronze"), "reward not shown");
    assert(before === JSON.stringify(d.cards.map(c => [c.due, c.stab, c.box, c.right])), "a fight moved review dates");
    P.bosses[d.id] = 3;
    startBoss(stage(d)); n = 0; while (S.bossHp > 0 && n++ < 40) { pick(); nextCard(); }
    assert($("#s-reward").classList.contains("hidden"), "a rematch paid again");
  });
  check("Three misses lose a boss fight, and Undo gives back the heart and the damage", () => {
    const d = studied("Boss", 12);
    startBoss(stage(d));
    pick(); const hp = S.bossHp; assert(hp < 100, "no damage"); nextCard();
    $("#btn-undo").click(); assert(S.bossHp === 100 && S.answered === 0, "undo kept the damage");
    pick(false); assert(livesLeft() === 2 && S.bossHp === 100, "a miss should cost one heart and do no damage");
    nextCard(); $("#btn-undo").click(); assert(livesLeft() === 3, "undo kept the lost heart");
    pick(); nextCard(); sayIdk(); nextCard(); pick(false); nextCard(); pick(false);
    assert($("#btn-next").textContent.includes("results"), "Next does not lead to the results");
    nextCard();
    assert(!$("#view-summary").classList.contains("hidden") && $("#s-title").textContent === "Out of hearts", "fight went on without hearts");
    assert(!P.bosses[d.id] && !P.stats.bossWins, "a lost fight gave a medal");
    $("#btn-replay").click(); assert(S.boss && S.bossHp === 100 && livesLeft() === 3, "rematch did not start fresh");
  });
  check("A fight loops its cards, and quiet mode and suspended cards stay out", () => {
    const d = studied("Boss", 10); d.cards[0].suspended = true; d.cards.push({ ...d.cards[1], id: uid("c"), listen: true, say: "x", snd: ["x"] });
    P.bosses[d.id] = 2; P.quiet = true;
    startBoss(stage(d));
    assert(!S.queue.includes(d.cards[0].id) && !S.queue.some(id => !quietOk(cardById(id))), "a card that should be hidden is in the fight");
    S.bossHp = S.bossMax = 1e6;
    for (let i = 0; i < 25; i++) { pick(); nextCard(); }
    assert(S && S.round > 1 && !$("#view-drill").classList.contains("hidden"), "the fight ran out of cards");
  });
  check("Boss medals merge across devices, even with an app that has no bosses yet", () => {
    const p = (bosses, extra = {}) => { const x = { ...defaultProfile(), ...extra }; if (bosses) x.bosses = bosses; else delete x.bosses; return x; };
    const m = (l, r, b) => JSON.stringify(mergeProfile(l, r, b).bosses);
    assert(m(p({ a: 1 }), p({ a: 2, b: 1 }), p({})) === '{"a":2,"b":1}', "two devices did not combine");
    assert(m(p({ a: 2 }), p(null), p({ a: 2 })) === '{"a":2}', "an older app wiped the medals");
    assert(m(p(null), p({ a: 2 }), p(null)) === '{"a":2}', "medals did not reach a freshly updated device");
    assert(m(p({}), p({ a: 2 }), p({ a: 2 })) === "{}", "a reset came undone");
    loadProfileData({ coins: 5, ksMig: true }); assert(P.coins === 5 && totalMedals() === 0, "an old profile did not load");
    P.bosses = { a: 3, b: 3, c: 3, d: 1 }; assert(exclOk("medals:10") && !exclOk("medals:25"), "medal rewards");
  });
  check("Renaming a parent deck keeps its boss medal", () => {
    const at = name => P.bosses[medalKey(worldKey(name))];
    studied("A", 6); P.bosses = { [medalKey("w:Test")]: 2 };
    renameStack(decksUnder(parent()), ["Test"], "Exam");
    assert(at("Exam") === 2 && !at("Test"), "medal left behind");
    assert(worldBoss(parent()).won === 2 && !JSON.stringify(P.bosses).includes("Exam"), "medals are saved under the deck's name");
    loadProfileData({ bosses: { "w:Old name": 2, d1: 1 }, ksMig: true, musicV2: true });
    assert(at("Old name") === 2 && P.bosses.d1 === 1 && Object.keys(P.bosses).length === 2, "medals saved by name were lost: " + JSON.stringify(P.bosses));
  });
  check("Play shows today's goal, the next boss and worlds, and a drill returns where it started", () => {
    const a = studied("A", 12), b = deck("B", 8); flash("Solo", [["1", "one"], ["2", "two"]]);
    P.goal = 30; P.today = { day: dayKey(), count: 12 };
    go("play");
    assert($("#play-goal").textContent.includes("18 cards to go"), "goal: " + $("#play-goal").textContent);
    assert($("#worlds").children.length === 2, "one world per parent or single deck");
    assert(/^Face /.test($("#boss-go").textContent) && $("#next-boss").textContent.includes("Guards A"), "ready boss not offered: " + $("#next-boss").textContent);
    $("#play-scope").value = "tree:Solo"; $("#play-scope").dispatchEvent(new Event("change"));
    assert($("#quick-survival").textContent === "2", "Cards from did not narrow Quick Play");
    $("#play-scope").value = "all"; $("#play-scope").dispatchEvent(new Event("change"));
    [...$("#worlds").children].find(w => w.textContent.includes("Test")).click();
    assert(!$("#view-world").classList.contains("hidden") && $("#world-stages").children.length === 2, "world did not open");
    startBoss(stage(a)); pick(); endDrill();
    assert($("#btn-back").textContent === "Back to Test", "results forgot the world"); $("#btn-back").click();
    assert(!$("#view-world").classList.contains("hidden"), "did not go back to the world");
    go("play"); $("#quick-start").click(); endDrill();
    assert(!$("#view-play").classList.contains("hidden"), "leaving a drill did not return to Play");
    go("library"); startDrill(b, "every"); endDrill();
    assert(!$("#view-library").classList.contains("hidden"), "leaving a drill did not return to Decks");
  });
  check("The drill menu holds the card tools and closes with Escape without ending the drill", () => {
    startDrill(deck("Menu", 3), "every");
    $("#btn-dmenu").click(); assert($("#d-suspend").offsetParent && $("#btn-timer").offsetParent, "menu is empty");
    key("Escape"); assert(S && $("#d-menu").classList.contains("hidden"), "Escape ended the drill or left the menu open");
    $("#btn-dmenu").click(); $("#d-flag").click();
    assert($("#d-menu").classList.contains("hidden") && !$("#d-flag-bar").classList.contains("hidden"), "flag colors did not open");
    $("#btn-pause").click(); assert($("#btn-pause").getAttribute("aria-label") === "Resume" && $("#btn-pause svg"), "pause button lost its icon");
  });

  check("Card text stays readable on a deck's own white label in a dark theme", () => {
    const theme = document.documentElement.dataset.theme;
    try {
      document.documentElement.dataset.theme = "dark";
      const d = deck("Paint", 2);
      Object.assign(d.cards[0], { html: '<p><span style="background:#fff"><b>word</b> <i style="color:#c00">red</i></span></p>' });
      startDrill(d, "every");
      const [b, i] = [$("#d-q b"), $("#d-q i")].map(e => getComputedStyle(e).color);
      assert(b === "rgb(22, 32, 42)" && i === "rgb(204, 0, 0)", "colors: " + b + ", " + i);
    } finally { if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; }
  });

  // ---------- Studying: new cards asked twice, better wrong answers, the order of Due Now, memory hooks ----------
  const answerCard = (right = true) => { // answers whatever kind of question is up
    if (S.think && !S.revealed) $("#btn-think").click();
    if (S.flip) { revealAnswer(); gradeFlip(right ? 3 : 1); return; }
    if (S.typing) { S.typedResult = right; answer(null); return; }
    pick(right);
  };
  check("A new card you get right comes back once, from memory, and keeps its review date", () => {
    P.askTwice = true;
    const d = deck("Twice", 9); startDrill(d, "every");
    const first = S.card; pick();
    const due = first.due, reps = first.reps;
    assert(S.once.has(first.id) && !S.done.has(first.id) && S.queue.indexOf(first.id, 1) === 7, "not queued again after 6 cards");
    assert(/coming back in a few cards/.test($("#d-flash").textContent), $("#d-flash").textContent);
    for (let i = 0; i < 6; i++) { nextCard(); assert(S.card !== first, "came back too soon"); pick(); }
    nextCard();
    assert(S.card === first && S.think && $("#d-choices").classList.contains("hidden"), "not asked from memory");
    assert(/from memory/.test($("#d-flash").textContent), $("#d-flash").textContent);
    answerCard();
    assert(first.due === due && first.reps === reps && S.done.has(first.id) && !S.once.has(first.id), "the second answer moved the review date");
    assert(S.queue.filter(id => id === first.id).length === 2, "asked a third time");
  });
  check("Missing a new card the second time sends it back to learning, and undo restores the first answer", () => {
    P.askTwice = true;
    const d = deck("Slip", 4); startDrill(d, "every");
    const first = S.card; pick();
    const after = JSON.stringify(first);
    while (true) { nextCard(); if (S.card === first) break; pick(); }
    answerCard(false);
    assert(S.missed.has(first.id) && !S.once.has(first.id) && first.lapses === 1, "the miss did not count");
    undoLast();
    assert(JSON.stringify(first) === after && S.once.has(first.id) && !S.missed.has(first.id) && S.card === first, "undo lost the first answer");
  });
  check("Asking twice stops for the last cards, seen cards, hands-free and when it's off", () => {
    P.askTwice = true;
    let d = deck("Two", 2); startDrill(d, "every"); pick();
    assert(!S.once.size, "asked again with one card left");
    d = deck("Seen", 5); d.cards.forEach(c => { c.seen = true; c.stab = 5; c.last = Date.now() - 6 * DAY; c.due = Date.now() - DAY; });
    startDrill(d, "every"); pick(); assert(!S.once.size, "asked a review twice");
    P.askTwice = false; startDrill(deck("Off", 5), "every"); pick(); assert(!S.once.size, "asked again while off");
  });
  check("Wrong choices look like the answer, answer similar questions and never mean the same", () => {
    const d = flash("Ports", [["What port does SSH use?", "22"], ["What port does HTTPS use?", "443"], ["What port does DNS use?", "53"], ["What port does Telnet use?", "23"],
      ["Which cable is used in a star topology?", "Twisted pair cable"], ["What does a router do?", "It forwards packets between networks"], ["Who owns an IP range?", "The registry that assigned it"]]);
    for (let i = 0; i < 6; i++) assert(flashChoices(d, d.cards[0]).slice().sort().join() === "22,23,443,53", "choices: " + flashChoices(d, d.cards[0]));
    const s = flash("Verbs", [["ver", "to see, to watch"], ["mirar", "to watch, to look at"], ["comer", "to eat"], ["beber", "to drink"], ["correr", "to run"], ["la mesa", "the table"]]);
    for (let i = 0; i < 6; i++) { const c = flashChoices(s, s.cards[0]); assert(!c.includes("to watch, to look at") && !c.includes("the table") && c.length === 4, "verbs: " + c.join(" | ")); }
    const same = flash("Same", [["Does DNS use TCP or UDP?", "TCP and UDP"], ["Does SIP use TCP or UDP?", "UDP/TCP"], ["Does SSH use TCP or UDP?", "TCP"], ["Does DHCP use TCP or UDP?", "UDP"], ["What layer is TCP?", "Transport"]]);
    assert(flashChoices(same, same.cards[0]).slice().sort().join() === "TCP,TCP and UDP,Transport,UDP", "same answer offered twice: " + flashChoices(same, same.cards[0]));
  });
  check("Wrong choices are never another wording of the answer, or a list with the answer in it", () => {
    const step4 = "Establish a plan of action to resolve the problem and identify potential effects", said = "Step 4 — Establish a plan of action and identify potential effects.";
    const d = flash("Method", [["What is step 4?", step4], ["You need a change after hours. Which step?", said], ["What is step 1?", "Identify the problem"], ["A user calls. What first?", "Identify the problem — question the user, check what changed"],
      ["List the steps", "1. Identify the problem · 2. Establish a theory of probable cause · 3. Test the theory · 4. " + step4 + " · 5. Implement the solution"], ["What is step 2?", "Establish a theory of probable cause"],
      ["What is step 5?", "Implement the solution"], ["What is step 6?", "Verify full system functionality"], ["What is step 7?", "Document findings"]]);
    const [four, scene, one, calls, all, two] = d.cards, never = (c, ...bad) => { for (let i = 0; i < 20; i++) { const got = flashChoices(d, c); assert(got.length >= 3 && !bad.some(b => got.includes(b.a)), c.q + " offered " + got.join(" | ")); } };
    never(four, scene, all); never(scene, four, all); never(one, calls, all); never(calls, one, all); never(all, four, one, two, scene);
    four.mix = [{ id: scene.id, left: 2, at: 1, n: 1 }]; startDrill(d, "ids", [four.id]);
    assert(!S.card.choices.includes(said) && !mixPlan([d]).ids.length, "a mix-up saved before still brings it back");
    const differ = [["I want to eat", "I want to eat fish"], ["you", "you (plural)"], ["How are you? (formal)", "How are you? (informal)"], ["TCP", "TCP and UDP"], ["Translates domain names to IP addresses", "Translates IP addresses to domain names"],
      ["Step 3 — Test it", "Step 4 — Test it"], ["The router will forward the broadcast packet", "The router will not forward the broadcast packet"], ["On the last syllable. No written accent is needed.", "On the second-to-last syllable. No written accent is needed."], ["2001:db8:0:1::1", "2001:db8::1:0:0:1"]];
    for (const [a, b] of differ) assert(!sameAnswer({ q: "", a }, { q: "", a: b }), "taken for the same answer: " + a + " / " + b);
  });
  check("Anki: numbered steps on their own lines are one answer, not just step 1", () => {
    const m = { name: "B", cloze: false, fields: ["Front", "Back"], tmpls: [{ q: "{{Front}}", a: "{{FrontSide}}<hr id=answer>{{Back}}" }] }, card = b => cardFromTemplate(m, 1, ["List them", b], 0)[0];
    const c = card("1. Identify<br>2. Test<br>3. Fix<br>A tip");
    assert(c.a === "1. Identify · 2. Test · 3. Fix" && c.explain === "A tip", c.a + " / " + c.explain);
    const nets = card("<code>10.1.1.0/27</code><br><code>10.1.1.32/27</code><br><code>10.1.1.64/27</code><br>Checked").a;
    assert(nets === "10.1.1.0/27 · 10.1.1.32/27 · 10.1.1.64/27" && pickMode(makeDeck({ title: "x", cards: [] }), freshFlash({ q: "q", a: nets })) === "flip", "subnet list: " + nets);
    assert(card("Network: 10.1.0.0<br>Broadcast: 10.1.0.255").a === "Network: 10.1.0.0", "joined lines that say different things");
    const d = flash("Steps", [["List them", c.a], ["a", "b"], ["c", "d"], ["e", "f"]]); d.answerModes = ["pick"]; startDrill(d, "every");
    assert(S.flip, "a whole list was offered next to one-line choices");
    assert(card("1. Only one<br>More").a === "1. Only one" && card("dog<br>a pet").a === "dog", "joined lines that aren't steps");
  });
  check("An answer you've confused before is always one of the choices", () => {
    const d = flash("Mixed up", [["red", "rojo"], ["blue", "azul"], ["green", "verde"], ["black", "negro"], ["white", "blanco"], ["table", "una mesa muy grande"]]);
    d.cards[0].mix = [{ id: d.cards[5].id, left: 2, at: 1 }];
    startDrill(d, "every");
    assert(S.card.choices.includes("una mesa muy grande") && S.card.choices.length === 4, S.card.choices.join());
    d.cards[0].mix[0].left = 0;
    assert(!drillChoices(d, d.cards[0]).includes("una mesa muy grande"), "kept offering a mix-up that was cleared");
  });
  check("Due Now starts with the reviews you're about to forget and mixes new cards in", () => {
    const now = Date.now(), d = deck("Order", 60); d.newPerDay = 30;
    d.cards.forEach((c, i) => { if (i < 40) Object.assign(c, { seen: true, stab: 10, diff: 5, reps: 2, last: now - (11 + i * 5) * DAY, due: now - DAY }); });
    const ids = dueMix(d, 25), at = ids.map(id => d.cards.findIndex(c => c.id === id));
    assert(ids.length === 25 && new Set(ids).size === 25, "wrong size " + ids.length);
    assert(at.filter(i => i >= 40).length === 5 && at[0] < 40, "new cards: " + at);
    assert(at.filter(i => i < 40).every(i => i < 20), "a long-forgotten review came before a fresh one: " + at);
    assert(dueMix(d, 500).length === 60, "a full session left cards out: " + dueMix(d, 500).length);
    assert(dueMix(d, 1).length === 1 && dueMix(deck("New", 3), 5).length === 1, "small sessions");
  });
  check("Memory strength counts what you'd still remember today", () => {
    const now = Date.now(), d = deck("Strength", 5);
    [[10, 0], [10, 10], [10, 30], [10, 4000]].forEach(([stab, ago], i) => Object.assign(d.cards[i], { seen: true, stab, diff: 5, last: now - ago * DAY, due: now }));
    const m = memoryNow([d], now);
    assert(m.total === 5 && m.seen === 4 && m.strong === 2 && m.fading === 1 && m.weak === 1, JSON.stringify(m));
    assert(Math.abs(recallNow(d.cards[1], now) - 0.9) < 0.001 && recallNow(d.cards[4], now) === 0, "recall at the due date should be 90%");
    d.cards[0].suspended = true; assert(memoryNow([d], now).total === 4, "suspended cards count");
  });
  check("Memory hooks: write one after a miss, use it as a hint, and it counts as Hard", () => {
    const d = flash("Hooks", [["gato", "cat"], ["perro", "dog"], ["pez", "fish"], ["pato", "duck"], ["vaca", "cow"], ["oso", "bear"]]); startDrill(d, "every");
    const c = S.card; pick(false);
    assert(!$("#d-hook").classList.contains("hidden") && $("#d-hook").textContent === "Add a memory hook", "no offer after a miss: " + $("#d-hook").textContent);
    $("#d-hook button").click(); $("#d-hook input").value = "  A gate   for the cat "; $("#d-hook form").requestSubmit();
    assert(c.hook === "A gate for the cat" && /Your hook: A gate for the cat/.test($("#d-hook").textContent), "hook not saved: " + c.hook);
    nextCard(); assert($("#btn-hook").classList.contains("hidden"), "hint offered on a card without a hook"); pick();
    assert($("#d-hook").classList.contains("hidden") || !$("#d-hook").textContent, "offered a hook after a right answer");
    S = null; startDrill(d, "every");
    assert(S.card === c && !$("#btn-hook").classList.contains("hidden"), "no hint button");
    key("j"); assert(S.assisted && /A gate for the cat/.test($("#d-flash").textContent) && $("#btn-hook").classList.contains("hidden"), "J did not show the hook");
    pick(); assert(S.undo.origGrade === 2, "a hinted answer should count as Hard, not " + S.undo.origGrade);
    S = null; startDrill(d, "every"); openDrillEditor(); const box = $("#d-editor").querySelector('[aria-label="Memory hook"]'); assert(box.value === "A gate for the cat", "editor misses the hook");
    updateCard(c, { q: c.q, a: c.a, explain: "New note" }); assert(c.hook === "A gate for the cat" && c.explain === "New note", "importing the deck again lost the hook");
    assert(!JSON.stringify(deckExportJson(d)).includes("A gate"), "a shared deck carries your own hooks");
    box.value = ""; [...$("#d-editor").querySelectorAll("button")].find(b => b.textContent === "Save card").click();
    assert(!("hook" in c), "an emptied hook stayed");
  });
  check("Memory hooks sync between devices and stay off in Ironman", () => {
    const base = deck("Sync", 2), a = JSON.parse(JSON.stringify(base)), b = JSON.parse(JSON.stringify(base));
    a.cards[0].hook = "from the phone"; a.cards[0].mod = Date.now(); b.cards[1].hook = "from the PC"; b.cards[1].mod = Date.now();
    const m = mergeDeck(a, b, makeSyncBase({ decks: [base] }).decks[base.id]).deck;
    assert(m.cards[0].hook === "from the phone" && m.cards[1].hook === "from the PC", JSON.stringify(m.cards.map(c => c.hook)));
    const d = deck("Iron", 3); d.cards[0].hook = "no peeking"; P.challenges.ironman = true;
    startDrill(d, "every"); assert($("#btn-hook").classList.contains("hidden"), "hint in Ironman");
    key("j"); assert(!S.assisted, "J worked in Ironman");
  });

  // ---------- Fights: tricks, payback, a monster's page, the tower, the book and a buddy ----------
  check("Each trick changes the fight, and only from Silver up", () => {
    const d = studied("Trick", 12); startBoss(stage(d));
    assert(S.trick === "" && !$("#d-boss .trick").textContent.trim(), "Bronze has a trick");
    const fight = trick => { startBoss(stage(d)); S.streak = 0; S.trick = trick; };
    fight("hide"); pick(); assert(S.bossHp === 95 || S.bossHp === 92, "thick hide: " + S.bossHp);
    nextCard(); pick(); nextCard(); const at = S.bossHp; pick(); assert(at - S.bossHp >= 10, "a 3 combo should get through thick hide");
    fight("regrow"); S.bossHp = 50; pick(false); assert(S.bossHp === 65, "regrowth: " + S.bossHp); nextCard(); S.bossHp = 95; pick(false); assert(S.bossHp === 100, "healed past full");
    fight("glass"); pick(false); assert(S.hearts === 1, "glass jaw should cost two hearts"); nextCard(); pick(); assert([85, 77].includes(S.bossHp), "glass jaw damage: " + S.bossHp);
    fight("nimble"); S.noTimer = false; S.dur = 1000; S.start = performance.now() - 700; pick(); assert(S.bossHp === 95, "quick feet: " + S.bossHp);
    P.bosses[d.id] = 1; assert(Object.keys(TRICKS).includes(trickOf(d.id)) && trickOf(d.id) === trickOf(d.id), "a monster's trick should stay the same");
    assert([...Array(40).keys()].every(i => trickOf("x" + i, false) !== "nimble"), "quick feet without a timer");
    startBoss(stage(d)); assert(S.boss.fight === 2 && S.trick, "Silver has no trick");
  });
  check("A missed card comes back in a fight and hits harder when you get it", () => {
    const d = studied("Payback", 12); startBoss(stage(d));
    const c = S.card; pick(false);
    assert(S.owed.has(c.id) && S.queue.indexOf(c.id, 1) === 5, "not back after 4 cards: " + S.queue.indexOf(c.id, 1));
    nextCard(); $("#btn-undo").click(); assert(!S.owed.size && S.hearts === 3 && S.queue.length === 12, "undo kept the debt");
    pick(false); for (let i = 0; i < 4; i++) { nextCard(); sayIdk(); S.hearts = 3; S.queue.splice(S.idx + 4, 1); }
    nextCard(); assert(S.card === c, "wrong card"); const hp = S.bossHp; S.streak = 0; S.start = performance.now() - 5000; S.dur = 8000; pick();
    assert(hp - S.bossHp === 20 && !S.owed.has(c.id) && /Payback/.test($("#d-boss").textContent), "payback hit for " + (hp - S.bossHp));
  });
  check("Gold fights hide the choices, and hands-free doesn't grade a fight", () => {
    const d = studied("Gold", 12); P.bosses[d.id] = 2; P.handsFree = true;
    startBoss(stage(d)); assert(S.boss.fight === 3 && S.think && !S.flip && $("#d-choices").classList.contains("hidden"), "choices are showing");
    key(" "); assert(!$("#d-choices").classList.contains("hidden"), "Space did not show them");
  });
  check("A buried card stays out for the rest of a fight", () => {
    const d = studied("Bury", 8); startBoss(stage(d)); S.bossHp = S.bossMax = 1e6;
    const c = S.card; buryCurrentCard();
    for (let i = 0; i < 20; i++) { assert(S.card !== c, "the buried card came back"); pick(); nextCard(); }
  });
  check("A monster's page shows what each medal needs, and a review from there comes back to it", () => {
    const d = studied("Page", 30, 12); d.cards.slice(0, 4).forEach(c => c.due = Date.now() - DAY); d.newPerDay = -1;
    go("play"); openBoss(stage(d));
    assert(!$("#view-boss").classList.contains("hidden") && $("#fight-go").textContent === "Fight for Bronze", "page did not open");
    assert([...document.querySelectorAll("#boss-tiers .state")].map(x => x.textContent).join() === "Ready,Study 3 more,Study 18 more", $("#boss-tiers").textContent);
    assert($("#boss-study").textContent === "Review 4 due first" && !$("#boss-buddy"), $("#boss-head").textContent);
    $("#boss-study").click(); assert(S && !S.practice, "review did not start"); pick(); endDrill();
    assert($("#btn-back").textContent === "Back to " + bossName(d.id), $("#btn-back").textContent); $("#btn-back").click();
    assert(!$("#view-boss").classList.contains("hidden"), "did not come back to the monster");
    $("#btn-boss-back").click(); assert(!$("#view-play").classList.contains("hidden"), "Back did not lead to Play");
    openWorld("Test"); $("#world-stages .acts .btn:last-child").click(); $("#btn-boss-back").click(); assert(!$("#view-world").classList.contains("hidden"), "Back did not lead to the world");
  });
  check("Silver and Gold stay reachable in a huge deck", () => {
    const d = studied("Huge", 2000, 0); assert(stage(d).needs.join() === "0,10,100,300", stage(d).needs.join());
    assert(worldBoss(parent()).needs.join() === "0,25,250,1000", worldBoss(parent()).needs.join());
  });
  const killFloor = () => { let n = 0; while (S.bossHp > 0 && n++ < 60) { if (S.locked) nextCard(); answerCard(); } if (!S.choosing) nextCard(); };
  check("The tower: floors, power-ups that add up, hearts that carry over, and pay for new floors only", () => {
    ["A", "B", "C", "D"].forEach(n => studied(n, 8)); go("play");
    const before = JSON.stringify([...decks.values()].flatMap(d => d.cards.map(c => [c.due, c.stab, c.right])));
    assert($("#tower-go") && $("#tower .stairs").children.length === 5, "tower is not open"); $("#tower-go").click();
    assert(S.tower.floor === 1 && S.practice && S.bossHp === floorHp(1) && S.hearts === 3, "floor 1 did not start");
    answerCard(false); assert(S.hearts === 2, "a miss is free");
    killFloor(); assert(S.choosing && !$("#d-boons").classList.contains("hidden") && document.querySelectorAll(".boon").length === 3, "no power-ups after floor 1");
    assert($("#btn-undo").disabled && P.stats.towerBest === 1 && S.tower.coins === 100, "floor 1 did not pay");
    const offer = S.tower.offer; nextCard(); assert(S.tower.offer === offer && S.choosing, "the offer changed");
    S.tower.offer = [BOONS.find(b => b.id === "claws"), BOONS.find(b => b.id === "heart"), BOONS.find(b => b.id === "guard")]; showBoons();
    key("2"); assert(S.tower.floor === 2 && S.hearts === 3 && !S.choosing && $("#d-boons").classList.contains("hidden"), "2 did not take the heart");
    takeBoon("claws"); takeBoon("guard"); S.streak = 0; S.trick = ""; S.start = performance.now() - 7000; S.dur = 8000;
    answerCard(false); assert(S.hearts === 3 && !S.guard, "iron skin did not save the heart"); nextCard();
    S.streak = 0; S.start = performance.now() - 7000; const hp = S.bossHp; answerCard(); assert(hp - S.bossHp === 14, "sharper claws: " + (hp - S.bossHp));
    for (let f = 2; f < 5; f++) { killFloor(); S.hearts = 3; S.tower.offer = [BOONS[0]]; pickBoon("claws"); }
    assert(S.tower.floor === 5 && S.boss.world, "floor 5 should be guarded by a world: " + S.boss.name);
    killFloor(); assert(S.hearts === 4, "a guardian should give a heart back");
    pickBoon("claws"); S.hearts = 1; S.guard = 0; S.trick = ""; answerCard(false); nextCard();
    assert(!$("#view-summary").classList.contains("hidden") && /New best: floor 5/.test($("#s-title").textContent), $("#s-title").textContent);
    assert(P.stats.towerBest === 5 && P.stats.floors === 5 && P.tokens >= 2, "record or tokens missing");
    assert(before === JSON.stringify([...decks.values()].flatMap(d => d.cards.map(c => [c.due, c.stab, c.right]))), "climbing moved review dates");
    $("#btn-replay").click(); killFloor(); assert(S.tower.coins === 0 && P.stats.towerBest === 5 && P.stats.floors === 6, "an old floor paid again");
    endDrill(); assert(!$("#view-summary").classList.contains("hidden") && !$("#view-drill").classList.contains("choosing"), "leaving between floors got stuck");
  });
  check("The tower opens at 25 studied cards, keeps its line-up all day and tops up small decks", () => {
    studied("A", 6); studied("B", 6); deck("C", 9); go("play"); assert(!$("#tower-go") && /12 of 25/.test($("#tower").textContent), $("#tower").textContent);
    startTower(); assert(!S, "a closed tower let you in");
    ["D", "E", "F"].forEach(n => studied(n, 6));
    const line = () => { const l = towerLine(bossRows()); return [1, 2, 3, 4, 5, 6].map(n => floorBoss(l, n).key).join(); };
    assert(line() === line(), "the line-up changes between looks");
    startTower(); assert(S.blitzPool.length >= Math.ceil(floorHp(1) / 10) && S.blitzPool.every(id => cardById(id).seen), "floor cards");
    S.boons.bite = 1; const c = S.card; S.owed.add(c.id); enterFloor(9);
    assert(S.blitzPool.length === Math.min(30, Math.ceil(floorHp(9) / 10)) && S.bossHp === Math.round(floorHp(9) * 0.9), "pool " + S.blitzPool.length);
    assert(S.queue.indexOf(c.id) === 2 && S.queue.filter(id => id === c.id).length === 1, "a card you owe did not follow you up");
  });
  check("A beaten monster can be your buddy: it joins drills, helps in the tower and syncs", () => {
    const d = studied("Pal", 30); P.bosses[d.id] = 2; studied("Pal 2", 10); openBoss(stage(d)); $("#boss-buddy").click();
    assert(P.buddy.key === d.id && $("#boss-buddy").getAttribute("aria-pressed") === "true", "not set");
    startDrill(d, "every"); assert(!$("#d-buddy").classList.contains("hidden") && $("#d-buddy svg"), "not on the card"); pick(); assert($("#d-buddy").classList.contains("cheer"), "did not cheer");
    const b = buddyBoon(d.id); startTower(); assert((b.id === "guard" ? S.guard : S.boons[b.id]) === 2, "a Silver buddy should bring its boon twice");
    assert($("#d-buddy").classList.contains("hidden") && $("#d-boss .pal"), "not in the ring");
    const base = { ...defaultProfile() }, l = { ...defaultProfile(), buddy: { key: "a", color: "#fff" }, mod: 5 };
    assert(mergeProfile(l, { ...defaultProfile(), mod: 9 }, base).buddy.key === "a", "sync lost the buddy");
    openBoss(stage(d)); $("#boss-buddy").click(); assert(P.buddy === null, "can't send it home"); go("play"); assert(!$("#play-goal").textContent.includes("null"), "null on screen");
  });
  check("The monster book lists every monster and keeps sleeping ones as shapes", () => {
    const a = studied("A", 12); studied("B", 6, 0); P.bosses[a.id] = 1; go("play"); $("#btn-book").click();
    const mons = [...document.querySelectorAll("#book-list .mon")];
    assert(mons.length === 3 && /1 of 3 monsters beaten/.test($("#book-sum").textContent), $("#book-sum").textContent);
    assert(mons.filter(m => m.querySelector(".asleep")).length === 2 && mons.some(m => m.getAttribute("aria-label") === `${bossName(a.id)}, guards A, Bronze medal`), mons.map(m => m.getAttribute("aria-label")).join(" | "));
    mons.find(m => /guards A,/.test(m.getAttribute("aria-label"))).click(); $("#btn-boss-back").click(); assert(!$("#view-book").classList.contains("hidden"), "Back did not lead to the book");
  });
  check("Fight contracts are only for people who fight, and the day's list never changes midway", () => {
    const list = () => contractsToday().map(c => c.key).join(), all = [...CT_KINDS, ...CT_ARENA].map(k => k.id);
    delete P.ct; const plain = list(); P.stats.bossWins = 3; assert(list() === plain && !P.ct.arena, "today's contracts changed after a win");
    delete P.ct; list(); assert(P.ct.arena && contractsToday().every(c => all.includes(c.kind)), "fight contracts never join");
    const m = mergeProfile({ ...defaultProfile(), ct: { ...P.ct } }, { ...defaultProfile(), ct: { ...P.ct } }, defaultProfile()); assert(m.ct.arena, "sync changed today's contracts");
    P.ct.reroll = 0; const c = contractsToday()[0]; ctBump(c.kind, c.goal, c.kind === "combo"); assert(P.ct.done.includes(c.key), "contract did not finish");
  });
  check("Typing in the deck search doesn't redraw the Play screen until you go back to it", () => {
    studied("A", 12); go("play"); const first = $("#worlds").firstChild; go("library"); renderLibrary(); assert($("#worlds").firstChild === first, "Play was redrawn out of sight");
    studied("B", 12); renderLibrary(); go("play"); assert($("#worlds").firstChild !== first && /12|24/.test($("#worlds").innerHTML), "Play is out of date");
  });
  check("Next and the grades stay on screen, however long the back of a card is", () => {
    const inView = q => { const r = $(q).getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1; };
    const long = "<p>A line of the back.</p>".repeat(150), d = studied("L", 4); d.cards.forEach(c => { c.due = 0; c.ahtml = long; });
    P.autoNext = false; startDrill(d, "every");
    assert($("#d-dock").dataset.state === "ask" && !inView("#btn-next"), "Next shows before you answer");
    pick(false); assert($("#d-dock").dataset.state === "bad" && document.documentElement.scrollHeight > innerHeight * 2, "the card isn't long enough to test: " + document.documentElement.scrollHeight);
    assert(inView("#btn-next") && inView("#d-answer"), "Next or the right answer is off the screen after a miss");
    scrollTo(0, 900); $("#btn-next").click(); assert(scrollY === 0, "the next card started scrolled down");
    const f = flash("F", [["a", "1"], ["b", "2"], ["c", "3"], ["e", "4"]]); f.answerModes = ["flip"]; f.cards.forEach(c => { c.ahtml = long; });
    startDrill(f, "every"); revealAnswer(); scrollTo(0, 0);
    assert($("#d-dock").dataset.state === "grade" && [...$("#d-grades").children].length === 4 && inView("#d-grades"), "the grades are off the screen");
    startDrill(studied("P", 4), "every"); pick(true); assert($("#d-feedback").classList.contains("bare"), "a card with nothing on its back still opened a panel");
  });
  check("After an answer the page slides up to show what's new, and keeps the question in sight", () => {
    const dock = () => $("#d-dock").getBoundingClientRect().top, top = q => $(q).getBoundingClientRect().top, end = q => $(q).getBoundingClientRect().bottom;
    P.autoNext = false; P.firstLook = false; const d = studied("S", 6); d.answerModes = ["flip"]; startDrill(d, "every"); slideUp("auto"); assert(scrollY === 0, "it moved before you answered");
    // a back that fits once the bar and the rail are out of the way
    S.card.ahtml = "<div class='grow'>back</div>"; revealAnswer();
    for (let h = 20; end("#d-ahtml") < dock() + 30 && h < 4000; h += 10) $("#d-ahtml .grow").style.height = h + "px"; // in any window, until the buttons cover it
    assert(end("#d-ahtml") > dock(), "the back wasn't covered, so there's nothing to test"); slideUp("auto");
    assert(end("#d-ahtml") <= dock() + 1, `still ${Math.round(end("#d-ahtml") - dock())}px under the buttons`); assert(top("#d-q") >= 0, "the question went off the screen");
    const y = scrollY; slideUp("auto"); assert(y > 0 && scrollY === y, "it kept moving"); gradeFlip(3); assert(scrollY === 0, "the next card started scrolled down");
    // a question taller than the screen: the answer still shows
    S.card.html = `<div style="height:${innerHeight * 1.5}px">tall</div>`; S.card.ahtml = "<p>back</p>"; S.card.q = "tall"; S.idx = S.queue.indexOf(S.card.id); nextCard(); revealAnswer(); slideUp("auto");
    assert(top("#d-ahtml") < dock() - 10, `the back starts ${Math.round(top("#d-ahtml") - dock())}px under the buttons`);
  });
  check("Stats sums up memory by world: eight at a time, decks listed when you open one", () => {
    for (let i = 0; i < 10; i++) for (const part of ["One", "Two"]) { const d = studied("x", 2, part === "One" ? 2 : 0); d.title = `World ${i} \u203a ${part}`; }
    go("stats"); const rows = () => document.querySelectorAll("#st-decks .stw").length;
    assert(rows() === 8 && $("#st-more").textContent === "Show all 10 worlds", rows() + " rows, " + $("#st-more").textContent);
    $("#st-more").click(); assert(rows() === 10 && $("#st-more").textContent === "Show fewer", "the rest did not show"); $("#st-more").click();
    const first = $("#st-decks .stw"); assert(first.childElementCount === 1, "decks were drawn before the world was opened");
    first.querySelector("summary").click();
    assert(first.querySelectorAll(".stw-deck").length === 1 && first.textContent.includes("1 deck here not started yet"), first.textContent);
    decks.clear(); go("stats"); assert(!$("#st-empty").classList.contains("hidden") && $("#st-worlds").classList.contains("hidden"), "an empty library shows an empty chart");
  });
  check("Everything in the shop has its own picture", () => {
    for (const x of PETS) assert(PET_ART[x.id] && PET_ART[x.id].length % 7 === 0, "no picture for the pet " + x.id);
    for (const x of BOXES) assert(CHEST_INK[x.id], "no chest for the box " + x.id);
    for (const x of [...UPGRADES, ...OVERCLOCKS, ...CHALLENGES, ...STREAKS, ...ITEMS.filter(x => x.passive)]) assert(/^[0-9a-f]{16}$/.test(PIX[x.id]), "no icon for " + x.id);
    for (const [tab] of SHOP_TABS) { shopTab = tab; go("shop"); assert($("#shop-body").textContent && !/undefined|NaN|\[object/.test($("#view-shop").textContent), "the " + tab + " tab is broken"); }
  });
  check("A killstreak shows up on the combo rail, not over the question", () => {
    const d = studied("K", 8); d.cards.forEach(c => { c.due = 0; }); P.ks = ["uav", "care", "trophy"]; startDrill(d, "every");
    for (let i = 0; i < 3; i++) { if (S.locked) nextCard(); pick(true); }
    const ks = $("#ks"); assert(ks.classList.contains("show") && ks.textContent.includes("UAV"), "no callout: " + ks.textContent);
    assert(ks.offsetTop + ks.offsetHeight <= $("#d-q").getBoundingClientRect().top + 2, `it covers the question: ${ks.offsetTop + ks.offsetHeight} > ${$("#d-q").getBoundingClientRect().top}`);
  });
  check("A power-up turning on doesn't move the question, and a buddy leaves the combo rail readable", () => {
    const d = studied("P", 8), top = q => $(q).getBoundingClientRect().top; P.buddy = { key: "x", color: "#7b4bd6" }; startDrill(d, "every");
    const was = top("#d-choices"); S.shield = S.second = S.pendUav = true; S.doubleLeft = 5; renderPowers();
    assert($("#d-powers").children.length === 4 && $("#d-powers").offsetHeight > 0, "no chips"); assert(top("#d-choices") === was, `the answers moved by ${top("#d-choices") - was}px`);
    const text = $("#d-railnext").getBoundingClientRect(); assert(top("#d-buddy") >= text.bottom, `the buddy covers ${text.bottom - top("#d-buddy")}px of "${$("#d-railnext").textContent}"`);
  });
  check("A card that draws its own box fills the question card, and plain cards keep their margins", () => {
    const d = flash("Boxes", [["Boxed", "1"], ["Plain", "2"], ["c", "3"], ["e", "4"]]), wide = () => { const q = $("#d-q .card > *").getBoundingClientRect(), c = $("#view-drill .qcard").getBoundingClientRect(); return [q.width / c.width, q.top - c.top]; };
    d.cards.forEach(c => { c.html = `<div class="${c.q === "Boxed" ? "wrap" : "bare"}">${c.q}</div>`; c.nt = "77"; });
    d.ankiCss = { 77: ".anki.nt-77 .wrap { background: #fff; border-top: 6px solid red; box-shadow: 0 6px 24px rgba(0,0,0,.1); padding: 14px 14px 90px; max-width: 700px; margin: 0 auto; }" };
    P.firstLook = false; startDrill(d, "ids", [d.cards[0].id, d.cards[1].id]); const [w, top] = wide();
    assert(w > .98 && top <= 3, `the box is ${Math.round(w * 100)}% wide, ${top}px from the top`); assert($("#d-q .wrap").offsetHeight < 90, "the empty space under it stayed");
    pick(); nextCard(); const [w2, top2] = wide(); assert(w2 < .97 && top2 > 10, "a plain card lost its margins");
  });
  check("In a dark theme a white card turns dark with readable words, and a deck's own night colors stay", () => {
    const root = document.documentElement, was = root.dataset.theme, d = flash("Night", [["Day", "1"], ["Own", "2"], ["c", "3"], ["e", "4"]]);
    const lum = c => c.match(/[\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
    const css = (s, k) => getComputedStyle($("#d-q " + s))[k], ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
    d.cards.forEach(c => { c.nt = c.q === "Own" ? "79" : "78"; c.html = `<div class="w"><b>${c.q}</b> <i>chip</i></div>`; });
    d.ankiCss = { 78: ".anki.nt-78 .w { background: #fff; color: #222; padding: 20px; } .anki.nt-78 i { background: #eef; }", 79: ".anki.nt-79 .w { background: #fff; } .anki.nt-79 .card.nightMode .w { background: rgb(32, 32, 32); color: rgb(120, 120, 120); }" };
    P.firstLook = false; const go2 = theme => { root.dataset.theme = theme; startDrill(d, "ids", [d.cards[0].id, d.cards[1].id]); };
    try {
      go2("light"); assert(css(".w", "backgroundColor") === "rgb(255, 255, 255)" && css("b", "color") === "rgb(34, 34, 34)", "a light theme changed the card");
      go2("dark"); assert(lum(css(".w", "backgroundColor")) < .18, "still a white card: " + css(".w", "backgroundColor")); assert(ratio(css("b", "color"), css(".w", "backgroundColor")) >= 4.5, "its words are too dark: " + css("b", "color"));
      assert(ratio(css("i", "color"), css("i", "backgroundColor")) >= 4.5, "the words on its light label can't be read");
      pick(); nextCard(); assert(css(".w", "backgroundColor") === "rgb(32, 32, 32)" && css("b", "color") === "rgb(120, 120, 120)", "the deck's own night colors changed");
    } finally { if (was === undefined) delete root.dataset.theme; else root.dataset.theme = was; }
  });
  check("Cards keep their web links and nothing else a link can do, and @ suspends like in Anki", () => {
    const box = el("div"); box.innerHTML = safeHtml('<a href="https://example.com/a" onclick="x()">Dictionary</a><a href="javascript:x()">Bad</a><a name="n">Plain</a>');
    const [a, ...more] = box.querySelectorAll("a"); assert(a && !more.length && a.href === "https://example.com/a" && a.target === "_blank" && /noopener/.test(a.rel) && !a.hasAttribute("onclick") && box.textContent === "DictionaryBadPlain", box.innerHTML);
    const d = deck("At", 4); startDrill(d, "every"); const c = S.card; key("@"); assert(c.suspended || c.susp, "@ did not suspend the card");
  });
  check("A monster flashes when it's hit, then gets its own color back", () => {
    const d = studied("Flash", 12); startBoss(bossInfo(d.id, d.title, [d])); const fill = () => getComputedStyle($("#d-boss .sp-body")).fill, own = fill();
    pick(); assert($("#d-boss").classList.contains("hit"), "no hit"); document.getAnimations().forEach(a => { if (a.effect.getComputedTiming().endTime < Infinity) a.finish(); });
    assert(fill() === own && own !== "rgb(255, 255, 255)", `it stays ${fill()}, not ${own}`);
  });
  check("After a miss on a listening card you can hear the one you picked, instead of reading its label", () => {
    const d = flash("Ear", [["A1", "hora"], ["A1", "cama"], ["A1", "mesa"], ["A1", "casa"]]); d.cards.forEach(c => { c.snd = ["asset:" + c.a]; }); d.answerModes = ["pick"]; P.firstLook = false;
    const miss = () => { startDrill(d, "every"); if (S.think) showChoices(); pick(false); return $("#d-mix"); };
    let mix = miss(); assert(!mix.classList.contains("hidden") && !/A1/.test(mix.textContent) && mix.querySelector("button"), mix.outerHTML);
    d.cards.forEach(c => { delete c.snd; }); mix = miss(); assert(mix.classList.contains("hidden"), "it names a label: " + mix.textContent);
  });
  check("A sealed card starts as tall as the last one, so the answers don't jump", () => {
    frameTall.q9 = 240; const f = scriptFrame("<p>x</p>", "9", null, "q"); assert(f.style.height === "240px" && f.getAttribute("sandbox") === "allow-scripts", f.outerHTML); delete frameTall.q9;
    assert(!scriptFrame("<p>x</p>", "9", null, "q").style.height, "it guessed a height");
  });
  check("Hands-free and auto-next count down on the button they're about to press", () => {
    const d = studied("H", 6), on = s => $(s).classList.contains("counting"); d.cards.forEach(c => { c.due = 0; });
    P.handsFree = true; startDrill(d, "every"); assert(on("#btn-reveal") && !on("#btn-next"), "Show answer has no countdown");
    revealAnswer(); assert(on("#d-grades .g3") && !on("#btn-reveal"), "Good has no countdown"); clearHf(); assert(!on("#d-grades .g3"), "the countdown outlives its timer");
    P.handsFree = false; P.autoNext = true; startDrill(d, "every"); pick(false); assert(on("#btn-next"), "Next has no countdown after a miss");
    $("#btn-stay").click(); assert(!on("#btn-next"), "Stay did not stop the countdown"); P.autoNext = false;
  });
  check("A first look shows the whole answer, and a covered part of a picture is uncovered in place", () => {
    const f = flash("Look", [["What is osmosis?", "Water moving through a membrane toward the side with more dissolved in it"], ["b", "2"], ["c", "3"], ["e", "4"]]);
    P.firstLook = true; startDrill(f, "every"); assert(S.looking, "no first look");
    const box = $("#d-feedback").getBoundingClientRect(), text = $("#d-full").getBoundingClientRect(); assert(text.height > 20 && text.bottom <= box.bottom + 1 && text.width > box.width * .8, `the answer is squeezed: ${Math.round(text.width)} of ${Math.round(box.width)} wide`);
    P.firstLook = false; const io = makeDeck({ title: "IO", cards: [] }); io.cards = buildIoCards({ q: "Name it", img: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", masks: [{ l: .1, t: .1, w: .2, h: .2, label: "One" }, { l: .5, t: .5, w: .2, h: .2, label: "Two" }] }); decks.set(io.id, io);
    startDrill(io, "every"); assert(document.querySelectorAll("#view-drill .io").length === 1 && $("#d-q .io .on") && !$("#d-q .io .shown"), "the picture isn't masked");
    revealAnswer(); assert(document.querySelectorAll("#view-drill .io").length === 1 && $("#d-q .io .shown") && !$("#d-q .io .on"), "the picture shows twice, or stays covered");
  });
  check("Claim all takes every finished trophy once, and unclaimed ones come first", () => {
    P.lifetime = 5000; P.stats.bestCombo = 60; P.level = 12; shopTab = "trophies"; go("shop");
    const ready = trophyList().filter(trophyReady), coins = P.coins, owed = ready.reduce((n, t) => n + t.reward, 0);
    assert(ready.length > 1 && $("#claim-all"), "nothing to claim: " + ready.length);
    assert($("#shop-body .trophy .btn"), "the first trophies can't be claimed");
    $("#claim-all").click();
    assert(P.coins >= coins + owed && new Set(P.claimed).size === P.claimed.length && !trophyList().some(trophyReady) && !$("#claim-all"), "claim all missed or repeated one");
  });
  check("The deck editor opens on its cards, or on the add form when there are none", () => {
    const d = deck("E", 3); openCards(d);
    assert(!$("#ed-add-box").open && !$("#ed-set-box").open && $("#ed-heading").textContent === "E", "the forms are in the way");
    const more = () => document.querySelector('#c-list [aria-label="More for this card"]');
    assert(!$("#c-list .crow-tools"), "every card shows all its buttons"); more().click();
    assert(document.querySelectorAll("#c-list .crow-tools").length === 1 && more().getAttribute("aria-expanded") === "true", "More did not open"); more().click(); assert(!$("#c-list .crow-tools"), "More did not close");
    $("#c-search").value = "E1"; $("#c-search").dispatchEvent(new Event("input")); assert($("#c-shown").textContent === "1 card shown", $("#c-shown").textContent);
    $("#btn-blank-main").click(); assert($("#ed-add-box").open && $("#ed-set-box").open && editDeck.title === "New deck", "a new deck hides its form");
    newBlankDeck("Named", "mine"); assert($("#ed-add-box").open && !$("#ed-set-box").open, "a named deck asks for its name again"); decks.delete(editDeck.id);
  });
  check("Settings switches save, and dropping a file on the import page picks it", () => {
    P.firstLook = true; P.askTwice = false; go("settings"); settingsTab("study");
    assert($("#set-look").checked && !$("#set-twice").checked, "switches don't match the settings");
    $("#set-look").click(); $("#set-twice").click(); assert(P.firstLook === false && P.askTwice === true, "a switch did not save");
    show("new"); const dt = new DataTransfer(); dt.items.add(new File(["a :: b"], "words.txt", { type: "text/plain" }));
    const zone = $('#view-new [data-pane="import"] .drop'); zone.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt })); assert(zone.classList.contains("over"), "no sign that it can be dropped");
    zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    assert(!zone.classList.contains("over") && impFiles.length === 1 && $("#imp-files").textContent.includes("words.txt"), "the dropped file was not picked");
    $("#imp-files .btn").click(); assert(!impFiles.length && $("#imp-files").classList.contains("hidden"), "Clear did not clear it");
  });
  // An Anki card whose template came out empty: its fields still name a word, but nothing shows on the front.
  const EMPTY_FRONT = '<div class="anki nt-1"><div class="card">\n\n</div></div>';
  const blankCard = (q = "adorno", more = {}) => ({ ...freshFlash({ q, a: "sobre la mesa" }), html: EMPTY_FRONT, raw: { q: EMPTY_FRONT, a: "<p>sobre la mesa</p><script>1</scr" + "ipt>" }, ...more });
  check("Only cards that show nothing on the front count as having no question", () => {
    const front = (html, more) => blankFront({ q: "word", a: "x", html, ...more });
    for (const h of [EMPTY_FRONT, "<div>&nbsp;<br></div>", "<!-- note --><p>\u200b</p>", "<style>.a{color:red}</style><div></div>"]) assert(front(h), "not seen as blank: " + h);
    assert(blankFront(blankCard()) && blankFront({ q: "word", a: "x", raw: { q: "", a: "<b>x</b>" } }) && blankFront({ q: " ", a: "x" }), "a blank card was missed");
    for (const h of ["<b>word</b>", "<div>0</div>", '<img src="asset:a">', "<div>[sound:a.mp3]</div>", "<svg></svg>", "<div id=x></div><script>x.textContent=1</scr" + "ipt>", '<div style="background:url(asset:a)"></div>']) assert(!front(h), "wrongly blank: " + h);
    for (const m of [{ snd: ["a"] }, { img: "a" }, { vid: ["a"] }, { listen: true }, { io: { n: 1, shapes: [] } }]) assert(!front(EMPTY_FRONT, m), "wrongly blank with " + Object.keys(m));
    assert(!blankFront({ q: "word", a: "x" }) && !blankFront({ q: "pick", choices: ["a", "b"], answer: 0 }), "a plain card counts as blank");
  });
  check("No drill or count includes a card with no question", () => {
    const d = studied("Blank", 12), b = blankCard("adorno", { seen: true, due: 1, stab: 5, flag: 1, lastFail: Date.now() }); d.cards.unshift(b);
    assert(!dueCards(d).includes(b) && !overdueCards().some(x => x.card === b), "it is due");
    assert(memoryNow([d]).total === 12 && !quickAvailable(b, Date.now()), "it is counted");
    for (const k of CUSTOM_PICKS) assert(!customIds(d, 50, k[0]).includes(b.id), "custom quiz: " + k[0]);
    for (const k of ["missed", "flagged"]) assert(!customPool(k).cards.includes(b), "custom study: " + k);
    for (const [which, ids, pick] of [["every"], ["all"], ["cram", null, "all"], ["custom", d.cards.map(c => c.id)]]) {
      startDrill(d, which, ids, pick); assert(S.queue.length === 12 && !S.queue.includes(b.id), which + " asks it");
    }
    startBoss(stage(d)); assert(!S.queue.includes(b.id), "a boss asks it");
  });
  check("A blank card doesn't take the turn of the good card from its note", () => {
    const d = flash("Note", [["adorno", "decoration"]]); d.cards[0].guid = "g"; d.cards.unshift(blankCard("adorno", { guid: "g", seen: true, due: 1 }));
    assert(dueCards(d).map(c => c.id).join() === d.cards[1].id, "the good card was held back");
  });
  check("Decks lists the skipped cards, and writing a question puts one back", () => {
    const d = flash("Skips", [["gato", "cat"]]); renderLibrary();
    assert($("#no-question").classList.contains("hidden"), "listed with nothing skipped");
    const b = blankCard(); d.cards.push(b); renderLibrary();
    assert(!$("#no-question").classList.contains("hidden") && /1 card /.test($("#no-question summary").textContent), "not announced: " + $("#no-question").textContent);
    assert($("#no-question-list").children.length === 1 && $("#no-question-list").textContent.includes("sobre la mesa"), "not listed");
    [...$("#no-question-list").querySelectorAll("button")].find(x => x.textContent === "Edit").click();
    const q = $("#c-list textarea"); assert(q && q.value === "", "the editor hides that the front is empty");
    q.value = "adorno vs ornamento"; [...$("#c-list").querySelectorAll("button")].find(x => x.textContent === "Save card").click();
    assert(!blankFront(b) && b.q === "adorno vs ornamento" && !b.html && !b.raw && b.ahtml !== undefined, "still blank after writing a question");
    renderLibrary(); assert($("#no-question").classList.contains("hidden") && dueCards(d).includes(b), "still skipped");
  });
  check("Suspending a skipped card takes it off the list", () => {
    const d = flash("Skips", [["gato", "cat"]]), b = blankCard(); d.cards.push(b); renderLibrary();
    [...$("#no-question-list").querySelectorAll("button")].find(x => x.textContent === "Suspend").click();
    assert(b.suspended && $("#no-question").classList.contains("hidden"), "still listed");
  });
  check("An import says how many cards have no question", () => {
    const got = analyzeImportCards([{ q: "a", a: "1", guid: "1", ord: 0 }, { ...blankCard(), id: undefined, guid: "2", ord: 0 }], { isAnki: true, name: "Blank import" });
    renderImportPreview(got);
    assert(/1 card has no question/.test($("#imp-preview").textContent), "preview: " + $("#imp-preview").textContent);
    clearImportPreview();
  });
  check("Going back closes what's open, pauses a drill before ending it, and stops on Play", () => {
    const d = deck("Back", 12), at = v => !$("#view-" + v).classList.contains("hidden");
    assert(goUp() === false && at("play"), "Play isn't the last stop");
    for (const v of ["library", "stats", "shop", "settings"]) { go(v); assert(goUp() && at("play"), v + " doesn't go back to Play"); }
    go("library"); $("#btn-folders").click(); goUp();
    assert(at("library") && $("#folder-mgr").classList.contains("hidden"), "the folder list stayed open");
    openCards(d); assert(at("cards"), "the deck editor didn't open"); goUp(); assert(at("library"), "the deck editor doesn't go back to the decks");
    openWorld("Test"); openBoss(stage(d)); assert(at("boss"), "no monster page");
    goUp(); assert(at("world"), "a monster's page doesn't go back to its world");
    goUp(); assert(at("play"), "a world doesn't go back to Play");
    startDrill(d, "every");
    openVol(); goUp(); assert($("#vol-panel").classList.contains("hidden") && !S.paused, "the sound panel stayed open");
    $("#btn-dmenu").click(); goUp(); assert($("#d-menu").classList.contains("hidden") && !S.paused, "the menu stayed open");
    key("E", { shiftKey: true }); goUp(); assert(!S.editing && !S.paused, "the card editor stayed open");
    goUp(); assert(S.paused && at("drill"), "the first press didn't pause");
    $("#btn-resume").click(); goUp(); assert(S && S.paused, "after resuming, one press ended the drill");
    goUp(); assert(!S && at("play"), "the second press didn't end the drill");
    // A quick right answer has no Next button when cards move on by themselves, so going back must not stop that.
    P.autoNext = true; startDrill(d, "every"); pick(); const timer = S.autoTimer, stop = window.clearTimeout; let stopped = false;
    window.clearTimeout = id => { stopped = stopped || id === timer; stop(id); };
    try { goUp(); } finally { window.clearTimeout = stop; }
    assert(S && at("drill"), "one press ended a drill with an answer showing");
    assert(timer && !stopped, "going back left an answered card stuck");
    goUp(); assert(at("summary"), "no results after going back twice");
    goUp(); assert(at("play"), "the results don't go back");
  });
  // A deck of spoken sentences: the back leads with the answer, repeats the question, then draws its line. Its scripts need the whole back.
  const spoken = {
    name: "Say it", cloze: false, fields: ["Spanish", "English", "Audio", "File", "Pattern"],
    tmpls: [{ q: `<div>{{English}}</div>`, a: `<div id="pd" data-src="{{File}}"><b>{{Spanish}}</b><i>{{English}}</i><hr id="answer">{{Audio}}<p>{{Pattern}}</p></div><script>go()<\/script>` }]
  };
  check("Anki: an answer above the back's line is the answer, with the whole back kept", () => {
    const [c] = cardFromTemplate(spoken, 1, ["Todos los días tomo café.", "Every day I drink coffee.", "[sound:cafe.mp3]", "cafe.mp3", "Todos los días ___"], 0);
    assert(c.q === "Every day I drink coffee." && c.a === "Todos los días tomo café.", "wrong card: " + c.q + " / " + c.a);
    assert(c.explain === "Todos los días ___", "wrong explanation: " + c.explain);
    assert(/id="pd"/.test(c.raw.a) && /tomo café/.test(c.raw.a), "the back lost the part above its line");
    assert(c.asnd.join() === "cafe.mp3" && !c.flipOnly, "lost its sound, or became flip only");
  });
  check("Anki: an answer under the line stays the answer", () => {
    const m = a => ({ name: "W", cloze: false, fields: ["Word", "Reading", "Audio", "Meaning"], tmpls: [{ q: "{{Word}}", a }] }), v = ["犬", "いぬ", "[sound:inu.mp3]", "dog"];
    for (const a of ["{{FrontSide}}<hr id=answer>{{Meaning}}", "{{Reading}}<hr id=answer>{{Meaning}}", "{{Word}} {{Reading}}<hr id=answer>{{Audio}}{{Meaning}}", "{{Reading}} {{Word}}<hr id=answer>{{Meaning}}"]) {
      const [c] = cardFromTemplate(m(a), 1, v, 0); assert(c.a === "dog", a + " gave " + c.a);
    }
  });
  check("Anki: a back that starts by repeating the question in color answers with what comes after it", () => {
    const words = [["年", "nián", "year"], ["天", "tiān", "day"], ["号", "hào", "date"], ["分", "fēn", "minute"], ["月", "yuè", "month"]].map(([h, p, e]) => [h, p, e, `<span class="t2">${h}</span>`, "[sound:a.mp3]"]);
    const m = { name: "Word", cloze: false, fields: ["Hanzi", "Pinyin", "English", "HanziColored", "Audio"], notes: () => words, tmpls: [
      { q: "{{Hanzi}}", a: "{{HanziColored}}{{Pinyin}}{{English}}{{Audio}}" }, { q: "{{Audio}}", a: "{{HanziColored}}{{Pinyin}}{{English}}" }, { q: "{{English}}", a: "{{English}}<hr id=answer>{{HanziColored}}{{Pinyin}}" },
      { q: "{{Hanzi}}", a: "{{HanziColored}}{{Pinyin}}<hr id=answer>{{English}}" }] };
    const got = m.tmpls.map((t, i) => cardFromTemplate(m, 1, words[0], i)[0].a);
    assert(got.join("|") === "nián / year|年|年|year", "wrong answers: " + got.join("|"));
    assert(["year", "nián", "nián year"].every(x => typedMatches(x, got[0], ["tiān / day"])) && !typedMatches("day", got[0], ["tiān / day"]), "typing the meaning or the pinyin doesn't count");
  });
  check("Listening cards never offer a word that sounds the same", () => {
    const d = flash("Ear", [["People", "他"], ["People", "她"], ["People", "它"], ["People", "我"], ["People", "你"], ["People", "人"], ["People", "们"]]);
    ["tā · he", "tā · she", "tā · it", "wǒ · I", "nǐ · you", "rén · person", "men · plural"].forEach((e, i) => Object.assign(d.cards[i], { explain: e, snd: ["s" + i], nt: "1", ord: 1 }));
    const [he, she] = d.cards; he.mix = [{ id: she.id, left: 2, at: 1, n: 1 }];
    startDrill(d, "every");
    for (let i = 0; i < 20; i++) for (const got of [flashChoices(d, he), drillChoices(d, he)]) assert(got.length === 4 && got[0] === "他" && !got.includes("她") && !got.includes("它"), "offered " + got.join(" "));
    assert(soundTwins(d, d.cards[3]).size === 0 && soundTwins(d, { ...he, snd: null }).size === 0, "left out words that sound different, or on a card with no sound");
  });
  check("Anki: a word spelled the same in both languages keeps its answer", () => {
    const words = [["animal", "animal", "Note"], ["idea", "idea", "Note"], ["perro", "dog", "Note"], ["gato", "cat", "Note"], ["casa", "house", "Note"], ["mesa", "table", "Note"]];
    const m = { name: "W", cloze: false, fields: ["Spanish", "English", "Notes"], notes: () => words, tmpls: [{ q: "{{Spanish}}", a: "{{Spanish}}<hr>{{English}}{{Notes}}" }] };
    assert(cardFromTemplate(m, 1, words[0], 0)[0].a === "animal", "a real answer was taken for a repeat");
  });
  check("Anki: a scripted activity with nothing new on its back is graded by you, with no clock", () => {
    const steps = `<ol><li><b>Soy de aquí.</b><audio src="a.mp3"></audio></li></ol>`;
    const m = { name: "Drill", cloze: false, fields: ["Pattern", "Meaning", "Steps"], tmpls: [{ q: `<div id="pd">{{Pattern}}{{Meaning}}<div hidden>{{Steps}}</div></div><script>go()<\/script>`, a: `<div id="pd">{{Pattern}}<hr id="answer">{{Steps}}</div><script>go()<\/script>` }] };
    const [c] = cardFromTemplate(m, 1, ["Soy de ___", "I'm from ___", steps], 0);
    assert(c.flipOnly && c.q === "Soy de ___" && /id="pd"/.test(c.raw.a), "not a flip card with its whole back");
    const d = flash("Drill", [["x", "y"]]); d.seconds = 8; d.cards.unshift(freshFlash(c));
    startDrill(d, "every"); assert(S.flip && S.selfPaced && $("#d-secs").textContent === "\u221e" && S.card.q === c.q, "the clock runs on an activity you pace yourself");
    revealAnswer(); assert(!$("#d-q iframe") && $("#d-ahtml iframe"), "the drill keeps running behind its answer");
    gradeFlip(3); assert(!S.selfPaced && $("#d-secs").textContent !== "\u221e" && S.card.q === "x", "the clock stayed off for the next card");
    // Importing again over a card saved with the wrong answer mends it and keeps its progress.
    const old = freshFlash({ q: c.q, a: "wrong" }); Object.assign(old, { seen: true, reps: 4, stab: 9 }); updateCard(old, c);
    assert(old.a === c.a && old.flipOnly && old.raw && old.reps === 4 && old.stab === 9, "importing again didn't mend the card, or lost its progress");
  });
  check("Anki: sound and pictures a card's script plays are found and linked", () => {
    const h = `<audio src="a.mp3"></audio><div data-src='b &amp; c.mp3'></div><script>var x="a.mp3",y="gone.mp3",z="https://x.org/a.mp3"<\/script>`;
    const has = { "a.mp3": "0", "b & c.mp3": "1", "unused.mp3": "2" };
    assert(quotedFiles(h, has).join() === "a.mp3,b & c.mp3", "found " + quotedFiles(h, has));
    assert(linkQuoted(h, { "a.mp3": "id1", "b & c.mp3": "id2" }) === `<audio src="asset:id1"></audio><div data-src='asset:id2'></div><script>var x="asset:id1",y="gone.mp3",z="https://x.org/a.mp3"<\/script>`, "linked wrong: " + linkQuoted(h, { "a.mp3": "id1", "b & c.mp3": "id2" }));
  });
  check("Security: URLs, sprites, inline styles and Anki CSS reject XSS and CSS injection", () => {
    assert(safeHttpUrl("https://example.com/a?x=1") === "https://example.com/a?x=1" && safeHttpUrl("http://example.org") === "http://example.org/", "valid http(s) URL rejected");
    for (const bad of ["javascript:alert(1)", "data:text/html,<script>", "vbscript:x", "ftp://example.com", "not a url"]) {
      assert(safeHttpUrl(bad) === "", "unsafe URL allowed: " + bad);
    }
    const sp = spriteEl("boss", 'red" onload="alert(1)', "idle");
    assert(!sp.outerHTML.includes("onload") && !sp.outerHTML.includes("alert("), "sprite color injected markup: " + sp.outerHTML);
    const box = el("div");
    box.innerHTML = safeHtml('<img src="evil.png"><img src="https://example.com/ok.png"><div class="a" style="background:url(https://evil.test/x);color:red">a</div><div class="b" style="position:fixed;color:red">b</div>', true);
    const imgs = [...box.querySelectorAll("img")];
    assert(imgs.length === 1 && imgs[0].getAttribute("src") === "https://example.com/ok.png", "relative img not stripped in render mode: " + box.innerHTML);
    const aStyle = (box.querySelector(".a").getAttribute("style") || "").toLowerCase();
    const bStyle = (box.querySelector(".b").getAttribute("style") || "").toLowerCase();
    assert(!aStyle.includes("url(") && !bStyle.includes("fixed") && bStyle.includes("color"), "inline style leaked unsafe property: " + aStyle + " | " + bStyle);
    const scoped = scopeCss(":is(.a, .b) { color: red; } .bad1 { position: fixed; } .bad2 { background: image-set(url(https://evil.test/a) 1x); }", ".anki.nt-9");
    assert(scoped.includes(".anki.nt-9 :is(.a, .b)") && !/position\s*:\s*fixed/i.test(scoped) && !/image-set|evil\.test/i.test(scoped), "scopeCss broken: " + scoped);
    const cleaned = sanitizeStoredAnkiCss("@import url(https://evil.test/x); .bad { position: fixed; } .card { color: blue; }", "4");
    assert(!/@import|evil\.test|fixed/i.test(cleaned) && cleaned.includes(".anki.nt-4"), "sanitizeStoredAnkiCss leaked: " + cleaned);
  });
  check("Parsing: cleanCards remaps answers, flashChoices skips synonyms, cleanField/tplRefs/protobuf stay bounded, and answerOptions strips notes first", () => {
    const cleaned = cleanCards([{ q: "Pick one", choices: ["", "right", "wrong", ""], answer: 1 }]);
    assert(cleaned.length === 1 && cleaned[0].choices.join(",") === "right,wrong" && cleaned[0].answer === 0, "answer index not remapped: " + JSON.stringify(cleaned));
    const syn = flash("Syn", [["Q1", "big / large"], ["Q2", "large / huge"], ["Q3", "small"], ["Q4", "tiny"], ["Q5", "short"], ["Q6", "tall"]]);
    for (let i = 0; i < 20; i++) assert(!flashChoices(syn, syn.cards[0]).includes("large / huge"), "synonym offered as distractor");
    assert(cleanField("<script>bad()<\/script><style>.x{}</style>Hello&nbsp;world") === "Hello world", "cleanField kept script/style or nbsp");
    const t0 = performance.now();
    cleanField("<div>" + "a".repeat(20000));
    tplRefs("{{a" + ":".repeat(5000));
    assert(performance.now() - t0 < 500, "cleanField or tplRefs exhibited slow backtracking");
    const badProto = new Uint8Array([0x0a, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]);
    const entries = parseMediaEntries(badProto);
    assert(Array.isArray(entries) && entries.length <= 1, "malformed protobuf did not terminate cleanly: " + JSON.stringify(entries));
    const opts = answerOptions("cat (or feline)");
    assert(opts.length === 1 && opts[0] === "cat", "answerOptions split inside parens: " + opts.join("|"));
    assert(typedMatches("cat", "cat (or feline)", ["dog"]) === true && !typedMatches("feline", "cat (or feline)", ["dog"]), "typedMatches mishandled parenthetical note");
  });
  check("Economy guards cap Overclock, reject bad Monument donations, and keep levelInfo finite", () => {
    P = { ...defaultProfile(), prestige: 2, coins: 1e12, overclock: { token: 20 } };
    const beforeCoins = P.coins;
    buyOverclock("token");
    assert(overclockLvl("token") === 20 && P.coins === beforeCoins, "capped overclock still accepted purchases");
    P.coins = 5000;
    for (const bad of [NaN, -500, 0, Infinity]) donateMonument(bad);
    assert(P.coins === 5000 && monumentTier() === 0 && (!P.monument || !P.monument.donated), "invalid monument donation mutated state");
    const hi = levelInfo(Infinity), lo = levelInfo(-50);
    assert(Number.isFinite(hi.lvl) && Number.isFinite(hi.need) && lo.lvl === 1, "levelInfo non-finite: " + JSON.stringify([hi, lo]));
  });
  check("Drill engine: wager quit off-by-one, Ironman guards, Speed Demon timer, revealed Flip bury/suspend, untimed grading, and unmapped keys", () => {
    // 1) Wager off-by-one: quitting on the feedback screen of card 9/10 must lose the stake (still winnable).
    const w = deck("WOff", 10);
    P = { ...defaultProfile(), coins: 1000, firstLook: false, askTwice: false, autoNext: false, challenges: { wager: true } };
    ctState(); P.ct.done = contractsToday().map(c => c.key);
    startDrill(w, "every");
    for (let i = 0; i < 9; i++) { if (S.locked) nextCard(); pick(true); }
    assert(S.answered === 9 && S.idx === 9 && S.locked && S.wager === 150, "unexpected state at card 9");
    const coinsBeforeQuit = P.coins;
    endDrill();
    assert(P.coins === coinsBeforeQuit, "quitting a winnable 9/10 drill refunded the stake: " + P.coins + " vs " + coinsBeforeQuit);
    // 2) Ironman blocks iWasRight and hides #btn-right and #btn-guess; Speed Demon blocks toggleTimer; unmapped key doesn't throw.
    const d = deck("Iron", 6);
    P = { ...defaultProfile(), coins: 1000, firstLook: false, askTwice: false, autoNext: false, challenges: { ironman: true, speed: true } };
    startDrill(d, "every");
    assert(!S.noTimer, "Speed Demon did not enable timer");
    toggleTimer();
    assert(!S.noTimer, "toggleTimer turned off Speed Demon timer");
    key("z"); // previously threw ReferenceError on dead POWER_KEYS
    pick(false);
    assert($("#btn-right").classList.contains("hidden") && $("#btn-guess").classList.contains("hidden"), "Ironman exposed override or guess button");
    iWasRight();
    assert(S.right === 0, "Ironman allowed iWasRight()");
    // 3) Bury and Suspend on a revealed Flip card advance without repeating and clear S.owed.
    const f = flash("FlipBS", [["A", "1"], ["B", "2"], ["C", "3"], ["D", "4"]]);
    f.answerModes = ["flip"];
    P = { ...defaultProfile(), firstLook: false, askTwice: false, autoNext: false };
    startDrill(f, "every");
    const c0 = S.card; S.owed.add(c0.id); revealAnswer();
    assert(S.revealed && S.locked, "Flip card not revealed");
    buryCurrentCard();
    assert(c0.buriedUntil > Date.now() && !S.owed.has(c0.id) && S.card.id !== c0.id && !S.revealed, "bury on revealed Flip card did not advance cleanly");
    const c1 = S.card; revealAnswer();
    suspendCurrentCard();
    assert(c1.suspended && S.card.id !== c1.id && !S.revealed, "suspend on revealed Flip card did not advance cleanly");
    // 4) Untimed pick answered slowly still grades as Good (3), not Hard (2).
    const u = deck("Untimed", 4); u.seconds = 0;
    startDrill(u, "every");
    S.start = performance.now() - 25000;
    pick(true);
    assert(S.undo && S.undo.origGrade === 3, "untimed card downgraded to Hard: " + (S.undo && S.undo.origGrade));
  });
  check("Sync 3-way merge: clock-skew deletions, deck meta, focusLeft/leech, 2-pass guid:ord matching, and log0 rollover", () => {
    // 1) Clock-skew deletion + deck meta + focusLeft/leech
    const d0 = flash("SyncD", [["Q1", "A1"], ["Q2", "A2"]]);
    d0.cards[0].focusLeft = 2; d0.cards[0].mod = 5000; d0.cards[1].mod = 5000;
    const baseSnap = { madeAt: 1000, decks: [serialize(d0)], profile: defaultProfile() }; // base.madeAt behind card.mod (clock skew)
    const base = makeSyncBase(baseSnap);
    const localD = cloneJson(serialize(d0));
    localD.cards[0].focusLeft = 1; localD.cards[0].leech = true;
    const remoteD = cloneJson(serialize(d0));
    remoteD.ttsLang = "es-MX"; remoteD.hideSentence = true;
    remoteD.cards.splice(1, 1); // remote deleted Q2
    const m = mergeDeck(localD, remoteD, base.decks[d0.id]).deck;
    assert(m.cards.length === 1 && m.cards[0].q === "Q1", "clock-skewed remote deletion failed: " + m.cards.length);
    assert(m.cards[0].focusLeft === 1 && m.cards[0].leech === true, "focusLeft/leech lost in merge");
    assert(m.ttsLang === "es-MX" && m.hideSentence === true, "deck meta fields not 3-way merged");
    // 2) 2-pass exact-ID then guid:ord matching
    const dA = { id: "d2", title: "Match", created: 1, mod: 2, cards: [{ id: "id1", guid: "g1", ord: 0, q: "Local1", a: "A1" }] };
    const dB = { id: "d2", title: "Match", created: 1, mod: 3, cards: [{ id: "id2", guid: "g1", ord: 0, q: "RemoteG1", a: "A1" }, { id: "id1", guid: "g2", ord: 0, q: "RemoteId1", a: "A2", mod: 10 }] };
    const m2 = mergeDeck(dA, dB, null).deck;
    assert(m2.cards.some(c => c.id === "id1" && c.q === "RemoteId1") && m2.cards.some(c => c.id === "id2"), "exact ID match collided with guid:ord");
    // 3) log0 rollover when merged logs exceed LOG_MAX
    const mkLog = (startMin, n) => Array.from({ length: n }, (_, k) => (startMin + k * 1440) * 10 + 3);
    const baseC = { id: "cl", q: "Log", a: "A", seen: true, reps: 1, log: mkLog(9000, 1), stab: 3, diff: 5, last: 9000 * MIN, due: 100000 };
    const bCard = makeSyncBase({ madeAt: 1, decks: [{ id: "dl", title: "L", cards: [baseC] }], profile: {} }).decks.dl.cards.cl;
    const lc = { ...baseC, reps: 25, log: mkLog(10000, 25), stab: 10, diff: 5, last: (10000 + 24 * 1440) * MIN, due: 999999 };
    const rc = { ...baseC, reps: 25, log: mkLog(10000 + 25 * 1440, 25), stab: 20, diff: 4.5, last: (10000 + 49 * 1440) * MIN, due: 999999 };
    const mc = mergeCard(lc, rc, bCard);
    assert(mc.log.length === LOG_MAX && Array.isArray(mc.log0) && mc.log0.length === 3 && mc.log0[0] > 0 && Number.isFinite(mc.log0[0]) && Number.isFinite(mc.log0[1]), "log0 rollover missing or invalid: " + JSON.stringify(mc.log0));
  });
  check("Android: the app starts up fully, and hears a sign-in, coming back and the Back button", () => {
    initSync();
    assert(["appUrlOpen", "appStateChange", "backButton"].every(e => heard[e]), "only listens for " + Object.keys(heard));
    go("stats"); heard.backButton({ canGoBack: false });
    assert(!$("#view-play").classList.contains("hidden") && !left.length, "Back didn't go to Play");
    heard.backButton({ canGoBack: false }); assert(left.join() === "minimize", "Back on Play didn't put the app away");
  });
  check("Android: universal folder and file sync uses native SAF without OAuth", () => {
    assert(!!safSyncPlugin() && fsSupported(), "Android SAF SyncFile plugin not detected");
    const prev = JSON.parse(JSON.stringify(syncCfg));
    try {
      syncCfg.kind = "manual";
      renderSyncPanel();
      assert(!$("#sync-pick-dir").classList.contains("hidden"), "Choose sync folder hidden on Android SAF");
      assert(!$("#sync-new-file").classList.contains("hidden"), "New sync file hidden on Android SAF");
      assert(!$("#sync-pick-file").classList.contains("hidden"), "Use existing file hidden on Android SAF");
      const fp = makeSafFolderProvider({ kind: "saf-dir", uri: "content://tree/sync", name: "Syncthing" });
      const sp = makeSafSingleFileProvider({ kind: "saf-file", uri: "content://doc/sync.zip", name: "rapid-recall-sync.zip" });
      assert(fp.baseKey.startsWith("base:safdir:") && sp.baseKey.startsWith("base:saffile:") && sp.inlineZip === true, "SAF providers misconfigured");
    } finally {
      Object.assign(syncCfg, prev);
      renderSyncPanel();
    }
  });

  const report = document.createElement("pre");
  report.id = "test-result";
  report.textContent = passed + " passed, " + failures.length + " failed\n" + failures.join("\n");
  report.dataset.status = failures.length ? "failed" : "passed";
  document.body.replaceChildren(report);
  console.log(report.textContent);
}
