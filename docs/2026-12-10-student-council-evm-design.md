# Student Council Digital Voting Machine: Design

*2026-12-10. Status: approved by the council on 2026-12-11.*

## Intent and why

The college student council election currently uses paper ballots, and **counting them is slow**. We want to replace paper with an EVM-style setup that runs on ordinary phones, tablets or laptops, so results come out within minutes of polls closing. The system has to stay trustworthy enough that nobody asks for a recount.

**Scale:** about 300 student voters, 4 polling booths (around 75 voters each), and 4 posts on every ballot: President, Vice President, General Secretary, Treasurer.

## Goals

- Each voter casts one ballot covering all 4 posts, in a private booth, on a device that a polling officer controls.
- Each booth device works fully offline, the way a standalone EVM does.
- When polling closes, each booth shows its own tally. A counting laptop then combines the 4 booths into final results within minutes.
- Candidate agents can watch every step and trust what they see: the opening "zero" check, the sealing, the closing tally and the counting.

## Non-goals

- Online or remote voting, and voting from students' own phones.
- Checking voter identity or eligibility inside the app. That stays a human job at the booth, against a printed voter roll, as in real elections.
- Live turnout or results across booths while polling is open.
- Paper slips (VVPAT). They're left out of version 1 because the aim is to get rid of paper counting.

## Anti-goals (failure even if it "works")

- A vote can be linked back to a voter, whether by order, timestamp or any stored record.
- A cast vote can be changed or deleted, or votes can be added, without the officer's PIN and without it being obvious.
- Results can be seen on a booth device before the poll is formally closed.
- One unlock lets someone cast more than one ballot.
- A booth's votes are lost because of a page refresh, a closed tab or a dead battery.

## Constraints

- It must run on whatever devices the council can collect: Android or iPad tablets, phones, laptops, in any mix.
- No internet needed on polling day. The app may be loaded once beforehand while online.
- It must be simple enough for student volunteers to run after a 15-minute briefing.
- No server and no accounts.

## Approaches considered

1. **Independent offline booths, officer PIN, QR hand-off. CHOSEN.** Each booth stands alone. The officer unlocks one ballot at a time with a PIN. At close, each booth shows its tally plus a QR code, and a counting laptop scans the 4 codes and adds them up. Chosen because it has no single point of failure (one dead device doesn't stop the others), needs no network, and copies the EVM model that students already understand.
2. **Local network with an officer console.** A laptop hotspot acts as a central ballot box, and the officer's phone unlocks booths remotely. This gives live turnout and instant results, but if the hotspot or laptop fails, every booth stops, and it takes more setup. Not chosen.
3. **One-time voting codes.** Voters get a random code slip at the check-in desk. It adds logistics and the risk of codes being shared, for no benefit at 75 voters per booth. Dropped.
4. **Online voting.** This loses the controlled booth and depends on the network. Ruled out.

## The design

### Form

- **One self-contained web app** (a single HTML file with everything bundled, including the QR library) that works offline once it's loaded. It runs in any modern browser.
- **The same app serves as both a booth unit and the counting station.** You choose the role at setup.
- **Each booth device is locked to the app by the operating system:** iPad Guided Access, Android App Pinning, or browser kiosk mode on a laptop. Wi-Fi and mobile data are turned off. Locking procedures go in a one-page officer guide.

### Booth device lifecycle

```
SETUP → MOCK POLL → SEALED (zero shown) → POLLING → CLOSED (tally + QR)
```

1. **Setup** (done before polling day or that morning)
   - Enter or import the election config: election name, the 4 posts, candidates per post (name, plus an optional photo or symbol), and the booth number (1–4).
   - The officer sets two PINs: an **unlock PIN** to open one ballot, and a **close PIN** to end the poll. They must be different.
   - The device shows a one-time **recovery code** once. The officer writes it on a slip, seals it in an envelope labelled with the booth number, and hands it to the returning officer. The recovery code works in place of the close PIN, and it is opened only in front of agents if the close PIN is lost.
   - Every booth uses the same config file, so all 4 show identical ballots. The counting laptop checks a short config ID so that mismatched booths are rejected.
2. **Mock poll.** Like an EVM mock poll, a few test votes are cast in front of candidate agents, and the tally is shown to prove the device counts correctly. The officer then clears it (with the close PIN), and the device shows **all zeros** to the agents.
3. **Sealed / ready.** On sealing, the device generates a random **session code** (e.g. `K7-42Q`) and displays "Booth N · Session K7-42Q · 0 votes cast · Ready." Agents write the session code down. From this point, clearing or reconfiguring is impossible until the poll is closed. The session code stays visible on the idle screen all day.
4. **Polling.** This repeats for each voter:
   - Idle screen: "Booth N: Please wait for the officer." It shows the number of ballots cast so far, but no tallies.
   - The officer verifies the voter against the paper roll and enters the **unlock PIN**. PIN entry should be quick, such as a 4–6 digit keypad that hides the digits.
   - The voter steps through **one screen per post** (President → VP → Gen Sec → Treasurer), with large tap targets and the candidate's name and photo.
   - A **review screen** lists all 4 choices. The voter can go back to change any of them, then taps **Cast vote**.
   - The device saves the vote, shows "Your vote has been recorded" for about 3 seconds, and returns to the locked idle screen.
   - The officer can cancel an unlocked ballot that hasn't been cast (for example, if a voter walks away) by entering the PIN. Nothing gets counted.
   - If the unlock PIN may have been seen, the officer can **change the unlock PIN** during polling by entering the close PIN. Changing it never touches the counts.
5. **Closed.** The officer enters the **close PIN** and confirms. The device then shows:
   - Total ballots cast, and per-candidate counts for each post.
   - The **session code**, so agents can check it against the code they noted at sealing.
   - A **QR code** holding the config ID, booth number, unit number, session code, ballots cast and every count, plus a checksum so a misread scan is detected.
   - A plain-number fallback so totals can be typed into the counting station by hand if scanning fails.
   - Once closed, the poll can't be reopened.

### Storage and the secret ballot

- Store **only running counters**: one counter per candidate per post, plus total ballots cast. **No individual ballot records, no timestamps, no order.** This is the simplest way to guarantee that nothing links a vote to a voter.
- Counters live in the browser's persistent storage and survive refreshes, tab closes and power loss. Each cast updates all 4 posts' counters and the ballot count as **one atomic step**, so a crash can never record half a ballot.
- Consistency rule: for every post, the sum of its counts equals the ballots cast. The app checks this on load and at close, and shows a clear error if it fails.

### Tamper evidence and PIN recovery (decided)

- **Threat level:** we're protecting against a student with brief access to a booth device, not a skilled attacker. The protection comes from three things together: the OS lock, agents watching, and the **session code**. Wiping the app's data creates a new session code, which the zero-check record and the counting laptop then expose. A signed or chained history was considered and rejected as more than 300 voters need.
- **Known limit, accepted:** someone with developer tools access could edit the counters without changing the session code. The OS lock (kiosk, Guided Access, App Pinning) and physical supervision are what stop this. The officer guide must say that devices are never left unattended or unlocked.
- **Close PIN lost:** use the sealed recovery code (see Setup). **Unlock PIN leaked:** change it during polling with the close PIN.

### Counting station (laptop)

- Load the same config, choose the "Counting" role, and scan each booth's QR code with the webcam, or type in the totals by hand.
- Before counting, the officer types in the session code that agents recorded at sealing for each booth unit. A scan whose session code doesn't match is **flagged as a possible reset** and isn't added until the counting officer resolves it in front of agents.
- Reject a scan if the config ID doesn't match, the checksum fails, or that booth + unit has already been entered.
- Show each booth's numbers as they arrive. Once all 4 are in, show the **final result per post**: each candidate's votes, the winner highlighted, and **ties clearly flagged** rather than resolved.
- Allow printing or saving the results page, so the returning officer has a record to sign.

### Running the day (officer guide, 1 page)

- Install and load the app on each device; turn on the lock; switch off Wi-Fi and data; charge to 100% and keep chargers at every booth.
- Keep one **spare device**, set up but unsealed.
- Do the mock poll and zero check in front of agents.
- Place each booth so the voter's screen is private, and the officer can reach it to enter the PIN without seeing the voter's choices.
- At close: enter the close PIN, let agents photograph each booth's tally screen, then take all the devices to the counting laptop.

## Calls I made (correct any of these)

- **No NOTA ("None of the above"), ever.** It isn't in the ballot and isn't a config option. *(Decided by the council.)*
- **Selecting exactly one candidate per post is mandatory.** The "Next" button stays disabled until a candidate is picked, and "Cast vote" is enabled only when all 4 posts have a selection. *(Decided by the council.)*
- **Ties are only flagged.** How a tie gets resolved (re-poll, toss and so on) is left to your election rules.
- **No paper slip in v1.**
- **If a booth device dies mid-poll,** its stored votes survive as long as the device can be powered back on. If the device is physically broken, the votes on it are lost.
- **Spare device handling:** the spare stays configured but has no booth number assigned. When it replaces a failed unit, the officer assigns it a booth number and **runs a zero check in front of agents** before polling resumes. Each result is tagged **booth + unit number** (for example, "Booth 2, unit 1" and "Booth 2, unit 2"). The counting laptop accepts more than one unit per booth, shows them separately, and adds them up. Each extra unit needs the counting officer's confirmation. If the original device later powers back on, it is closed normally, and its votes are added as its own unit.
- **Delivery:** the app is hosted once on a free static https host (for example GitHub Pages) and installed as an offline web app on each device the day before. On polling day no network is needed. Opening it as a local file isn't supported, because iPads and many Android browsers don't reliably keep stored data that way.

## Left to the builder

- Framework and libraries (vanilla JS is fine), the QR encode/decode libraries, and the storage method (IndexedDB recommended).
- Exact visual styling, within: large tap targets, high contrast, readable on a 6" phone.
- The config file format and how it's loaded onto devices (file picker, pasted text or a QR code).
- The checksum or hash method for the QR payload.
- Testing approach. At minimum, a full dry run with 4 devices and scripted votes before election day.

## Addendum (2026-12-14): Create election screen

Approved by the user on 2026-12-14. Hand-writing JSON is the wrong job for a student returning officer, so the app gets a form that builds the election file.

- **Entry:** a third choice on the first screen, "Create election", next to "Booth unit" and "Counting station". It is remembered across reloads like the other roles; "Back to start" leaves it.
- **Form:** election name and number of booths (default 4, 1 to 20). Posts start as President, Vice President, General Secretary, Treasurer; they can be renamed, added, removed and reordered. Under each post: add candidates (name, optional photo from gallery or camera), reorder and remove them.
- **Photos:** shrunk on the device to at most 240 px and saved as an embedded JPEG, so the file stays small and the app still makes no network requests.
- **Ids are generated, never shown:** post `p1`, `p2` …; candidate `p1c1` … in ballot order. Short ids keep the result QR small.
- **Checks shown live:** blank election name, booths out of range, no posts, blank or repeated post title, a post with no candidates, blank or repeated candidate name within a post. Save stays disabled until there are none. The built file also passes `parseConfig`, so the form can never produce a file the booths refuse.
- **Preview ballot:** the real voter screens with a "PREVIEW: nothing is recorded" banner.
- **Save:** downloads `<election-name>.json`, then shows the Config ID large, with "Download again", "Copy file text" and, where the device supports it, "Share" (for sending by WhatsApp, email and so on).
- **Draft:** kept on the device (key `draft`) after every change, so a reload loses nothing. "Open a saved file" loads an existing election file back into the form for edits; "Start over" clears the form after a confirm.
- **Unchanged:** booths and the counting laptop still load the file as before. The JSON format and README documentation stay for technical readers.

## Addendum (2026-12-14): Changes from the full-day simulation

A scripted run of the whole day (create the file on a phone, 4 booths, 300 voters, a spare device, a lockout, a lost close PIN, camera scanning and one typed result; `npm run simulate`) matched every count to the votes cast. It also found these, now changed:

- **Bugs fixed:** the 5th wrong PIN said "Try again" instead of showing the lock; a stray "null" appeared beside "Start a new count". Empty parts are now dropped everywhere through one `setChildren` helper.
- **Spare devices and "Final":** the laptop cannot know a spare exists until its result arrives, so with every booth in it said "Final" before a spare (Booth 4 unit 2) had been added. Now "every result in" only offers the officer a declaration ("Yes, every device is added: declare the final result"), made after checking the agents' sheets. Only a declared result says Final, marks winners and ties, and can be printed. Any later change (a new unit, a flag decision, a unit marked lost) makes it Provisional again.
- **Scan first:** for a scan, the officer types only the agents' session code; booth and unit come from the QR code. Typed entry still asks for booth and unit. The form clears after each result. Messages that need a decision are amber; news is green.
- **Loading the file:** picking the file loads it at once (pasting text still needs "Load election"). On the counting laptop the file box then folds into one line with "Change election file".
- **Booth screens:** the mock poll lists its 4 steps; the sealed and closed screens show the session code large, labelled for agents; the closed screen leads with the QR code for the counting table; the ballot says "Tap one name, then Next"; wrong PINs warn from the 3rd try and the lock counts down, then says "You can try again now."
