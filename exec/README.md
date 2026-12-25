# DUBC exec area

Where the exec edit the website, keep the club's private files and manage who has access. Members sign in with an email and password. **Nobody on the exec needs a GitHub account.**

It's a small Cloudflare Worker beside the public site. It costs nothing on Cloudflare's free plan, which allows 1 GB of files at up to 25 MB each.

## Setting it up (once, about 15 minutes)

Use the **club inbox**, not a personal email, for every account here, so that nothing depends on one person.

1. **Cloudflare account.** Sign up at https://dash.cloudflare.com/sign-up with dubc.contact@gmail.com. Open **Workers & Pages** once, choose a `workers.dev` name such as `dubc`, and copy the **Account ID** shown there.
2. **Cloudflare token.** Go to https://dash.cloudflare.com/profile/api-tokens, choose **Create Token** and the **Edit Cloudflare Workers** template. Add the permission **Account > D1 > Edit**. Under Account Resources choose the club's account, and under Zone Resources choose **All zones**. Create it and copy the token.
3. **Recovery key.** Make up a long random phrase of at least 20 characters. This gets the club back in if nobody can sign in, so keep it somewhere safe **outside** the exec area, such as in a sealed envelope with the club's papers. The next exec needs to know where it is.
4. **Add all three to GitHub.** In this repository go to **Settings > Secrets and variables > Actions** and add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `EXEC_RECOVERY_KEY`
5. **Deploy.** In **Actions > Deploy exec area**, choose **Run workflow**. The address is at the end of the log, like `https://dubc-exec.dubc.workers.dev`.
6. **Create the first login.** Open that address, choose **Use the club's recovery key**, and set your password.
7. **Connect the website.** Choose **Finish setting up > Connect to GitHub**, then **Create GitHub App**, then **Install** on the `dubc-website` repository only. You need to be an owner of the club's GitHub organisation.
8. Back in the exec area, choose **Add the Exec login link to the website**.

Also add a second owner to the GitHub organisation, using an account made with the club inbox. Everyday editing never needs it, but the club shouldn't lose the site if one owner leaves.

## Handing over each year

1. In **Exec members**, add each new member and send them the link it gives you. It works once and lasts 7 days.
2. Remove the people leaving, or set the date their access ends. Removing someone signs them out at once.
3. In **Squads & coaches**, choose **Start a new season**.
4. Go through **Club accounts**: change each password on the account itself, save the new one here, and update who looks after it. People who've left may remember the old ones.
5. Check the new exec can get into the club inbox and knows where the recovery key is.

## If something goes wrong

- **Forgotten password:** any other member chooses **Reset password** next to that person's name and sends them the link.
- **Nobody can sign in:** use the recovery key on the sign-in page.
- **A bad edit:** **Activity > Undo**.
- **Lost recovery key:** change the `EXEC_RECOVERY_KEY` secret in GitHub and run **Deploy exec area** again.

## Club passwords

Every exec member can see every password in **Club accounts**, after typing their own exec password again. Each look is listed in Activity. That means one stolen exec login could expose them all, so:

- choose an exec password you don't use anywhere else
- turn on two-step verification for the club inbox, Instagram and Facebook
- remove people as soon as they leave.

## Contacts and other personal details

Keep them in **Files**, never in a news post or page, because everything under **Website** is public. Delete old contact lists when they're replaced. A deleted file stays in the bin for 30 days unless you choose **Delete for good**.

## For developers

- `src/` is the Worker, `client/` is the page, and `../.pages.yml` lists the editable fields for both this and Pages CMS. After changing that list, the exec area redeploys by itself.
- Private data is in a D1 database and file contents are in a KV namespace. Neither is in this repository.
- Saved passwords are encrypted with `VAULT_KEY`, a Cloudflare secret that `deploy.mjs` makes on the first deploy. Nobody has a copy. If the Worker is deleted, the saved passwords can't be recovered.
- Website edits are commits made by the club's own GitHub App, limited to the paths in `.pages.yml` and `public/images`.
- A daily job switches the site's publishing back on if GitHub has paused it for inactivity, which it does after 60 quiet days.
- To try it locally, run `npm install` here and in the repository root, put `RECOVERY_KEY=<20+ characters>` and `VAULT_KEY=<64 hex characters>` in `.dev.vars`, and run `npm run dev`. Use `dev/fake-github.mjs` and `--var GITHUB_API:http://127.0.0.1:8799` to test editing without touching the real site.
- Tests: `npm test`. They check that every existing post survives being opened and saved in the editor.
