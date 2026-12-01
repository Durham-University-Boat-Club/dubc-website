# Durham University Boat Club website

The DUBC website, built with [Astro](https://astro.build) and hosted free on GitHub Pages.

## Editing the site (no code needed)

1. Go to **https://app.pagescms.org** and sign in with GitHub.
2. Open `Durham-University-Boat-Club/dubc-website`.
3. Edit **News & newsletters**, **Squads & coaches**, **Race results**, **Alumni page**, **Alumni stories**, **Lost alumni list**, **Other pages** or **Club settings**, then save.
4. The site rebuilds automatically and is live within about two minutes.

### Each new season (every autumn)

1. In **Squads & coaches**, add a new entry for each coach, committee member and athlete, with **Season** set to the new year, for example `2027-28`. Upload their photo and write a short bio.
2. In **Club settings**, change **Current season** to the new year.
3. Earlier seasons stay on the site and can be browsed from the Squads page.

### Races: schedule and results

In **Race results**, add each race at the start of the season with its dates and no crews. It appears under **Coming up** on the Races page. After the race, open it again and add a row per crew with the result. The site moves it into Results automatically. Link it to the race report by putting the news post's file name in **Race report**.

### News

Tick **Headline story** on the one post you want shown big on the home and news pages, and choose the **Squads** it's about so the News filters work.

### Alumni pages

The **Alumni** page (`/alumni`) and **Lost alumni** list (`/alumni/lost`) are edited in Pages CMS:

- **Alumni page**: introduction, the "why join" boxes, alumni events and archive photos by decade.
- **Alumni stories**: one entry per "Where are they now" story. Add a photo, years and what they do now if you have them.
- **Lost alumni list**: people we've lost touch with. Enter only their name (with any maiden or previous name in brackets), college and first and last year at Durham. The site groups them by decade. Never add contact details. If someone asks to be taken off, delete their row. Delete the three "Example Name (replace me)" rows before launch.

#### Setting up the alumni sign-up form

Until a form is set up, the "Join the alumni network", "That's me" and "I know them" buttons open an email to the club inbox. To switch to a form, which collects every response in one Google Sheet:

1. Signed in as dubc.contact@gmail.com, create a Google Form called "DUBC alumni network" at https://forms.google.com. In **Settings > Responses**, tick **Collect email addresses**, and in the **Responses** tab click **Link to Sheets**.
2. Add these questions:
   - **Who is this about?** (multiple choice, required): `Myself` and `Someone I know`. These two must be spelled exactly like this.
   - **Alumnus name** (short answer, required): full name, plus any previous or maiden name.
   - **College**, **Years at Durham** (e.g. 1968-1971), **Crews or races you remember**.
   - **Contact details** (paragraph): for "Someone I know", how we could reach them; for yourself, a phone or postal address if you'd prefer that to email.
   - **Who else from your time at DUBC are you still in touch with?** (paragraph). This is how we'll find most of the lost alumni.
   - **Consent** (checkbox, required): "I agree that DUBC can store these details and contact me about the club, its newsletter and alumni events. I can ask to be removed at any time by emailing dubc.contact@gmail.com." For "Someone I know", only use the details to make first contact, and ask that person for their own consent.
3. Click **Send > link**, and copy the link, cutting it at `viewform` (e.g. `https://docs.google.com/forms/d/e/1FAIpQL.../viewform`).
4. To find the field ids, click **⋮ > Get pre-filled link**, type `NAME` in Alumnus name, choose `Myself`, click **Get link** and **Copy link**. The link contains `entry.111111111=NAME` and `entry.222222222=Myself`.
5. In Pages CMS, open **Club settings** and fill in **Alumni sign-up form link** (step 3), **Alumni form name field id** (`entry.111111111`) and **Alumni form who-is-this-about field id** (`entry.222222222`). Every "That's me" and "I know them" button then opens the form with the name already filled in.

Using **Tally** (tally.so) instead: add two hidden fields called `name` and `about`, and put `name` and `about` in the two field-id settings. The name then arrives with each response, but isn't shown on the form itself, so keep the Alumnus name question too.

Later, the Google Sheet can be imported into Mailchimp (or similar) for the alumni newsletter.

### Join form

Enquiries from the Join page are emailed to the club inbox through FormSubmit (formsubmit.co). The first enquiry triggers a one-off activation email to the inbox, which must be confirmed.

## Developer notes

- `npm install`, then `npm run dev` to preview locally.
- Content lives in `src/content/` (news, people, results, pages) and `src/data/site.json`.
- Deploys from `main` via `.github/workflows/deploy.yml`. At launch, set `SITE_URL` to `https://www.dubc.co.uk` and `BASE_PATH` to `/` there, and add `public/CNAME` containing `www.dubc.co.uk`.
