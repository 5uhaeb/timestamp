# Google Apps Script
1. Sign in to Timestamp and open Reports & integrations. Generate a pairing token. It is scoped to your own account and revokes any previous token.
2. Open your existing Apps Script project as the Gmail account that should send reports. Replace Code.gs with this repository's Code.gs. In Project Settings > Script properties, add TIMESTAMP_TOKEN with your token. Do not share it or commit it.
3. Run installTimestamp and approve the new permissions (Gmail, Drive, Sheets, URL fetch, and time-driven triggers). No public web app deployment is needed. Check that Timestamp shows Connected.
4. Save schedule, recipient, and folder. Share the folder as Editor with the Gmail account running the script. The script polls every five minutes; timing is approximate. Free Render cold starts can delay delivery.
5. Use Email report / Export to Drive to queue a manual report. Refresh history to confirm delivery or see errors. Every seven-day report covers a completed Sunday–Saturday week. Monthly reports cover the previous calendar month.
6. Only this account's reports are accessible to the script. To use a shared sending account for another user, explicitly pair their consented token in a separate Apps Script project; never publish a public mail relay. Gmail quotas apply across scripts.
7. The script moves only matching Timestamp sent messages to Trash after 72 hours, leaving unrelated mail untouched. Trash is not permanent deletion. A job whose delivery result is unknown is marked for review rather than automatically resent.
