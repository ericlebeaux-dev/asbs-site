# Softr intake push

A new website intake can add one row to the Softr table `Clients` and one row to `Intake_Submissions`. The push runs after the local save, the owner email, the Google Sheet row, and the HubSpot post. If Softr fails, the visitor still sees "Request received." A retried submission id does not create a second pair of rows.

This code does not create Softr app users and does not send invitations. Eric sends those from Softr himself.

## Endpoints

From the [Softr API overview](https://docs.softr.io/api/overview) and the [create-record reference](https://docs.softr.io/api/records/create-record). Authentication is the `Softr-Api-Key` header, documented in [Softr API authentication](https://docs.softr.io/api/authentication).

| Call | Endpoint |
|---|---|
| Read table fields | `GET https://tables-api.softr.io/api/v1/databases/{databaseId}/tables` |
| Create a row | `POST https://tables-api.softr.io/api/v1/databases/{databaseId}/tables/{tableId}/records` |

Create-record keys are field IDs. A field name in that body fails with `Unknown field`. This server loads the table list, matches the names below, and sends the IDs. The App Users API at `https://studio-api.softr.io/v1/api` is not called.

## Turn it on

Leave these empty in git. Set them on Render when Eric is ready. `SOFTR_PUSH_ENABLED` must be `1` and the other four must be non-empty, or nothing is sent.

| Variable | Where to find it |
|---|---|
| `SOFTR_API_KEY` | Softr dashboard, workspace in the top-left, **API tokens**, then **Create**. Copy the token once. The database scope needs **Edit data** or **Full access**. **View only** cannot create rows. See [authentication](https://docs.softr.io/api/authentication). |
| `SOFTR_DATABASE_ID` | `GET /api/v1/databases` with that token, or the database id in the Softr Studio URL when the database is open. |
| `SOFTR_CLIENTS_TABLE_ID` | `GET /api/v1/databases/{databaseId}/tables`. Use the id whose name is `Clients`. |
| `SOFTR_INTAKE_TABLE_ID` | Same table list. Use the id whose name is `Intake_Submissions`. |

## Fields this server will fill

Only when a column with that name already exists. Missing columns are logged by key (`email`, `stage`) and skipped. Values are the website intake only: name, business, email, phone, topic, notes, city, state, the lead reference, consent, and `Lead` on Clients `Stage`. A phone column is cut at 25 characters, which is the Softr phone field limit.

| Table | Column names it will match |
|---|---|
| Clients | Name, Business or Company, Email, Phone, Stage |
| Intake_Submissions | Name, Business or Company, Email, Phone, Topic, Notes, City, State, Reference, Consent |

## Free plan

[Softr Databases limits](https://docs.softr.io/databases/limits) lists the Free plan at 5,000 records per workspace and 1,000 per database. The same page states the Softr API allows 50 reads and 30 writes per second and answers `429` above that. Those docs do not say the Database API is removed from the Free plan, and they do not print a line that says the API is included on Free. Confirm the token works on the current workspace before relying on it.
