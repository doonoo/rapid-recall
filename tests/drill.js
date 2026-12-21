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
      quickMode = "due"; quickSize = 10; libFilter = "all";
      $("#deck-search").value = "";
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
    assert($("#quick-play").classList.contains("hidden"), "stale Quick Play controls");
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
          assert((buttons[0].offsetTop === buttons[3].offsetTop) === (width > 770), "wrong mode grid at " + width);
        }
      }
    } finally { frame.remove(); }
  });

  const report = document.createElement("pre");
  report.id = "test-result";
  report.textContent = passed + " passed, " + failures.length + " failed\n" + failures.join("\n");
  report.dataset.status = failures.length ? "failed" : "passed";
  document.body.replaceChildren(report);
  console.log(report.textContent);
}
