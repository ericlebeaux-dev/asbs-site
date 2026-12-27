# Softr intake push

A new website intake can add one row to the Softr table `Clients` and one row to `Intake_Submissions`. The push runs after the local save, the owner email, the Google Sheet row, and the HubSpot post. If Softr fails, the visitor still sees "Request received." A retried submission id does not create a second pair of rows.

This code does not create Softr app users and does not send invitations. The owner sends those from Softr.

## Endpoints

From the [Softr API overview](https://docs.softr.io/api/overview) and the [create-record reference](https://docs.softr.io/api/records/create-record). Authentication is the `Softr-Api-Key` header, documented in [Softr API authentication](https://docs.softr.io/api/authentication).

| Call | Endpoint |
|---|---|
| Read table fields | `GET https://tables-api.softr.io/api/v1/databases/{databaseId}/tables` |
| Create a row | `POST https://tables-api.softr.io/api/v1/databases/{databaseId}/tables/{tableId}/records` |

Create-record keys are field IDs. A field name in that body fails with `Unknown field`. This server loads the table list, matches the names below, and sends the IDs. The App Users API at `https://studio-api.softr.io/v1/api` is not called.

## Turn it on

Leave these empty in git. Set them on Render when the owner is ready. `SOFTR_PUSH_ENABLED` must be `1` and the other four must be non-empty, or nothing is sent.

| Variable | Where to find it |
|---|---|
| `SOFTR_API_KEY` | Softr dashboard, workspace in the top-left, **API tokens**, then **Create**. Copy the token once. The database scope needs **Edit data** or **Full access**. **View only** cannot create rows. See [authentication](https://docs.softr.io/api/authentication). |
| `SOFTR_DATABASE_ID` | `GET /api/v1/databases` with that token, or the database id in the Softr Studio URL when the database is open. |
| `SOFTR_CLIENTS_TABLE_ID` | `GET /api/v1/databases/{databaseId}/tables`. Use the id whose name is `Clients`. |
| `SOFTR_INTAKE_TABLE_ID` | Same table list. Use the id whose name is `Intake_Submissions`. |

## Fields this server will fill

The server reads `GET /api/v1/databases/{databaseId}/tables` and writes by field id. A column is filled only when that exact name is on the table and the value fits the field type. A select or multi-select value is sent only when it matches an option label. Otherwise that column is skipped. A date column gets `YYYY-MM-DD`. A datetime column gets a full ISO timestamp. Phone values are cut at 25 characters. Single-line text is cut at 1,024 characters.

An empty value is not sent. If a table would have no fields, that create call is skipped. Dropped field names are logged with the lead id. The log does not include the email, phone, name, or note text.

The invited checkbox and `Invite_date` are never written. The owner sends invitations from Softr.

| Clients column | Value |
|---|---|
| `Display_name` | Business name, or the contact name when the business name is blank |
| `Email` | Email |
| `Phone` | Phone |
| `Stage` | `Lead`, when that option exists |
| `Client_key` | `WEB-` plus the first 8 letters or digits of the submission id |
| `Created_date` | Submission time |
| `Internal_notes` | `Website intake {submission id} topic: {topic}` |

| Intake_Submissions column | Website field |
|---|---|
| `contact_name` | Name |
| `contact_email` | Email |
| `contact_phone` | Phone |
| `business_legal_name` | Business name |
| `business_city` | City |
| `business_state` | State |
| `business_description` | Business description, when the request includes one |
| `industry` | Industry, when the request includes one |
| `timeline` | Timeline, when the request includes one |
| `consultation_type` | Consultation type, when the request includes one |
| `how_heard` | How the person heard about ASBS, plus UTM and landing page when the request includes them |
| `preferred_contact_method` | Preferred contact, when the request includes Phone or Email |
| `services_interested` | Topic, when the column is text or the topic is one of its options |
| `intake_notes` | Notes, plus optional scoping lines. Skipped only when the column is missing or Softr rejects it |
| `consent_date` | The date consent was given. Skipped only when the column is missing or Softr rejects it |
| `Client_key` | Same key as Clients |
| `Stage` | `Lead`, when that option exists |
| `Submitted_at` | Submission time |

`intake_notes` and `consent_date` are written when those columns exist. If Softr rejects the row because of one of those columns, the server retries once without them. `contact_title`, `best_time_to_reach`, `business_zip`, `website`, and `main_goal` stay blank because the website intake does not collect them. `preferred_contact_method` is filled only when the person chooses Phone or Email. Tests use `test/fixtures/softr-tables.json`, a recorded copy of these column names. They do not call Softr and do not contain an API key. The running server still loads the live table list, including any other snake_case columns, and ignores the ones it does not map.

## Free plan

[Softr Databases limits](https://docs.softr.io/databases/limits) lists the Free plan at 5,000 records per workspace and 1,000 per database. The same page states the Softr API allows 50 reads and 30 writes per second and answers `429` above that. Those docs do not say the Database API is removed from the Free plan, and they do not print a line that says the API is included on Free. Confirm the token works on the current workspace before relying on it.
