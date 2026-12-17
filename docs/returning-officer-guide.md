# Returning officer guide

Purpose: the whole election, from preparation to the signed record. For: the returning officer.

Want to see the whole day first? Open the app link and tap "I Want to See How It Works": a 3-minute hands-on demo, with nothing real in it.

Booth volunteers use `docs/officer-guide.md`. Agents use `docs/agents-briefing.md`. Test everything with `docs/dry-run-checklist.md`.

## Weeks before

1. **Create the election file** in the app: tap "I'm Running the Real Election", choose "Create Election File", fill in the posts and candidates, preview the ballot and save. Step by step: `docs/election-file-guide.md`.
   - There is no "None of the above" option and none can be added. Voters must pick one candidate for every post.
   - Every booth and the counting laptop load **exactly the same file**. The screens show its "Config ID" (election file code). Write down the one shown when you save, and compare it on every device.
2. **Host the app** on an https web address. See "Deploy" in `README.md`. Do not update the app on polling day.
3. **Decide the PIN plan.** Each booth has an unlock PIN and a close PIN (4 to 6 digits, different from each other).
   - **Unlock PIN:** the booth volunteer uses it for every voter. The volunteer and you know it.
   - **Close PIN:** only you (or an officer you name) know it. Volunteers never do.
   - Write the plan on paper: which booth, who sets which PIN, who knows it. Use different PINs on each booth.
4. **Plan the spare device.** One extra device, installed but not sealed. You set its PINs and keep them.

## The day before

1. Install the app on every booth device, the spare and the counting laptop while online (steps in `docs/officer-guide.md`). Open it twice, then switch off Wi-Fi and data.
2. Run the dry run with the checklist.
3. Reset every device afterwards: on each booth choose "Erase This Device"; on the laptop choose "Start a New Count". Destroy the dry-run recovery envelopes.
4. Charge everything, including the spare and the laptop. Turn every booth device's volume up (on iPhones, the silent switch off): a saved vote beeps.

## Polling-day morning

1. Set up each booth with its volunteer: tap "I'm Running the Real Election", then "Booth Unit", load the election file, check the Config ID, set the PINs.
2. **Recovery code envelopes.** Each booth shows a recovery code once. The volunteer writes it down, seals it in an envelope and gives it to you. You hold all envelopes. Open one only in front of agents, if a close PIN is lost.
3. **Mock poll and zero check, in front of agents.** Cast a test vote, choose "Show Mock Tally", then "Reset Mock Votes". The screen says "All counts are zero" and the mock tally shows 0.
4. **Seal each booth:** "Seal Booth and Start Real Poll", booth number, unit number 1, close PIN. Ballots Cast must show 0.
5. **Session codes.** Each sealed booth shows a session code. Agents write it on their session sheet (`docs/agents-session-sheet.md`). You need it at counting.
6. **Brief the volunteers:** check the voter against the roll, enter the unlock PIN, never leave a device alone, keep Wi-Fi off, call you for anything on this list.

## During polling

- **Red screen** ("Stored counts are inconsistent"): stop that booth. Follow "If the screen turns red" in the officer guide: show the INVALID numbers to agents, then clear site data and set the booth up again with the next unit number.
- **Lockout:** after the 3rd wrong PIN the screen warns how many tries are left. Five wrong PINs lock the device for 30 seconds, even after a reload; the screen counts down and says when it can be used again. Wait. Do not keep guessing.
- **Dead device:** use the spare.
  1. Set up the spare if needed, then seal it with the failed booth's number and the **next unused unit number** (for example Booth 2, unit 2).
  2. Do the zero check in front of agents: Ballots Cast shows 0.
  3. Agents note the new session code.
  4. If the old device returns, close it normally. It counts as its own unit.
- **Lost close PIN:** open that booth's envelope in front of agents. The volunteer chooses "Use Recovery Code".
- **"Your vote could not be recorded":** that vote was not counted. Call you before the voter tries again.

## At close

1. At each booth: "Officer Menu", close PIN, "Close Poll", "Confirm". It cannot be reopened.
2. The "Poll Closed" screen shows the session code, ballots cast and the tally. **Agents photograph it** and check that the session code matches the one from sealing.
3. Bring every device to the counting table.

## Counting

1. On the counting laptop tap "I'm Running the Real Election", then choose "Counting Station", choose the same election file (it loads at once) and check the Config ID. The file box then folds into one line; "Change Election File" opens it again.
2. For each booth unit, in the "Add a Booth Result" form:
   - read the booth and unit number on the booth phone, and find that row on the agents' sheet;
   - type the **session code the agents recorded** for that unit (from their sheet, not from the device);
   - choose "Scan QR" and hold the booth phone up to the camera. The booth and unit come from the QR code. Or choose "Type Numbers Instead" and type the booth, unit, numbers and checksum.
   - Amber messages need a decision; green ones are news. The form clears after each result.
3. **Flags.** A flagged unit is not counted until you press "Accept" or "Reject", in front of agents.
   - **Session mismatch:** the booth's session code differs from the agents' record. The device may have been reset.
   - **Two devices, same unit number:** the app says they may have been sealed with the same unit. Resolve it in front of agents.
   - **Extra unit** (for example a spare): the app asks "Add as Extra Unit". Check it is real, then add it.
   - **Missing unit:** the app says the unit has no counted result. Wait for it, or choose "Mark Unit Lost (in Front of Agents)", then "Mark Lost". Its votes are not counted.
4. The result says "Provisional" while anything is missing or flagged. When every unit is in, check the agents' sheets: was any spare device sealed? If every device is added, choose "Yes, Every Device is Added: Declare the Final Result", then "Declare Final Result", in front of agents. Only then does it say "Final", show winners and offer printing. If anything is added afterwards, it goes back to "Provisional".
5. **Ties** are flagged with "TIE". The app does not decide them. Settle a tie under the council's own rules.
6. Choose "Print Results". Check the election name, Config ID, date and session codes. You and the agents sign the printed page.

## Afterwards

Keep the signed printed record and the agents' session sheets. Do not erase booths until the result is counted and signed. Then erase each device ("Erase This Device") and choose "Start a New Count" on the laptop.
