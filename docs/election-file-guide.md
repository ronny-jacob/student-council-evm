# The election file

Purpose: how to write, check and load the election file. For: the returning officer.

## What it is

The election file is one small text file that tells the app what is on the ballot:

- the election name,
- how many booths there are,
- the posts, in the order voters see them,
- the candidates for each post, in the order voters see them.

It holds no voter names, no votes and no PINs. It is safe to share.

Every booth and the counting laptop load **the same file**. The app turns it into a 6-character code called the **Config ID**. If the Config ID is the same on every device, every device has the same ballot.

## When to write it

After nominations close and the candidate list is final. If the list changes later (for example, a candidate withdraws), edit the file, and every device must load the new version (see "Changing the file" below).

## Step 1: Fill in the template

1. Make a copy of [`election-file-template.json`](election-file-template.json). It already has the four posts.
2. Open it in a **plain text editor**: Notepad on Windows, TextEdit on a Mac (choose Format → Make Plain Text), or any code editor.
   Do **not** use Word, Google Docs or a phone's notes app. They change straight quotes `"` into curly quotes `“ ”`, which breaks the file.
3. Change only the text **inside the quotes**:
   - `"electionName"`: the name shown on every device and on the printed result.
   - `"name"` of each candidate: exactly as it should appear on the ballot. Any language and spelling is fine. Do not use the `"` character inside a name.
   - Leave `"booths": 4` unless the number of booths changes.
4. Put the candidates in the order you want them on the ballot, for example alphabetical. The order in the file is the order on screen.
5. Save the file with a name ending in `.json`, for example `election-2026.json`.

### Fewer or more candidates

Each candidate is one line like this:

```
{ "id": "pres3", "name": "Third President candidate" },
```

- **To remove a candidate**, delete their whole line.
- **To add a candidate**, copy a line and give it a new id (`pres4`, `pres5`, …).
- **Commas:** every candidate line ends with a comma **except the last one in its list**. After adding or removing a line, check that the last candidate of each post has no comma after its `}`. This is the most common mistake.

### The rules the app checks

- Every post needs at least one candidate.
- Each `id` must be unique within its post, and post ids must be unique. Keep ids short, like `pres1`: they go into each booth's QR code, and long ids make it harder to scan.
- No other fields can be added. In particular there is no "None of the above" option, and the app refuses a file that tries to add one.
- Photos are optional and need technical help: a photo must be embedded in the file as text (starting `data:image/`), not a link. Skipping photos is fine.

## Step 2: Check it

1. Open the app on a laptop, choose **Booth unit**, and load the file (see Step 3).
   - If something is wrong, a red message says what, for example `candidate id "pres2" is used twice`. Fix it and load again.
   - If it says **"The election file is not valid JSON"**, look for a missing or extra comma, a missing quote or bracket, or curly quotes. A free online "JSON validator" can point to the exact line; the file contains nothing secret.
2. When it loads, write down the **Config ID** shown under the election name. This is the code every device must show.
3. Set up the booth and cast a test vote in the **mock poll**. Check every post and every name on the real screens: spelling, order, nobody missing.
4. Ask a second person, ideally with candidates' agents present, to check the names against the official nomination list.
5. Choose **Erase this device** when you are done, so the laptop is ready for the dry run.

## Step 3: Load it on each device

On the setup screen of each booth device and the counting laptop, either:

- **Choose the file:** tap the file button and pick the `.json` file. Get it onto the device first, for example by downloading it from email or a shared drive. Then tap **Load election**.
- **Or paste it:** open the file, copy all of its text, paste it into the box under the file button, and tap **Load election**.

Then check that the **Config ID** matches the one you wrote down. If it does not, the device has a different file: load it again.

Spaces, line breaks and the order of the `"id"` / `"name"` fields do not change the Config ID. Any change to a name, an id, a post, the number of booths, or the order of posts or candidates does.

## Changing the file

If you change the file after devices are set up (for example, after the dry run):

1. Save the new version and note its new Config ID.
2. On each booth device, **Erase this device**, then set it up again with the new file. A sealed booth cannot be erased, so change the file only before polling starts.
3. On the counting laptop, load the new file. If results are already entered, it asks before clearing them.
4. Throw away any printed copies or sheets showing the old Config ID.
