# The election file

Purpose: how to create the election file and get it onto every device. For: the returning officer.

## What it is

The election file tells the app what is on the ballot: the election name, the number of booths, the posts and the candidates, in ballot order. It holds no voter names, no votes and no PINs, so it is safe to share.

Every booth and the counting laptop load **the same file**. The app turns it into a 6-character code called the **Config ID**. Matching Config IDs on every device mean every device has the same ballot.

Create it after nominations close, once the candidate list is final.

## Step 1: Fill in the form

1. Open the app on any phone, tablet or laptop, tap **I'm Running the Real Election**, then choose **Create Election File**.
2. Type the **Election Name** and check the **Number of Booths** (4).
3. The four posts are already there: President, Vice President, General Secretary, Treasurer. Rename, add (**+ Add Post**), move or remove posts if needed.
4. Under each post, tap **+ Add Candidate** and type the name exactly as it should appear on the ballot.
   - To add a photo, tap the **+ Photo** square and pick a photo or take one. The app shrinks it automatically. Tap the photo to change it. Photos are optional.
   - Use **↑** and **↓** to set the ballot order, for example alphabetical.
5. The box near the bottom lists anything still missing, such as a post with no candidates or a name entered twice. When it says **Ready to save**, the form is complete.

Your work is kept on the device as you type, so you can close the app and come back.

## Step 2: Check it

1. Tap **Preview Ballot**. You see exactly what voters will see, marked "PREVIEW: nothing is recorded". Go through every post and check spelling, order and photos.
2. Ask a second person, ideally with candidates' agents present, to check the names against the official nomination list.

## Step 3: Save it

1. Tap **Save Election File**. The file downloads to the device (for example `student-council-election-2026.json`).
2. **Write down the Config ID** shown in large letters.
3. Send the file to each booth device and the counting laptop: use **Share File** (WhatsApp, email and so on, where the phone offers it), or send the downloaded file by email, a shared drive or a USB stick. **Copy File Text** is another option: paste the text into each device's setup screen.

## Step 4: Load it on each device

On each booth device and the counting laptop, tap **I'm Running the Real Election**, choose its role, then pick the file with the file button: it loads at once. (Or paste the copied text into the box and tap **Load Election**.) Check that the **Config ID** matches the one you wrote down. If it does not, the device has a different file: load the right one.

## Changing the file

If a candidate withdraws or a name is wrong:

1. On the device where you created it, choose **Create Election File** (or tap **Open a Saved Election File** on another device and pick the file).
2. Make the change, preview it, and save again. **Write down the new Config ID**: any change to a name, photo, post or order gives a new one.
3. On each booth device, **Erase This Device** and set it up again with the new file. A sealed booth cannot be erased, so change the file only before polling starts.
4. On the counting laptop, load the new file.
5. Throw away any sheets showing the old Config ID.

## For technical readers

The file is JSON. Its exact format and rules are in `README.md` ("Election file"). Writing it by hand still works, but the form is easier and cannot produce a file the booths refuse.
