<<<<<<< HEAD
# SocialX daily-post worker

The worker schedules two posts per day at independently randomized times inside `BOT_RANDOM_WINDOW_START` and `BOT_RANDOM_WINDOW_END` in `BOT_TIMEZONE`. The default window is 09:00–21:00, with at least four hours between posts. It stores the chosen times in MongoDB for that date, so restarts do not reshuffle the schedule. With multiple accounts, the two slots are distributed between them in order.

## Configure accounts

Edit the ignored `server/bots/.env` file. Set `BOT_ACCOUNTS_JSON` to one to four registered, email-verified SocialX bot accounts. Each object needs that account's username, login email, and password. Keep passwords only in this local ignored file; do not commit it or paste credentials into chat. The worker starts with posting disabled.

`BOT_TOPICS` is an optional comma-separated list used by the local post composer. If omitted, the bot uses the editable evergreen topics in `bots/content.js`. No profile-interest request or external content service is used.

The current local config contains only the `Jai` account. Confirm that this is the exact registered handle and update its `CHANGE_ME_PASSWORD_1` value locally after changing any password shared in chat.

## Run

From `server/`, first start the SocialX API and ensure `server/.env` points at the intended test MongoDB:

```sh
npm run bot:status
npm run bot:dry-run
npm run bot:test
```

After the API, test database, credentials, and live-mode flags are configured, `npm run bot:post-now` publishes the next unposted daily slot immediately. It still counts toward the two-post daily limit. `npm run bot:once` only runs slots whose scheduled time has arrived.

To label matching existing verified accounts as bots, preview the usernames with `npm run bot:mark-accounts`, then use `npm run bot:mark-accounts:confirm` only after verifying that `MONGO_URI` targets your test database.

For live posting, edit the ignored bot env file and set `BOT_ENABLED=true` and `BOT_DRY_RUN=false`. Then run `npm run bot:start` in a separate terminal and stop it with Ctrl+C. For Render, deploy this as a separate background worker with the same MongoDB connection as the API, the bot credentials, `BOT_API_BASE_URL` set to the deployed API URL, and the same live-mode flags. `npm run bot:once` only runs schedule slots that are due at that moment.

The worker sends normal authenticated requests to SocialX's `/api/posts` endpoint. SocialX stores published posts as usual; MongoDB also stores the worker's daily completed-slot state to avoid repeating completed slots after restart.

## Content variety and recovery

The composer combines a topic, idea angle, post format, opening, and closing. It produces evergreen prompts and advice only; it does not fetch news or invent statistics, studies, sources, or links. Drafts are checked against the API's 500-character limit before they can be sent.

The content cursor persists when the local schedule date changes and across worker restarts. MongoDB's `BotPostHistory` collection stores a SHA-256 hash for every successful post indefinitely, with one document per post; this exact-text protection lasts as long as those records are retained. Near-duplicate detection compares a draft with the latest 100 successful posts and rejects it when at least 80% of the smaller set of adjacent word pairs matches (ignoring case and punctuation). Those recent texts are not pruned from exact-hash history. Manually removing history records removes the corresponding exact-repeat guarantee.

Post creation and MongoDB state updates cannot be one atomic operation. If SocialX accepts a post and recording its hash fails, the worker surfaces the failure and the slot remains due; a later retry may repeat it. If the hash is saved but the schedule-state write fails, the next run avoids that exact text but may publish a different draft for the still-due slot. If a successful API response omits the post ID, the worker records the text hash and slot but warns that the post cannot be referenced by ID. The API has no idempotency key, and the current API client retries some transient POST failures; a retry after the server already created the post can create a duplicate. Exactly-once posting across crashes or ambiguous network failures is not guaranteed.

`bot:status` reports whether credentials are configured but does not print their values. `bot:dry-run` stays offline: it does not log in, connect to MongoDB, or write state.
=======
# SocialX daily-post worker

The worker schedules two posts per day at independently randomized times inside `BOT_RANDOM_WINDOW_START` and `BOT_RANDOM_WINDOW_END` in `BOT_TIMEZONE`. The default window is 09:00–21:00, with at least four hours between posts. It stores the chosen times in MongoDB for that date, so restarts do not reshuffle the schedule. With multiple accounts, the two slots are distributed between them in order.

## Configure accounts

Edit the ignored `server/bots/.env` file. Set `BOT_ACCOUNTS_JSON` to one to four registered, email-verified SocialX bot accounts. Each object needs that account's username, login email, and password. Keep passwords only in this local ignored file; do not commit it or paste credentials into chat. The worker starts with posting disabled.

`BOT_TOPICS` is an optional comma-separated list used by the local post composer. If omitted, the bot uses the editable evergreen topics in `bots/content.js`. No profile-interest request or external content service is used.

The current local config contains only the `Jai` account. Confirm that this is the exact registered handle and update its `CHANGE_ME_PASSWORD_1` value locally after changing any password shared in chat.

## Run

From `server/`, first start the SocialX API and ensure `server/.env` points at the intended test MongoDB:

```sh
npm run bot:status
npm run bot:dry-run
npm run bot:test
```

After the API, test database, credentials, and live-mode flags are configured, `npm run bot:post-now` publishes the next unposted daily slot immediately. It still counts toward the two-post daily limit. `npm run bot:once` only runs slots whose scheduled time has arrived.

To label matching existing verified accounts as bots, preview the usernames with `npm run bot:mark-accounts`, then use `npm run bot:mark-accounts:confirm` only after verifying that `MONGO_URI` targets your test database.

For live posting, edit the ignored bot env file and set `BOT_ENABLED=true` and `BOT_DRY_RUN=false`. Then run `npm run bot:start` in a separate terminal and stop it with Ctrl+C. For Render, deploy this as a separate background worker with the same MongoDB connection as the API, the bot credentials, `BOT_API_BASE_URL` set to the deployed API URL, and the same live-mode flags. `npm run bot:once` only runs schedule slots that are due at that moment.

The worker sends normal authenticated requests to SocialX's `/api/posts` endpoint. SocialX stores published posts as usual; MongoDB also stores the worker's daily completed-slot state to avoid repeating completed slots after restart.

## Content variety and recovery

The composer combines a topic, idea angle, post format, opening, and closing. It produces evergreen prompts and advice only; it does not fetch news or invent statistics, studies, sources, or links. Drafts are checked against the API's 500-character limit before they can be sent.

The content cursor persists when the local schedule date changes and across worker restarts. MongoDB's `BotPostHistory` collection stores a SHA-256 hash for every successful post indefinitely, with one document per post; this exact-text protection lasts as long as those records are retained. Near-duplicate detection compares a draft with the latest 100 successful posts and rejects it when at least 80% of the smaller set of adjacent word pairs matches (ignoring case and punctuation). Those recent texts are not pruned from exact-hash history. Manually removing history records removes the corresponding exact-repeat guarantee.

Post creation and MongoDB state updates cannot be one atomic operation. If SocialX accepts a post and recording its hash fails, the worker surfaces the failure and the slot remains due; a later retry may repeat it. If the hash is saved but the schedule-state write fails, the next run avoids that exact text but may publish a different draft for the still-due slot. If a successful API response omits the post ID, the worker records the text hash and slot but warns that the post cannot be referenced by ID. The API has no idempotency key, and the current API client retries some transient POST failures; a retry after the server already created the post can create a duplicate. Exactly-once posting across crashes or ambiguous network failures is not guaranteed.

`bot:status` reports whether credentials are configured but does not print their values. `bot:dry-run` stays offline: it does not log in, connect to MongoDB, or write state.

>>>>>>> 94b47098294eb4dfb99ea99beb7cce459b02a5fe
