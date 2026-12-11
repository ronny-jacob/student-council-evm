# Officer guide: polling day

Read this the day before. Ask the returning officer if anything is unclear.

## The rules that matter most

- **Never leave a device unattended or unlocked.** If you must step away, hand it to another officer.
- **Turn off Wi-Fi and mobile data** on every device before polling. The app works without a network.
- **The recovery code envelope stays with the returning officer.** It is opened only in front of agents if a close PIN is lost.

## The day before: install and lock

1. Open the web address the returning officer gives you, online.
2. Choose "Add to Home Screen" (iPad/iPhone) or "Install app" (Android, Chrome).
3. Open the installed app twice. Then switch off Wi-Fi and data and check it still opens.
4. Lock the device to the app:
   - **iPad:** Settings, Accessibility, Guided Access. Turn it on, open the app, triple-click the side button (the Home button on iPads that have one).
   - **Android:** Settings, Security, App pinning. Turn it on, then pin the app from Overview.
   - **Laptop:** start Chrome with `--kiosk` and the address.

## Setting up a booth device

1. Choose "Booth unit". Load the election file.
2. Set an unlock PIN and a close PIN. Only the officer knows the close PIN.
3. The recovery code is shown once only. Write it down, tick the box, seal it in an envelope and hand it to the returning officer.
4. Do the mock poll in front of the agents: cast a test vote, show the tally, then reset. The zero check is the mock tally showing 0 after the reset.
5. Seal the device: enter the booth number and unit number (1 for the main device). If test votes are left, the app asks you to confirm they may be erased.
6. **Note the session code shown at sealing.** Agents write it down too. It is needed at counting. Ballots cast must show 0.

## During polling

1. Place the device so the voter's screen is private but you can reach it to enter the unlock PIN. Keep it on charge.
2. If a voter saw the unlock PIN, change it in the officer menu (close PIN). Officer screens close by themselves after 60 seconds without a tap.
3. Five wrong PINs lock the device for 30 seconds, even after a reload.
4. If the close PIN is lost, ask the returning officer to open the envelope in front of agents. Choose "Use recovery code".
5. If a voter walks away before casting, choose "Officer: cancel ballot" and enter the unlock PIN. Nothing is recorded.
6. If the screen says **"Your vote could not be recorded"**, the vote was not counted. Call the returning officer before the voter tries again.
7. If a device unexpectedly shows the setup or role screen, **stop**: it has been reset. Call the returning officer.

## If the screen turns red (integrity error)

Stop. Call the returning officer. **Do not erase it.** The returning officer can choose "Show stored numbers (INVALID)" with the close PIN to record what is stored, in front of agents. They are not a valid result.

## If a device fails: the spare

1. Keep one spare device set up but not sealed. The returning officer sets its PINs and holds them.
2. Seal it with the failed booth's number and the **next unused unit number** (Booth 2 unit 2).
3. Run a **zero check in front of the agents** before voters use it: after sealing, Ballots cast shows 0.
4. If the failed device comes back on, close it as normal. Its votes count as its own unit.

## Closing

1. Open the officer menu with the close PIN and choose close poll. Confirm.
2. The tally screen appears. **Agents photograph it**, including the session code and Config ID.
3. Take every device to the counting laptop. A unit that never arrives is marked lost at counting, in front of agents.

## Reset after the dry run

Reset every device before polling day.

- **Booth:** on the closed (or mock poll) screen, choose "Erase this device", enter the close PIN or recovery code, and type ERASE. The device returns to the role screen. A sealed booth cannot be erased: close it first.
- **Counting laptop:** choose "Start a new count" and confirm. This keeps the election file.
- A device that is not set up, or a counting laptop with nothing counted, can choose "Change role".
