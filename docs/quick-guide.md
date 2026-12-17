# How our digital election works: the whole day on one page

**App:** https://ronny-jacob.github.io/student-council-evm/
**You need:** 4 phones or tablets (one per booth), 1 spare, 1 laptop for counting.

---

## Try it first

New to this? You do not need any setup.

1. Open the app link on your phone.
2. Tap **I Want to See How It Works**.
3. Follow the short notes on the screen. In about 3 minutes you vote, close a booth, count four booths, see the result declared and watch the app catch a tampered result.

Everything in the demo is practice. A banner says **DEMO – not a real vote**, and **Exit Demo** takes you back to the start. It never touches a real election.

---

## 1. A week before: make the ballot

*Returning officer*

1. Open the app, tap **I'm Running the Real Election**, then tap **Create Election File**.
2. Type the election name, then add the candidates under each post. A photo is optional.
3. Tap **Preview Ballot** and check every name.
4. Tap **Save Election File**. **Write down the code it shows** (the Config ID).
5. Send the file to every booth phone and the counting laptop, for example by WhatsApp (attach it as a Document) or email.

## 2. The day before: install and rehearse

1. On every device, open the app link **while online**. Open it twice. After that it works without internet.
2. Do a full practice run with a few test votes (see `dry-run-checklist.md`).
3. Afterwards, wipe each booth with **Erase This Device**, and the laptop with **Start a New Count**.

## 3. Polling morning: set up each booth

*Booth officer, with candidates' agents watching*

1. Tap **I'm Running the Real Election**, then tap **Booth Unit** and choose the election file. It loads at once. Check the code matches the one written down.
2. Set two PINs:
   - the **unlock PIN**, for letting each voter in;
   - the **close PIN**, for the officer only.
3. The app shows a **recovery code**. Write it on paper, seal it in an envelope and give it to the returning officer.
4. **Test it:** cast one practice vote, then tap **Show Mock Tally** to see it counted. Then tap **Reset Mock Votes**. Agents check that everything is back to zero.
5. Tap **Seal Booth and Start Real Poll** and choose the booth number. **Agents write down the session code** shown on screen.

## 4. Voting

1. The officer checks the student's name on the list, taps **Officer: Start a Vote** and enters the unlock PIN.
2. The student votes alone: one candidate for each post, then **Cast My Vote**.
3. The device beeps and "Your Vote Has Been Recorded" appears. Next voter. (Keep the volume up; on an iPhone, the silent switch off.)

The screen shows only how many people have voted, never who is winning.

## 5. Closing

1. The officer taps **Officer Menu**, enters the close PIN, taps **Close Poll**, then **Confirm**.
2. The booth shows its totals and a QR code. **Agents check the session code matches theirs and take a photo.**
3. Take the device to the counting table.

## 6. Counting

*Returning officer, with agents watching*

1. On the laptop, tap **I'm Running the Real Election**, then tap **Counting Station** and choose the same election file.
2. For each booth phone: type the session code the agents wrote down for it, then tap **Scan QR** and hold the phone up to the camera. The laptop reads the booth and unit from the QR code. If the camera won't work, tap **Type Numbers Instead**.
3. If the app flags something (an amber message), the officer and agents check together, then tap **Accept** or **Reject**.
4. When every booth is in, the officer checks the agents' sheets for any spare phone, then taps **Yes, Every Device is Added: Declare the Final Result**. The result now says **Final** and shows the winners.
5. Tap **Print Results**. The returning officer and agents sign it. **That signed page is the official result.**

---

## If something goes wrong

| Problem | What to do |
|---|---|
| A voter walks away mid-vote | The officer taps **Officer: Cancel Ballot**. Nothing is counted. |
| Wrong PIN typed 5 times | The screen counts down 30 seconds, then says you can try again. It warns you after the 3rd wrong try. |
| Officer forgets the close PIN | The returning officer opens that booth's recovery envelope in front of agents. |
| A booth phone dies | Set up the spare in front of agents. Choose the same booth number and **unit 2**. Both devices are counted. |
| The screen turns red | Stop using that booth. Call the returning officer. |
| The result shows a tie | The app does not break ties. The council decides under its own rules. |

More detail: `returning-officer-guide.md` (whole day), `officer-guide.md` (booth volunteers), `agents-briefing.md` (agents), `voter-card.md` (voters).
