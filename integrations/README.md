# Central Google reporting (operator only)
Clients sign in to Timestamp, enter their notification email and/or Drive folder link, and save. They may customize intervals, times and timezone. No client Apps Script, OAuth, or token is required.
Share the Drive folder with suhaebn.shaik@gmail.com as Editor (a public viewer link does not grant write access).

## One-time operator setup
1. In the Google Apps Script project running under suhaebn.shaik@gmail.com, replace Code.gs with this repository's Code.gs.
2. Run initializeTimestampSecret. The secret remains in Script Properties. The execution log prints only TIMESTAMP_WORKER_HASH, a SHA-256 verifier. Add it to the existing Render service's Environment as TIMESTAMP_WORKER_HASH (do not replace other variables), then deploy. The hash cannot itself authenticate.
3. Run installTimestamp and approve Gmail, Drive, Sheets, URL Fetch and trigger permissions. It polls every 5 minutes.
4. To prevent the public registration form from becoming a mail relay, run listTimestampClients, review the account and saved recipient/folder, then add TIMESTAMP_APPROVE_ID and TIMESTAMP_APPROVE_KEY with the exact id/key from that client's log entry. Run approveTimestampClient. This operator-side approval is required only for new or changed destinations; it is not a client setup step. To revoke, set TIMESTAMP_APPROVE_ID and run revokeTimestampClient.
5. Clients can see approval and delivery status in the application. Manual and scheduled reports omit private earnings and notes. Reports are scoped to the approved account, queued durably and deduplicated. Sending is limited to 5 email attempts/account per rolling day and Google's account-wide quota.
6. Matching sent messages are moved to Trash after 72 hours. Recipients' copies and Drive spreadsheets are not deleted. Never share the worker token or publish it in a repository.
