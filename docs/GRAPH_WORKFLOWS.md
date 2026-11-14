# Graph workflows foundation

Branch: `codex/graph-workflows`. This increment adds feedback, contextual AI assistance,
search, relative timelines, and layers. Full Traceform requirements/risk/evidence
workflows are a later increment, as agreed.

## Usage

- **Search nodes** in the sidebar matches all words across name, type, description,
  tags, and metadata, ignoring case. It filters the graph and sidebar list. Existing
  filters still apply. “Include directly connected nodes” can add one-hop neighbors;
  manual hides and layer masks still take precedence. Clear removes only the search.
- **Layers → Manage** creates story-specific layers. Select default node types and
  optionally include or exclude individual nodes. Auto follows the current type.
  Exclusion takes precedence over inclusion. Hide masks every member; Solo shows the
  union of solo layers. A hidden layer takes precedence over a solo layer when a node
  belongs to both. Unassigned nodes remain visible unless a solo layer is active.
  Layer definitions persist in the database; visibility is a session view setting.
  Deleting a layer does not delete its nodes. Editors and owners manage definitions.
- **Relative schedule** in Add/Edit Node sets a start offset and duration in days.
  Negative offsets are supported; zero duration is a milestone. This is available for
  every node type and independent of the existing calendar/fantasy date field.
  **Timeline → Relative / Gantt** displays the current filtered graph, optionally the
  selected nodes and their neighbors. Switch to weeks or supply a temporary day-zero
  calendar date for display. Click a bar/name to edit. Dependency-driven scheduling
  and automatic rescheduling are not included in this increment.
- **Feedback** is a floating, non-modal panel modeled on Open-LHR and Meal-Manager.
  Minimize preserves its draft for the current story. Viewers can submit reports and
  notes; editors and owners can triage status and resolution. Submissions, notes,
  author IDs and timestamps persist. Feedback is shared only within its story.
  Switching stories clears unsaved panel state; submitted reports remain saved.
- **AI assistant** answers questions from a bounded, server-authorized snapshot of
  the story or selected nodes. It is read-only and cannot alter records. The context
  includes at most 100 nodes, 200 relationships and 50 layer summaries. Its reply
  shows the node count used. Chat history is session-only and resets on story change.
  Context does not include feedback or arbitrary node metadata. Selected foreign
  story IDs are ignored by the story-scoped query.
- JSON/Excel exports include relative schedules and layer definitions. Layer member
  references use names and are mapped to imported IDs. The existing importer requires
  unique node names. Version 1 imports still work. Feedback/chat are not graph exports.

## Database and server configuration

Run the normal `alembic upgrade head` (also performed at backend startup).
`0004_graph_workflows` adds `nodes.schedule` (nullable JSONB), `layers`, and `feedback`.
Existing node schedules remain unset. All new routes use the current Cognito/dev-user
authentication dependency and `assert_story_access`; no new authentication bypass is added.

AI is off by default. Set these **backend environment variables** when enabling it:

```text
STORY_GRAPH_AI_ENABLED=true
OPENAI_API_KEY=<server secret>
OPENAI_MODEL=<your chosen Responses-compatible model>
```

No key is placed in frontend code. An explicit question sends the bounded graph
snapshot to OpenAI's Responses API with `store: false`, a 45-second timeout and
1600 output-token limit. Provider failures return a generic error without exposing
provider responses or credentials. Live provider behavior requires configured
credentials and was not exercised during local QA; provider tests use mocks.
Reference: https://developers.openai.com/api/reference/resources/responses/methods/create

Production infrastructure must supply those environment variables separately;
this branch does not deploy or provision AI credentials.

## Validation

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
node --test src/utils/workflows.test.js src/utils/importExport.test.js
npm run build
```

The backend suite uses an isolated SQLite test database with dialect adapters to
exercise authorization, persistence, validation, and mocked assistant context.
PostgreSQL migration upgrade/downgrade/re-upgrade was separately exercised in a
temporary PostgreSQL 16 container. No production database was used.

The legacy authorization test fixtures now use real mapped SQLAlchemy query targets
and a fake session, instead of replacing global modules with non-mapped classes.

## Path toward Traceform

Layers and schedules are domain-neutral. A later increment can add structured
requirements, risks, design outputs and verification evidence; typed relationship
rules; traceability matrices; gap checks; revision history; and agent tools with
explicit mutation permissions. Those workflows and compliance claims are outside
this foundation branch.
