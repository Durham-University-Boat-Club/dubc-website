# Durham University Boat Club website

The DUBC website, built with [Astro](https://astro.build) and hosted free on GitHub Pages.

## Editing the site (no code needed)

1. Go to **https://app.pagescms.org** and sign in with GitHub.
2. Open `Durham-University-Boat-Club/dubc-website`.
3. Edit **News & newsletters**, **Squads & coaches**, **Race results**, **Other pages** or **Club settings**, then save.
4. The site rebuilds automatically and is live within about two minutes.

### Each new season (every autumn)

1. In **Squads & coaches**, add a new entry for each coach, committee member and athlete, with **Season** set to the new year, for example `2027-28`. Upload their photo and write a short bio.
2. In **Club settings**, change **Current season** to the new year.
3. Earlier seasons stay on the site and can be browsed from the Squads page.

### Races: schedule and results

In **Race results**, add each race at the start of the season with its dates and no crews. It appears under **Coming up** on the Races page. After the race, open it again and add a row per crew with the result. The site moves it into Results automatically. Link it to the race report by putting the news post's file name in **Race report**.

### News

Tick **Headline story** on the one post you want shown big on the home and news pages, and choose the **Squads** it's about so the News filters work.

### Join form

Enquiries from the Join page are emailed to the club inbox through FormSubmit (formsubmit.co). The first enquiry triggers a one-off activation email to the inbox, which must be confirmed.

## Developer notes

- `npm install`, then `npm run dev` to preview locally.
- Content lives in `src/content/` (news, people, results, pages) and `src/data/site.json`.
- Deploys from `main` via `.github/workflows/deploy.yml`. At launch, set `SITE_URL` to `https://www.dubc.co.uk` and `BASE_PATH` to `/` there, and add `public/CNAME` containing `www.dubc.co.uk`.
