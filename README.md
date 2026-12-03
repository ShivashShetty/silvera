<p align="center">
  <img src="frontend/src/assets/hero.png" alt="Silvera mark" width="150" />
</p>

<h1 align="center">Silvera</h1>

<p align="center">
  <strong>Secure enterprise intelligence, built local-first.</strong><br />
  Ask questions across company documents and spreadsheet data, inspect the evidence, and keep access controls in the workflow.
</p>

<p align="center">
  <a href="https://github.com/ShivashShetty/silvera/actions/workflows/ci.yml"><img src="https://github.com/ShivashShetty/silvera/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white" alt="Python 3.13" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript 6" />
  <img src="https://img.shields.io/badge/FastAPI-0.143-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Local--first-Ollama-111111" alt="Local first with Ollama" />
</p>

> **Project status:** functional local-development MVP. It demonstrates document retrieval, spreadsheet question answering, authentication, and access controls. It is not a production-hardened enterprise service and has not had an independent security review.

## What is Silvera?

Silvera is a full-stack enterprise intelligence prototype. It gives people one workspace to ask questions about internal documents and structured spreadsheet data, inspect retrieved evidence or generated SQL, and manage who can access documents and datasets.

The project focuses on making an AI workflow inspectable: retrieved passages are shown with answers, generated SQL is visible and editable, and authorization is enforced by the API and database query layer.

## Product tour

| Workspace | What it does |
| --- | --- |
| **Intelligence** | Ask questions about documents and inspect evidence citations. Admins can also use its spreadsheet SQL mode. |
| **Documents** | Upload supported files, track indexing, inspect extracted text, refresh the library, and delete documents. |
| **Security & Governance** | Manage users, resource access, audit history, and document retention. Some sections are admin-only. |
| **Data Intelligence** | Select an authorized dataset, page through a data preview, generate or edit SQL, and view query results. |

### Shared navigation and account controls

- **New conversation** starts a fresh Intelligence chat.
- **Recent conversations** reopens or deletes saved chats; its refresh button reloads the list.
- The sidebar connection indicator reports whether the API is online.
- The account menu shows the signed-in user and role, provides password change, and signs out. Password changes revoke the user's other active sessions.

### Intelligence page

- Switch between **Documents** and **Spreadsheet SQL** before submitting a question. Press Enter to ask; Shift+Enter inserts a new line.
- Document answers display the conversation thread and source citations. Selecting a source opens a passage viewer; PDF sources can be viewed by page, and other supported source types show extracted text with a download option for the original.
- Spreadsheet SQL shows the generated query and results. Edit the SQL and run it again to inspect a different read-only query.
- Conversations are saved and appear in the sidebar. They remain private to their owner; a conversation is hidden if that user later loses access to one of its source documents.

The spreadsheet mode on this page is restricted to admins. Use **Data Intelligence** for grant-scoped employee access.

### Documents page

- Select one or more supported files, review the selected filenames and sizes, then upload them.
- Upload feedback shows extracted text preview, page/section count, and extracted character count.
- The library lists filename, upload date, section/page count, and indexing state. Use **Refresh documents** to reload it.
- Delete asks for confirmation and removes the original file, extracted data, metadata, vector index, and related registered spreadsheet data.

### Security & Governance tabs

Admins can open these six sections:

| Tab | Features |
| --- | --- |
| **Overview** | User, document, and dataset counts; effective security settings; recent security events. |
| **Users & roles** | Create accounts, search users, edit names and roles, disable/reactivate users, and reset passwords. Passwords must be 12–72 UTF-8 bytes. The last active admin cannot be removed or disabled. |
| **Document access** | Inspect document owner, classification, visibility, and grants. Grant users or roles document permissions such as `view`, `query`, `download`, `manage`, or `delete`. |
| **Dataset access** | Inspect datasets and available columns; grant a user or role `query` permission for selected columns. Includes an admin Spreadsheet SQL area. |
| **Audit logs** | Search and filter audit events by text, event type, actor, resource type, and date; move through paginated results. |
| **Data governance** | Set or clear a retention period, preview affected documents, then explicitly archive or permanently delete expired documents. Expiry does not cause automatic deletion. |

Managers have a narrower security view (document access and activity). Employees and viewers use the resource access explicitly granted to them. Classification (`public`, `internal`, `confidential`, `restricted`) and visibility (`private`, `shared`, `organization`) are separate policy metadata; neither should be treated as a substitute for checking the effective grant.

### Data Intelligence page

- Choose an accessible dataset and review the permitted columns and row count.
- Page through a 50-row preview.
- Ask a natural-language question. The service generates SQL from the authorized schema, executes it, and displays the SQL, source, results, and any result cap.
- Edit the generated SQL and run it again. The same server-side read-only and permission checks apply to edited SQL.
- If no datasets are listed, ask an administrator for a dataset grant.

### Knowledge intelligence

Upload documents and ask questions in **Intelligence → Documents**. Silvera extracts text, indexes it in ChromaDB, retrieves relevant passages, and asks a local Ollama model to draft an answer from that evidence. Citations open the retrieved passage; PDF sources can be viewed by page, and other source formats show extracted text and allow the original file to be downloaded.

Supported formats: PDF, DOCX/DOCM, XLSX/XLSM, PPTX/PPTM, CSV/TSV, TXT/MD, HTML, EML, JSON, and XML. The default upload limit is 100 MiB per file. Indexing runs in the background and its status is visible in the document library.

### Spreadsheet intelligence

Upload CSV, TSV, XLSX, or XLSM data. Silvera registers structured tables in a local SQLite database. In **Data Intelligence**, the user selects a dataset, sees a paginated preview, asks a question, and receives generated SQL and results. The SQL is editable and can be rerun.

The query layer permits read-only queries over authorized tables and columns, applies a five-second timeout, and caps results at 100 rows and 1 MB. The model can still misunderstand the question, so review the SQL and assumptions before relying on a result.

> **Access note:** Employees should query datasets from the **Data Intelligence** page, where grants are enforced per dataset and column. The separate **Spreadsheet SQL** mode on the Intelligence page is currently admin-only.

### Identity, permissions, and governance

- First-run setup creates the initial administrator.
- Accounts use bcrypt-hashed passwords, server-side sessions, CSRF checks, an origin allowlist, and temporary login lockout.
- Roles are `ADMIN`, `MANAGER`, `EMPLOYEE`, and `VIEWER`.
- Documents and datasets have ownership, classification, and visibility metadata. Explicit grants control resource permissions; document grants can set view/query/download/manage/delete permissions, and dataset grants can restrict queryable columns.
- The audit workspace records actions and results. Retention can be configured and previewed; archiving or permanent deletion requires an administrator action.

See [Security & Governance setup](SECURITY-SETUP.md) for the current safeguards, configuration, and limitations.

## How it fits together

```mermaid
flowchart LR
  U[User in React + TypeScript] --> API[FastAPI API]
  API --> AUTH[Auth, roles, grants, CSRF]
  API --> EXT[File extraction]
  EXT --> FILES[Original files and extracted sections]
  EXT --> VEC[ChromaDB semantic index]
  API --> RETRIEVE[Authorized document retrieval]
  VEC --> RETRIEVE
  RETRIEVE --> LLM[Ollama local answer model]
  API --> STRUCT[Read-only SQL service]
  STRUCT --> SQLITE[(Structured SQLite data)]
  AUTH --> SECDB[(Security and audit SQLite)]
  API --> CHAT[(Conversation history SQLite)]
```

### Main technologies

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, CodeMirror, React PDF |
| API | Python 3.13, FastAPI, Uvicorn |
| Document retrieval | ChromaDB, `sentence-transformers/all-MiniLM-L6-v2` |
| Local language model | Ollama with `llama3.2:3b` by default |
| Structured queries | SQLite with read-only execution and authorization checks |
| Identity and audit | SQLite, bcrypt password hashing, server-side sessions |

## Try the demo

The repository includes [`demo/sample_sales.csv`](demo/sample_sales.csv), a small fictional dataset with no personal or confidential information. It contains `order_date`, `region`, `product`, `units`, `unit_price`, and `status` columns.

After setup, upload the CSV as an administrator or manager in **Documents**, then grant your test employee query access to the columns they need in **Security & Governance → Dataset access**. Sign in as that employee and open **Data Intelligence**.

Example questions:

- How many completed orders are there by region?
- Which product had the most units sold?
- Show monthly completed order revenue using units and unit price.

Review the generated SQL. This demo is meant to show the workflow and safety controls, not to claim a measured AI accuracy score.

## Run locally

### Requirements

- Windows, macOS, or Linux
- Python 3.13
- Node.js 22 or newer with npm
- Ollama installed and running locally
- Internet access on first use to install Python packages and download the embedding model

Pull the default language model once:

```sh
ollama pull llama3.2:3b
```

Ollama must be running when you use answer generation or natural-language-to-SQL. The backend tests do not require Ollama; those calls are mocked.

### Install — Windows PowerShell

Run these commands from the repository root:

```powershell
Set-Location .\backend
py -3.13 -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt

Set-Location ..\frontend
npm ci
```

### Install — macOS or Linux

Run these commands from the repository root:

```sh
cd backend
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

cd ../frontend
npm ci
```

### Start the app

Open two terminals from the repository root.

**Terminal 1 — backend (Windows PowerShell):**

```powershell
Set-Location .\backend
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

**Terminal 1 — backend (macOS/Linux):**

```sh
cd backend
.venv/bin/python -m uvicorn main:app --reload
```

**Terminal 2 — frontend (all platforms):**

```sh
cd frontend
npm run dev
```

Open <http://localhost:5173>. On first launch, create the initial administrator. FastAPI's interactive API documentation is available at <http://127.0.0.1:8000/docs>, and its health endpoint is <http://127.0.0.1:8000/health>.

## Configuration

Set backend variables in the environment before starting Uvicorn. `VITE_API_BASE_URL` is a **frontend build-time** variable; set it before running `npm run build` when the API is not at the default address.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SILVERA_SECURITY_DB` | `backend/data/security.db` | Security, accounts, grants, sessions, and audit database |
| `SILVERA_STRUCTURED_DATABASE` | `backend/data/structured_data.db` | Uploaded spreadsheet tables and registry |
| `SILVERA_MAX_UPLOAD_MB` | `100` | Per-file upload limit; allowed range is 1–500 MiB |
| `SILVERA_SESSION_TTL_HOURS` | `12` | Session lifetime; clamped between 1 hour and 30 days |
| `SILVERA_COOKIE_SECURE` | `false` | Set to `true` when the app is served over HTTPS |
| `SILVERA_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated exact frontend origins allowed by CORS and CSRF checks |
| `VITE_API_BASE_URL` | Browser host on port `8000` | Frontend build-time API URL |

For example, in PowerShell, set a backend option before launching Uvicorn:

```powershell
$env:SILVERA_MAX_UPLOAD_MB = "200"
```

Changing an origin requires setting the exact frontend origin in `SILVERA_ALLOWED_ORIGINS` and configuring `VITE_API_BASE_URL` for the frontend build.

## Project data and privacy

By default, local application data is stored under `backend/data`, uploaded files under `backend/uploads`, and the vector index under `backend/chroma_db`. These locations are excluded from Git. Back up these folders before upgrades or cleanup; Silvera does not create backups automatically.

The first administrator setup imports existing resources into the security database with private/restricted defaults. It does not rewrite or delete the existing content databases. Review [Security & Governance setup](SECURITY-SETUP.md) before using real business data.

## Development and checks

**Backend tests:**

```powershell
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -v
```

**Frontend lint and production build:**

```sh
cd frontend
npm run lint
npm run build
```

GitHub Actions runs the backend tests and frontend lint/build on pushes and pull requests targeting `main`. AI quality, browser end-to-end, penetration, and load tests are not yet part of CI.

## Engineering highlights

- Separates document extraction, semantic retrieval, local generation, structured queries, and security services.
- Keeps retrieved evidence visible so users can inspect the sources behind document answers.
- Enforces user, resource, table, and column authorization in the API/query layer rather than relying on the UI or model prompt alone.
- Uses bounded, read-only SQL execution with a SQLite authorizer, function allowlist, timeout, and result limits.
- Tracks background indexing state and errors so ingestion failures are visible.
- Includes unit and API security tests and a CI workflow for repeatable checks.

## Scope and known limitations

Silvera is a **local-development MVP**, not a production deployment package. It has not had an independent security review or penetration test.

Current limitations include:

- No OCR for scanned PDFs; legacy binary `.doc`, `.xls`, and `.ppt` formats are unsupported.
- Spreadsheet SQL works with uploaded local files and SQLite; there are no external database connectors.
- Natural-language answers and generated SQL can be incorrect. Inspect evidence, SQL, filters, and assumptions before using results.
- No SSO, hosted model-provider gateway, cross-source investigation, analytics charts, report exports, or scheduled refresh workflows.
- Production deployment still needs environment-specific HTTPS/proxy configuration, backups and restore drills, monitoring, rate limiting, dependency review, and security/performance testing.
- The production frontend build currently warns that a JavaScript chunk exceeds the default size threshold; the build still completes successfully.

See [Product vision and roadmap](Roadmap%20%26%20Product%20Vision.md), [Security & Governance setup](SECURITY-SETUP.md), [Changelog](CHANGELOG.md), and [Release checklist](RELEASE-CHECKLIST.md).

## License

No `LICENSE` file is currently included. The repository is public, but reuse and contributions are not yet covered by an explicit open-source license. Add the license you intend before inviting external contributions or presenting the project as open source.
