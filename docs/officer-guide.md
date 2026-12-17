# Officer guide: polling day

Purpose: how to run a booth on polling day. For: booth volunteers. Read it the day before.

New to the app? Open the link and tap "I Want to See How It Works" for a 3-minute practice run. It is safe: nothing in it is real.

## The rules that matter most

- **Never leave a device unattended or unlocked.** Hand it to another officer if you step away.
- **Turn off Wi-Fi and mobile data** before polling. The app works without a network.
- **The recovery code envelope stays with the returning officer.** It is opened only if a close PIN is lost.

## The day before: install and lock

1. Open the web address the returning officer gives you, online.
2. Choose "Add to Home Screen" (iPad/iPhone, in Safari) or "Install app" (Android: **use Chrome**, not Brave or Firefox, whose home-screen copies can go blank after the screen turns off). On Android, also set Settings → Apps → Chrome → Battery → Unrestricted, and turn the media volume up for the beep.
3. Open the installed app twice, then switch off Wi-Fi and data and check it still opens.
4. Lock the device to the app:
   - **iPad:** Settings, Accessibility, Guided Access. Turn it on, open the app, triple-click the side or Home button.
   - **Android:** Settings, Security, App pinning. Turn it on, then pin the app from Overview.
   - **Laptop:** start Chrome with `--kiosk` and the address.

## Setting up a booth device

1. Tap "I'm Running the Real Election", then choose "Booth Unit". Choose the election file: it loads at once. Check the Config ID.
2. Set an unlock PIN and a close PIN. Only the officer knows the close PIN.
3. The recovery code is shown once only. Write it down, tick the box, seal it in an envelope and hand it to the returning officer.
4. Do the mock poll. The screen lists the 4 steps: cast a test vote, choose "Show Mock Tally", then "Reset Mock Votes", then seal. The zero check is "All counts are zero" and the mock tally showing 0.
5. Choose "Seal Booth and Start Real Poll": enter the booth number and unit number (1 for the main device). If test votes are left, the app asks you to confirm they may be erased.
6. **Note the session code shown at sealing** (in the big box on screen). Show it to the returning officer, who writes it on the session sheet. It is needed at counting. Ballots Cast must show 0.

## During polling

1. Place the device so the voter's screen is private but you can reach it. Keep it on charge. Keep its volume up (on an iPhone, the silent switch off).
2. If a voter saw the unlock PIN, choose "Officer Menu" (close PIN), then "Change Unlock PIN".
3. After the 3rd wrong PIN the screen warns how many tries are left. Five wrong PINs lock the device for 30 seconds, even after a reload; the screen counts down.
4. If the close PIN is lost, ask the returning officer to open the envelope. Choose "Use Recovery Code".
5. Each saved vote gives one beep, the same for every candidate. If you hear none, look at the screen: only "Your Vote Has Been Recorded" means the vote was saved.
6. If a voter walks away, choose "Officer: Cancel Ballot" and enter the unlock PIN. Nothing is recorded.
7. If the screen says **"Your vote could not be recorded"**, the vote was not counted. Call the returning officer before the voter tries again.
8. If a device shows the welcome page ("I Want to See How It Works"), the role screen or the setup screen unexpectedly, **stop**: it has been reset. Call the returning officer.

## If the screen turns red (integrity error)

The red screen says "Stored counts are inconsistent. Do not continue. Call the returning officer." The device will not close and cannot be erased from the app. Stop and call the returning officer.

1. The returning officer chooses "Officer: Show Stored Numbers (INVALID)" and enters the close PIN (or uses the recovery code) and photographs them. They are not a valid result.
2. Then the returning officer clears the app's site data (what the browser stores for this address):
   - **Chrome on Android:** Chrome menu (three dots), Settings, Site settings, All sites. Find the app's address, tap "Delete & reset" and confirm.
   - **Safari on iPad:** Settings, Apps, Safari, Advanced, Website Data. Find the app's address, swipe it left and tap Delete. 
   - **Desktop Chrome:** click the icon left of the address, then "Site settings", then "Delete data".
3. Set the device up again from scratch: go online, open the address twice, switch off Wi-Fi and data, then do "Setting up a booth device". Use new PINs, a new recovery envelope, the **next unused unit number** and a zero check. The old unit is marked lost at counting.

## If a device fails: the spare

1. Keep one spare set up but not sealed. The returning officer sets its PINs and holds them.
2. Seal it with the failed booth's number and the **next unused unit number** (Booth 2 unit 2).
3. Run a **zero check**: after sealing, Ballots Cast shows 0.
4. If the failed device comes back, close it as normal. Its votes count as its own unit.

## Closing

1. Choose "Officer Menu", enter the close PIN, choose "Close Poll", then "Confirm".
2. The "Poll Closed" screen appears. **Photograph it**, including the session code and Config ID.
3. Take every device to the counting laptop. A unit that never arrives is marked lost there.

## Reset after the dry run

- **Booth:** on the closed (or mock poll) screen, choose "Erase This Device", enter the close PIN or recovery code, and type ERASE. It returns to the welcome page (tap "I'm Running the Real Election" to reach the role screen again). A sealed booth cannot be erased: close it first.
- **Counting laptop:** choose "Start a New Count" and confirm. This keeps the election file.
- A device not set up, or a counting laptop with nothing counted, can choose "Change Role", which returns to the welcome page.
