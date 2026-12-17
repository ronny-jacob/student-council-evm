# Dry-run checklist

Run this with 4 real booth devices and the counting laptop, a few days before the election. Use the same hosted address and election file as the real day.

## Before the run

- [ ] Write a tally sheet in advance: for each booth, the votes each candidate will get (for example 10 votes per booth).
- [ ] Create the election file in the app ("Create Election File"), preview the ballot, save it and note its Config ID. Send it to every device.
- [ ] Install the app on all 4 devices and the laptop from the hosted address, while online. On Android use **Chrome** (⋮ → Install app), not Brave or Firefox; on iPhone/iPad use Safari (Share → Add to Home Screen). Always open it from that icon.
- [ ] Android: Settings → Apps → Chrome → Battery → **Unrestricted** (Samsung: also add Chrome to "Never sleeping apps"). Turn the **media volume** up; on iPhones, the silent switch off.
- [ ] Open the app twice on each device, then switch on airplane mode for the whole run.
- [ ] Lock each device (Guided Access, App pinning or kiosk).
- [ ] With each device pinned, press the power button to turn the screen off, then on, three times: once on the welcome page, once on the booth's main screen, once in the middle of a ballot. Each time the same screen comes back. If it shows a blank page with the web address and an X at the top, the app was not installed from Chrome: reinstall it.

## Booths

- [ ] Each booth: load the election file, set both PINs, write the recovery code on paper, seal it in an envelope and give it to the returning officer.
- [ ] Mock poll and zero check on each booth, shown to a second person.
- [ ] Seal each booth with its booth and unit number. Note each session code.
- [ ] Cast the scripted votes exactly as on the tally sheet.
- [ ] Each cast vote gives one beep that the officer can hear from their seat. If not, turn the volume up (and, on an iPhone, the silent switch off).
- [ ] On each booth, leave the screen off for 2 minutes, turn it on and cast a vote: it still beeps.
- [ ] Reload the page in the middle of a ballot: the voter returns to a safe state and no vote is lost or doubled.
- [ ] Wrong PIN 5 times: a warning after the 3rd, then a 30 second countdown, then "You can try again now."

## Spare device and recovery

- [ ] Spare-device swap: assign the spare a booth, use the next unit number, run a zero check, cast a few votes.
- [ ] Close one booth using the recovery code instead of the close PIN: the returning officer opens the envelope in front of the others.
- [ ] Change the unlock PIN on one booth during polling.

## Close and count

- [ ] Close every booth. Photograph each tally screen.
- [ ] Counting laptop: load the same election file.
- [ ] Scan the QR codes of all 4 booths with the camera, typing only each session code from the session sheet first.
- [ ] Also enter one booth by typing the numbers and checksum.
- [ ] Spare unit: counting asks for confirmation and shows it separately.
- [ ] Missing unit: add the spare's unit 2 before the failed device's unit 1. Counting stays Provisional and lists unit 1 as missing. Then add unit 1 (do not mark it lost).
- [ ] With every booth in, the result stays Provisional and asks you to declare it. Declaring it turns it Final and shows Print.
- [ ] Final results match the tally sheet exactly.
- [ ] Print works: header with election name, Config ID and date; session codes; signature lines.

## After: reset every device

- [ ] Each booth (all closed): "Erase This Device", close PIN or recovery code, type ERASE. It returns to the welcome page.
- [ ] The spare (still in mock poll, or closed): erase it the same way.
- [ ] Counting laptop: "Start a New Count" and confirm. Booths Added shows "No results added yet" and the election file stays loaded.
- [ ] Check each booth shows the welcome page; tap "I'm Running the Real Election", choose "Booth Unit" and confirm the setup screen appears. Set up fresh for polling day (new PINs, new recovery envelopes).
- [ ] If any device showed the red integrity screen: after the INVALID numbers were photographed, clear the app's site data in the browser settings (steps in the officer guide) and set the device up again, online, from scratch.
- [ ] Destroy the dry-run recovery code envelopes.
- [ ] Note any problems and fix them before the real day.
