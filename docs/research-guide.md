# M-Tool: guide for the research team

How to prepare media, create a study, hand out the study link, download the data, and update the texts of the website yourself.

The **admin site** is where researchers work. The **participant app** is what participants see when they open a study link. The screenshots were taken in Chrome at 1280 by 800.

## Contents

- [Account](#account)
- [Media](#media)
- [Creating a study](#creating-a-study)
- [Practice tasks](#practice-tasks)
- [Running a study](#running-a-study)
- [Downloading the data](#downloading-the-data)
- [Updating the website texts and user guidance](#updating-the-website-texts-and-user-guidance)

## Account

![Login](research-guide/login.png)

- **Register** with your email address and a password. You get an email with a verification link; the link is valid for 24 hours. After verifying, log in.
- **Forgot your password?** Request a reset link on the login page. It is also valid for 24 hours.
- You stay logged in for 2 hours.
- Each account has its own media, studies and Practice tasks. Colleagues cannot see each other's studies; to work on one study together, share one account.
- **Account, Cancel account** deletes the account with all its media, studies and participant data. This cannot be undone: download the data first.

## Media

Images (icons), audio and video are uploaded once under **Media** and can then be used in any study of the account.

![Media Overview](research-guide/media-overview.png)

- **Upload media** opens the upload form. Choose a file, give it a name and optionally a note and a folder. The type (image, audio or video) is detected from the file.
- Use `.png` for images, `.mp3` or `.m4a` for audio and `.mp4` for video, so that every browser can play them. The largest file is 100 MB.
- The **name** of an image is the name of the icon in the exported data. Choose short, clear names. Two media of the same type cannot have the same name.
- **Folders** keep media of different studies apart. Create one with **New folder**, and drag files and folders onto a folder to move them. **Search** finds media in all folders.
- The icons of a row: preview, rename, move, delete. A file that a study or Practice task uses cannot be deleted.

![Upload form](research-guide/media-upload.png)

Media can also be uploaded while creating a study or a Practice task, with **Upload media** at the top of Study creation and of the Practice task editor.

## Creating a study

Go to **Studies** and choose **Add new study**. Study creation is one long page; **Create study** at the top or the bottom saves it (**Update study** when you edit one). Required fields that are missing are marked in red when you save.

![Study creation, general settings](research-guide/study-creation-settings.png)

General settings, from top to bottom:

- **Name** and **Description**: for yourself, shown in the Study Overview.
- **Consent Text**, or a **Link to external consent page**: shown before the study starts. Participants who decline end the study. Leave both empty to skip consent.
- **Consent audio**: optional, an audio file that plays on the consent page. There is no default.
- **Welcome message** and **End of study message**: the text on the first and last screen. Both are optional: without a text the first screen shows only the Start button, and the last screen only the survey link, if there is one, and the line that the study is complete.
- **Survey**: a link to a survey that opens after the study. The participant ID is added to the link, so survey answers can be matched to the M-Tool data. Put `{USER_ID}` in the link to place it yourself, for example `https://survey.example.org/?participant={USER_ID}`.
- **Screens**: Mapping screen 1, Mapping screen 2 and the Bar chart screen. At least one.
- **Arrows** and **Arrow strength**: which arrows participants can draw (neutral, positive and negative, double-headed) and whether they choose a strength of 1, 2 or 3.
- **Placing icons**: participants drag icons onto the canvas, or click an icon and then a spot. They put an icon back in the left panel the same way: by dragging it there, or by clicking it and then an empty spot in the left panel. Like the bin, that also removes its arrows and deletes a concept the participant added.
- **Custom concepts**: participants can add concepts of their own next to the icons.
- **Zoom**: whether the mouse wheel zooms. The zoom buttons always work.
- **Instruction audio**: whether the audio of each screen starts by itself, on in a new study. Otherwise participants turn the sound on themselves.
- **Wrong direction message** and **Missing path message**: the messages of the direction check (see Mapping screens). Leave empty for the default text.
- **Hover labels**: the texts participants see when they hover over the buttons of the right panel. Fill them in for a study in another language; empty fields keep the English default shown in grey. Only the arrows used in your study are listed: the ones you selected under Arrows and Arrow strength, plus the Practice task's arrows (unless you skip the Practice task). The default Practice task always uses neutral arrows with a strength. If you later remove an arrow type, its label is kept, and is back when you add the arrow type again.
- **Skip practice**, and the settings of the Practice task: what happens on a wrong answer (fail audio or a warning text), a written task instruction (filled in with a default text in a new study; empty it to have none), and which Practice task to use (see [Practice tasks](#practice-tasks)).

**Videos And Audio**: the welcome audio, the instruction before each screen (a video, a text, or nothing), and the audio of each screen. **Default** uses the M-Tool video or audio of the reference version.

Each Mapping screen has its own section:

![Study creation, Mapping screen](research-guide/study-creation-mapping.png)

- **Written task instruction**: a text that opens when the screen opens; participants can open it again with the Written task instruction icon.
- **FAQ**: questions and answers participants can open on the screen.
- **Fixed icon start**, **Fixed icon center** and **Fixed icon end**: icons that are already on the canvas, at the left, in the middle and at the right, each at the top, center or bottom. With a start and an end icon, participants build a model from the start icon to the end icon; **Arrow direction** then checks that arrows lead from start to end. The center icon is neither start nor end.
- **Randomize icons**: every participant gets the icons in another order.
- The **icon table**: each row is an icon in the left panel. Choose its image, optionally an audio explanation and a hover label, and tick **Use?** to include it. **Add icon** adds a row.

The **Bar chart** section sets the title, the axes and their range, and the image, audio and video of the bar chart screen.

To change a study later, use the pencil in the Study Overview. Changing a study that participants already answered does not change their answers, but new participants get the new version. Use **Duplicate study** to make a variant, for example a pilot.

## Practice tasks

Before the Mapping screens, participants do a short Practice task to learn how the tool works. Without a choice, studies use the default Practice task. Under **Practice tasks** you can make your own and use it in several studies.

![Practice task editor](research-guide/practice-editor.png)

1. Give the task a name.
2. Choose the arrows and arrow strength participants get in the task. Choose the same as in the studies that use it.
3. Add icons from your images, optionally with an audio explanation, and optionally a fixed icon.
4. Draw the **Solution** on the canvas, as a participant would. Participants pass when they draw exactly these arrows: between the same icons, in the same direction and with the same strength. Where they place the icons does not matter.
5. Check the **Help image** made from your solution. Participants can open it during the task.

Select the task in the study under **Practice task**. A Practice task that a study uses cannot be deleted.

## Running a study

![Study Overview](research-guide/study-overview.png)

The buttons of a study in the **Study Overview**: edit, download data, study link, duplicate, delete. Deleting a study deletes all its participant data.

![Study link](research-guide/study-link.png)

- **Study link**: the link to hand out to participants. Every time the link is opened, a new participant starts, so one device can be used for several participants one after another.
- Try the study yourself first: your test sessions appear in the data as well. Use a duplicate for testing, or remove the test rows from the data afterwards.
- Participants who reload the page continue where they were, as the same participant. Their answers are saved while they work.

![Mapping screen as participants see it](research-guide/participant-mapping.png)

**Offline, on tablets.** For fieldwork without internet, use **Go to offline participant app** in the Study Overview, on the tablet. Install it as an app, log in, and download the study while online. Participants can then do the study offline; their answers are uploaded automatically once the tablet is online again with the app open. The offline page explains the steps.

## Downloading the data

![Study download](research-guide/study-download.png)

The download button of a study shows how many sessions are completed and incomplete, and offers:

- **Study data**: a CSV file with one row per arrow a participant drew (`From`, `To`, `Weight`) and one per bar of the bar chart, with the participant ID (`User_ID`), the screen (`Type`) and start times and durations. It starts with the columns of the reference version of M-Tool, so the existing R script for M-Tool data works on it. Added at the end: `From_Custom` and `To_Custom` (whether an end of the arrow is a concept the participant added) and `Finished_At` (when the participant submitted the study). All times (`Total_Start`, `Start mapping screen` and `Finished_At`) are in UTC, not in the time zone of the participant, for example `Wed Sep 21 08:15:03 UTC 2022`. If the start of a screen was saved without a time zone, it is in the file as it was saved.
- **Screenshots**: a zip file with an image of each Mapping screen of each session, as the participant left it.

Incomplete sessions are participants who did not reach the end of the study. Their answers up to that point are in the data.

## Updating the website texts and user guidance

The texts of the website are part of the program code, in the GitHub repository. You can change them in the browser on GitHub, without installing anything. You need a GitHub account with access to the repository.

### Which text is where

| Text | File |
|---|---|
| The welcome page of the admin site, with the links to the papers, the R script, the manual and the M-Tool website | `apps/admin/app/routes/home.tsx` |
| The help texts under the fields of Study creation | `apps/admin/app/routes/study-creation.tsx` |
| The explanation in the Practice task editor | `apps/admin/app/components/practice-task-editor.tsx` |
| The page participants see without a study link | `apps/participant/app/routes/welcome.tsx` |
| The steps of the offline app | `apps/participant/app/routes/offline.tsx` |
| Default messages of new studies (direction messages, practice warning) and the default hover labels | `packages/schemas/src/study.ts` |
| Default images, audio and video of studies | `apps/participant/public/participant/` (`images/`, `audio/`, `video/`) |

The manual (PDF) and the M-Tool website at https://m-tool.org are not part of this repository. They are updated where they are hosted; the welcome page only links to them. To point to a new manual, change the link in `home.tsx`.

Texts that belong to a single study (consent, welcome and end messages, written task instructions, FAQ, hover labels) are not in the code: change them in Study creation.

### How to change a text

1. Open the repository on GitHub and go to the file, for example `apps/admin/app/routes/home.tsx`.
2. Click the pencil (**Edit this file**).
3. Change only the text between the tags or quotes. Keep everything around it, such as `<p>`, `</p>`, `"` and `{" "}`. A link looks like `<a href="https://...">here</a>`: the address is in `href`, the visible text between the tags.
4. Click **Commit changes**, choose **Create a new branch for this commit and start a pull request**, describe the change, and click **Propose changes** and then **Create pull request**.
5. GitHub now runs the automated checks on the pull request. When they pass (green), the pull request can be merged. If a check fails, ask a developer: some tests check texts on the screen, and then the test needs the new text too.
6. After the merge into `main`, new versions of the website are built automatically. They are live once they are deployed (see `docs/operations.md`, Updates).

Ask a developer for changes beyond texts, or when you are unsure: a mistake in a file stops the checks, never the live website, since only checked versions are deployed.
