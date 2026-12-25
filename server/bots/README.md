# SocialX daily-post worker

The worker can publish four posts total per day, one from each configured bot account. The default slots are 09:00, 12:00, 15:00, and 18:00 in `BOT_TIMEZONE`.

## Configure accounts

Edit the ignored `server/bots/.env` file. Set `BOT_ACCOUNTS_JSON` to four registered, email-verified SocialX bot accounts. Each object needs that account's username, login email, and password. Keep passwords only in this local ignored file; do not commit it or paste credentials into chat. The worker starts with posting disabled.

The current local config contains the usernames `Jai`, `Ram`, `Ruhiii`, and `Mohit`. Confirm that these are the exact registered handles. Update each `CHANGE_ME_EMAIL_*` and `CHANGE_ME_PASSWORD_*` value locally.

## Run

From `server/`, first start the SocialX API and ensure `server/.env` points at the intended test MongoDB:

```sh
npm run bot:status
npm run bot:dry-run
npm run bot:test
```

To label matching existing verified accounts as bots, preview the usernames with `npm run bot:mark-accounts`, then use `npm run bot:mark-accounts:confirm` only after verifying that `MONGO_URI` targets your test database.

For live posting, edit the ignored bot env file and set `BOT_ENABLED=true` and `BOT_DRY_RUN=false`. Then run `npm run bot:start` in a separate terminal and stop it with Ctrl+C. `npm run bot:once` only runs schedule slots that are due at that moment.

The worker sends normal authenticated requests to SocialX's `/api/posts` endpoint. SocialX stores published posts as usual; MongoDB also stores the worker's daily completed-slot state to avoid repeating completed slots after restart.
