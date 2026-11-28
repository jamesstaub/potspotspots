# Editing the website from Google Sheets

The website's pages, shop items and text come from a Google Sheet. Edit it, then choose
**Website > Publish changes**; the site updates a few minutes later. There are two spreadsheets:

- **The CMS sheet** (tabs `Pages`, `Items`, `Site_Copy`) is shared as *Anyone with the link: Viewer*,
  because the site build downloads it. Treat everything in it as public.
- **The private sheet** ("… — Private (do not share)") is created by the script. It holds the
  `Inquiries` tab (form messages) and `Private_Settings` (private values the script may use but the
  site never publishes, such as `notification_email`). **Never share it.**

The Apps Script project stays attached to the CMS sheet. People who can only view that sheet
cannot see the script or its settings, so the GitHub token (kept in Script Properties) stays private.

## One-time setup

1. **Import the content.** Open your blank Google Sheet. For each of `Pages.csv`, `Items.csv`
   and `Site_Copy.csv` in this folder: **File > Import > Upload**, pick the file, choose
   **Insert new sheet(s)**, then **Import data**. Rename the tabs to exactly `Pages`, `Items`
   and `Site_Copy` if needed. You can delete the empty "Sheet1".
2. **Add the script.** Choose **Extensions > Apps Script**. Delete what is in `Code.gs` and paste
   in everything from `apps-script/Code.gs`. Then click the gear (**Project Settings**), tick
   **Show "appsscript.json" manifest file in editor**, go back to the editor, open
   `appsscript.json` and replace its contents with `apps-script/appsscript.json`. Click **Save**.
3. **Format the sheets.** Reload the spreadsheet. A **Website** menu appears. Choose
   **Website > Format sheets**. Google will ask you to authorise the script the first time: pick
   your account, then **Advanced > Go to (project name)** and **Allow**. This adds checkboxes and
   dropdowns, and creates the private sheet. It is safe to run again any time.
4. **Find the private sheet.** Choose **Website > Open private sheet** and click the link. It is
   created in your My Drive; drag it into the site's folder if you like (the script does not
   move it, as that would need full Drive access). Leave its sharing as *Restricted*.
5. **Turn on the contact forms.** In Apps Script, click **Deploy > New deployment**. Click the gear
   next to "Select type" and choose **Web app**. Set **Execute as: Me** and
   **Who has access: Anyone**, then **Deploy**. Copy the **Web app URL** (it ends in `/exec`).
6. **Tell the site where to send forms.** In the `Site_Copy` tab, paste that URL into the `value`
   cell of the `form_endpoint_url` row. Notification emails go to `notification_email` in the
   private sheet's `Private_Settings` tab (blank = your Google account's email).
7. **Let the website read the sheet.** Click **Share**, under "General access" choose
   **Anyone with the link**, role **Viewer**. (The site's build downloads the tabs as CSV.)
   Anyone with the link can read every tab, so never add private information to this sheet. If an
   old `Inquiries` tab is still here, move its rows to the private sheet and delete the tab.
8. **Connect the Publish button to GitHub.**
   - On GitHub go to **Settings > Developer settings > Personal access tokens >
     Fine-grained tokens > Generate new token**.
   - Repository access: **Only select repositories**, and pick this site's repository only.
   - Permissions: **Contents: Read and write**. GitHub requires this for the "publish" signal the
     button sends, even though the button never changes any files. Nothing else is needed.
   - Set an expiry date you will remember, generate, and copy the token.
   - Back in the sheet choose **Website > Set GitHub settings…**. Enter the repository as
     `owner/repo` (for example `yourname/potspotspots`), then paste the token.
9. **Test it.** Choose **Website > Publish changes**. You should see "Publishing started".
   If you get an error, check the token has not expired and the repository name is right.

## Deploying to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes the site on every push to
`main`, every **Publish changes**, nightly, and on demand (**Actions > Deploy to GitHub Pages >
Run workflow**).

1. Create a GitHub repository (for example `potspotspots`) and push this project to its `main` branch.
2. In the repository: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
3. **Settings > Secrets and variables > Actions > New repository secret**: name `SHEET_ID`,
   value = the long ID in the CMS sheet's URL (between `/d/` and `/edit`). Without it the site
   builds from the sample `data/*.json`.
4. In the `Site_Copy` tab set `site_url` to `https://<user>.github.io` (or your custom domain).
   The `/<repo>` part is added automatically, so leave it off.
5. Connect the Publish button (step 8 above): **Website > Set GitHub settings…** with the
   repository as `owner/repo` and a fine-grained token limited to that repository only, with
   **Contents: Read and write**.

## Everyday editing

- **Hide something** by unticking its `active` box. Nothing is deleted.
- **Order** items and pages with `sort_order` (smaller numbers first).
- **Status** and **destination** use dropdowns; pick a value from the list.
- **Close commissions** by setting a page's `status_mode` to `closed`.
- When you are done, choose **Website > Publish changes**.

## Adding photos

1. Upload the photo to the site's Google Drive folder.
2. Right-click it > **Share**, set "General access" to **Anyone with the link** (Viewer).
3. Click **Copy link**. It looks like
   `https://drive.google.com/file/d/1AbCdEfGh.../view?usp=sharing`.
4. Copy just the part between `/d/` and `/view` (the file ID) and paste it into the item's
   `drive_image_id` cell (or `hero_drive_id` on the Pages tab).
5. Publish changes.

When the site is published, each photo is downloaded once, resized and copied onto the site
itself, so visitors never load it from Drive. Keep sharing on **Anyone with the link** so the
publish step can read it. Copies are remembered by file ID: to replace a photo, upload a new file
and paste its new ID (editing or re-uploading over the same Drive file won't update the site).
If a photo can't be read, the site still publishes and that photo is shown straight from Drive.

## Form messages

Each form submission is added as a new row in the private sheet's **Inquiries** tab and you get
an email. Open it any time with **Website > Open private sheet**.
If you change the script later, use **Deploy > Manage deployments > Edit > Version: New version**
so the form URL stays the same.
